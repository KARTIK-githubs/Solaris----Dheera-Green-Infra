import 'dotenv/config';
import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { Account } from './auth/models.js';
import express, { type ErrorRequestHandler } from 'express';
import { requireSession, requireRole, limitAccountOperation } from './auth/access.js';
import { authRouter } from './auth/routes.js';
import { checkDbReadiness, databaseUnavailable, isDatabaseUnavailable, isDbConnected, logDatabaseFailure } from './config/db.js';
import { releaseCapabilities } from './config/release.js';
import { assessmentRouter } from './routes/assessmentRoutes.js';
import { communityRouter } from './routes/communityRoutes.js';
import { optimiserRouter } from './routes/optimiserRoutes.js';
import { auditRouter } from './routes/auditRoutes.js';
import { aiRouter } from './routes/aiRoutes.js';
import { supportRouter } from './routes/supportRoutes.js';
import { workflowRouter } from './routes/workflowRoutes.js';
import { createSolarResourceLookup, resourceCoordinates } from './solarResource.js';

export const app = express();
app.disable('x-powered-by');
app.set('query parser', 'simple');

function trustedOrigins() {
  const origins = (process.env.TRUSTED_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean);
  if (process.env.NODE_ENV !== 'production') {
    origins.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }
  if (process.env.VERCEL_URL) origins.push('https://' + process.env.VERCEL_URL);
  if (process.env.VERCEL_BRANCH_URL) origins.push('https://' + process.env.VERCEL_BRANCH_URL);
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.push('https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL);
  }
  return origins;
}

app.use('/api', (req, res, next) => {
  res.locals.requestId = randomUUID();
  res.set({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'X-Request-ID': res.locals.requestId
  });
  res.vary('Origin');

  const origin = req.get('Origin');
  if (origin && !trustedOrigins().includes(origin)) {
    res.status(403).json({ success: false, error: 'Origin is not allowed.' });
    return;
  }
  if (origin) {
    res.set({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Solaris-Request, X-Solaris-Account, X-Solaris-Document',
      'Access-Control-Expose-Headers': 'X-Request-ID'
    });
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  if (!['GET', 'HEAD'].includes(req.method) && req.get('X-Solaris-Request') !== '1') {
    res.status(403).json({ success: false, error: 'Request verification failed.' });
    return;
  }
  next();
});

app.use(express.json({ limit: '32kb' }));
app.get('/api/capabilities', (_req, res) => {
  res.json({ success: true, data: releaseCapabilities() });
});
app.get('/api/health', (_req, res) => {
  const databaseStatus = releaseCapabilities().workspace
    ? (isDbConnected() ? 'connected' : 'disconnected')
    : 'disabled';
  res.json({ status: 'ok', database: { status: databaseStatus } });
});
app.get('/api/ready', async (req, res) => {
  const diagnostic = process.env.VERCEL_ENV === 'production' && process.env.SOLARIS_PROBE_PRODUCTION_DATABASE === '1';
  if (!releaseCapabilities().workspace && !diagnostic) return res.json({ status: 'ready', database: { status: 'disabled' } });
  if (!(await checkDbReadiness(res.locals.requestId))) return databaseUnavailable(res);
  const fixture = req.query.fixture;
  const database = mongoose.connection.name;
  // Temporary diagnostics for the isolated Preview fixture. The HTTP response stays generic.
  if (process.env.VERCEL_ENV === 'preview' && database?.endsWith('_preview')
    && typeof fixture === 'string' && /^[a-f0-9]{12}$/.test(fixture)) {
    try {
      const roles = ['admin', 'employee'];
      const emails = roles.map(role => `solaris-preview-${fixture}-${role}@example.test`);
      const found = await Account.find({ email: { $in: emails } })
        .select('email role updatedAt +passwordHash').maxTimeMS(1500).lean();
      const options = mongoose.connection.getClient().options;
      const endpoint = options.srvHost ?? options.hosts.map(host => host.toString()).sort().join(',');
      const databaseFingerprint = createHash('sha256').update(endpoint + '/' + database).digest('hex').slice(0, 16);
      console.info(JSON.stringify({
        event: 'preview_staff_fixture_probe', requestId: res.locals.requestId, databaseFingerprint,
        accounts: roles.map((role, index) => {
          const account = found.find(item => item.email === emails[index]);
          const [salt, digest] = account?.passwordHash?.split(':') ?? [];
          return { role, exists: Boolean(account), roleMatches: account?.role === role,
            supportedHash: /^[a-f0-9]{32}$/.test(salt ?? '') && /^[a-f0-9]{128}$/.test(digest ?? ''),
            updatedAt: account?.updatedAt };
        })
      }));
    } catch {
      console.warn(JSON.stringify({ event: 'preview_staff_fixture_probe_unavailable', requestId: res.locals.requestId }));
    }
  }
  res.json({ status: 'ready' });
});

const lookupSolarResource = createSolarResourceLookup();
app.get('/api/solar-resource', async (req, res) => {
  const coordinates = resourceCoordinates(req.query.latitude, req.query.longitude);
  if (!coordinates) return res.status(400).json({ success: false, error: 'Enter valid latitude and longitude.' });
  try {
    return res.json({ success: true, data: await lookupSolarResource(coordinates) });
  } catch {
    return res.status(503).json({ success: false, error: 'Solar resource data is unavailable. Use your manual assumption.' });
  }
});

app.use('/api', (req, res, next) => {
  if (releaseCapabilities().workspace) return next();
  const error = req.path === '/auth/register'
    ? 'Account registration is currently unavailable.'
    : 'Workspaces are unavailable in portfolio mode.';
  res.status(403).json({ success: false, error });
});

app.use('/api/auth', authRouter);
app.use('/api/assessments', requireSession, assessmentRouter);
app.use('/api/community', requireSession, requireRole('employee', 'admin'), communityRouter);
app.use('/api/optimiser', requireSession, requireRole('employee', 'admin'), optimiserRouter);
app.use('/api/audit-logs', requireSession, requireRole('admin'), auditRouter);
app.use('/api/ai', requireSession, limitAccountOperation('assistant', 8, 30), aiRouter);
app.use('/api/support', requireSession, supportRouter);
app.use('/api/workflows', requireSession, workflowRouter);

app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'API endpoint not found.' });
});

export const handleApiError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const type = (error as { type?: unknown } | null)?.type;
  if (type === 'entity.too.large') {
    res.status(413).json({ success: false, error: 'Request body is too large.' });
    return;
  }
  if (type === 'entity.parse.failed' || type === 'request.size.invalid') {
    res.status(400).json({ success: false, error: 'Invalid JSON request.' });
    return;
  }
  if (type === 'encoding.unsupported' || type === 'charset.unsupported') {
    res.status(415).json({ success: false, error: 'Unsupported request encoding.' });
    return;
  }
  if (isDatabaseUnavailable(error)) {
    logDatabaseFailure(error, res.locals.requestId);
    databaseUnavailable(res);
    return;
  }
  console.error(JSON.stringify({ event: 'api_request_failed', requestId: res.locals.requestId }));
  res.status(500).json({ success: false, error: 'Internal server error.' });
};

app.use(handleApiError);
