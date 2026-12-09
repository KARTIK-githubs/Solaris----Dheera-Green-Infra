import { createHash, randomBytes } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { databaseUnavailable, ensureDbConnected } from '../config/db.js';
import { releaseCapabilities } from '../config/release.js';
import {
  accountChanged, actor, clearSessionCookie, publicAccount,
  limitAccountOperation, rateAllowed, requireRole, requireSession, sessionId, startSession
} from './access.js';
import { Account, CustomerInvite, Session } from './models.js';
import { onlyKeys } from '../validation.js';
import { hashPassword, verifyPassword } from './passwords.js';

export const authRouter = Router();

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hashInvite = (token: string) => createHash('sha256').update(token).digest('hex');

function credentials(register: boolean): RequestHandler {
  return async (req, res, next) => {
    const capabilities = releaseCapabilities();
    if (register && !capabilities.registration) {
      res.status(403).json({ success: false, error: 'Account registration is currently unavailable.' });
      return;
    }
    const body = req.body ?? {};
    const { email, name, password, invite } = body;
    const allowed = register ? ['name', 'email', 'password', ...(capabilities.inviteRequired ? ['invite'] : [])] : ['email', 'password'];
    if (Object.keys(body).some(key => !allowed.includes(key))
      || typeof email !== 'string' || email.length > 254 || !emailPattern.test(email.trim())
      || typeof password !== 'string' || password.length < (register ? 8 : 1) || Buffer.byteLength(password) > 256
      || (register && (typeof name !== 'string' || !name.trim() || name.trim().length > 100))) {
      res.status(400).json({
        success: false,
        error: register ? 'Enter a name, valid email and a password of at least 8 characters.' : 'Invalid email or password.'
      });
      return;
    }

    if (!(await ensureDbConnected(res.locals.requestId))) {
      databaseUnavailable(res);
      return;
    }

    try {
      const normalized = email.trim().toLowerCase();
      const operation = register ? 'register' : 'login';
      if (!(await rateAllowed(res, operation, 'all', register ? 40 : 180, 60_000))) return;
      if (!(await rateAllowed(res, operation, normalized, register ? 5 : 10, 15 * 60_000))) return;

      if (register) await Account.init();
      const existing = await Account.findOne({ email: normalized }).select('+passwordHash');
      if (register && capabilities.inviteRequired) {
        if (existing || typeof invite !== 'string' || !/^[a-f0-9]{48}$/.test(invite)
          || !await CustomerInvite.findOneAndDelete({
            _id: normalized, tokenHash: hashInvite(invite), expiresAt: { $gt: new Date() }
          })) {
          res.status(403).json({ success: false, error: 'A valid invitation for this email is required.' });
          return;
        }
      }
      if (register && existing) {
        res.status(409).json({ success: false, error: 'An account with that email already exists.' });
        return;
      }
      if (!register && !(await verifyPassword(password, existing?.passwordHash))) {
        res.status(401).json({ success: false, error: 'Invalid email or password.' });
        return;
      }

      const account = register
        ? await Account.create({ name: name.trim(), email: normalized, passwordHash: await hashPassword(password), role: 'customer' })
        : existing!;
      await startSession(req, res, account._id);
      res.status(register ? 201 : 200).json({ success: true, data: publicAccount(account) });
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        res.status(409).json({ success: false, error: 'An account with that email already exists.' });
        return;
      }
      next(error);
    }
  };
}

authRouter.post('/register', credentials(true));
authRouter.post('/login', credentials(false));
authRouter.get('/session', requireSession, (_req, res) => {
  res.json({ success: true, data: actor(res) });
});
authRouter.post('/customer-invites', requireSession, requireRole('admin'), limitAccountOperation('customer-invites', 10), async (req, res, next) => {
  if (!releaseCapabilities().inviteRequired) return res.status(403).json({ success: false, error: 'Customer invitations are unavailable.' });
  if (!onlyKeys(req.body, ['email']) || typeof req.body.email !== 'string' || req.body.email.length > 254 || !emailPattern.test(req.body.email.trim())) {
    return res.status(400).json({ success: false, error: 'Enter the intended customer email address.' });
  }
  const email = req.body.email.trim().toLowerCase();
  try {
    if (await Account.exists({ email })) return res.status(409).json({ success: false, error: 'This address already has an account.' });
    const code = randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await CustomerInvite.updateOne({ _id: email }, { $set: { tokenHash: hashInvite(code), expiresAt } }, { upsert: true });
    return res.status(201).json({ success: true, data: { code, expiresAt } });
  } catch (error) {
    next(error);
  }
});
authRouter.patch('/preferences', requireSession, limitAccountOperation('account-preferences', 12), async (req, res, next) => {
  const preferences = req.body;
  if (!onlyKeys(preferences, ['discom', 'monthlyBillInr', 'housingType', 'terraceAccess', 'primaryGoal'])
    || !['BRPL', 'BYPL', 'TPDDL'].some(value => value === preferences.discom)
    || typeof preferences.monthlyBillInr !== 'number' || !Number.isSafeInteger(preferences.monthlyBillInr) || preferences.monthlyBillInr < 1500 || preferences.monthlyBillInr > 25000
    || !['Apartment', 'Independent', 'MSME'].some(value => value === preferences.housingType)
    || !['Shared', 'Private'].some(value => value === preferences.terraceAccess)
    || !['vnm', 'capex', 'resco'].some(value => value === preferences.primaryGoal)) {
    return res.status(400).json({ success: false, error: 'Enter valid electricity and rooftop preferences.' });
  }
  try {
    const result = await Account.updateOne({ _id: actor(res).id }, { $set: { planningPreferences: preferences } }, { runValidators: true });
    if (!result.matchedCount) return res.status(401).json({ success: false, error: 'Sign in to continue.' });
    return res.json({ success: true, data: preferences });
  } catch (error) {
    next(error);
  }
});
authRouter.post('/logout', async (req, res, next) => {
  const id = sessionId(req);
  if (id && !(await ensureDbConnected(res.locals.requestId))) {
    databaseUnavailable(res);
    return;
  }
  try {
    if (id) {
      const expected = req.get('X-Solaris-Account');
      if (expected) {
        const session = await Session.findById(id).select('accountId').lean();
        if (session && String(session.accountId) !== expected) return accountChanged(res);
      }
      await Session.deleteOne({ _id: id });
    }
    clearSessionCookie(res);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});
