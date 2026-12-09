import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, describe, test } from 'node:test';
import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { app } from '../index';
import { Account, CustomerInvite, RateWindow, Session } from '../auth/models';
import { connectDB, connectionFailure, disconnectDB } from '../config/db';
import { Assessment } from '../models/Assessment';
import { AuditLog } from '../models/AuditLog';
import { ServiceRequest } from '../models/ServiceRequest';
import { Lead } from '../models/Lead';
import { seedDatabase } from '../seed/seedData';

let server: Server;
let base: string;
let customerCookie = '';
let otherCookie = '';
let employeeCookie = '';
let adminCookie = '';
let customerId = '';
let ticketId = '';

const password = 'A long test passphrase';
const assessment = { monthlyBillInr: 6500, terraceAreaSqFt: 720, sanctionedLoadKw: 5, isResidential: true };
const dbName = 'solaris_api_test_' + process.pid;
const port = Number(process.env.SOLARIS_TEST_MONGO_PORT || 27017);
const testURI = `mongodb://127.0.0.1:${port}/${dbName}`;

async function api(path: string, options: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
  const { method = 'GET', body, cookie, headers = {} } = options;
  const response = await fetch(base + '/api' + path, {
    method,
    headers: {
      'X-Solaris-Request': '1',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { code: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
}

async function register(email: string) {
  const result = await api('/auth/register', { method: 'POST', body: { email, name: 'Test Account', password } });
  assert.equal(result.code, 201, JSON.stringify(result.body));
  const cookie = result.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.doesNotMatch(JSON.stringify(result.body), /passwordHash|solaris_session/);
  return { id: result.body.data.id as string, cookie: cookie.split(';')[0] };
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.TRUSTED_ORIGINS = 'https://preview.example.test';
  process.env.MONGODB_URI = testURI;
  delete process.env.GROQ_API_KEY;
  await connectDB(testURI);
  assert.equal(mongoose.connection.name, dbName);
  await Promise.all([Account.init(), RateWindow.init(), Session.init(), Assessment.init(), ServiceRequest.init()]);
  await seedDatabase();
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  if (mongoose.connection.name === dbName && mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await disconnectDB();
});

describe('Phase 1 API', () => {
  test('health exposes only status, and rejects untrusted origins', async () => {
    const health = await api('/health');
    assert.deepEqual(health.body, { status: 'ok', database: { status: 'connected' } });
    assert.equal(health.headers.get('cache-control'), 'no-store');
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-powered-by'), null);
    const allowed = await api('/health', { method: 'OPTIONS', headers: { Origin: 'https://preview.example.test' } });
    assert.equal(allowed.code, 204);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://preview.example.test');
    assert.equal((await api('/health', { headers: { Origin: 'https://other.example.test' } })).code, 403);
  });

  test('requires a session and a non-simple request header for writes', async () => {
    assert.equal((await api('/assessments')).code, 401);
    assert.equal((await api('/support/requests')).code, 401);
    assert.equal((await api('/ai/assistant', { method: 'POST', body: { prompt: 'hello' } })).code, 401);
    assert.equal((await api('/auth/logout', { method: 'POST', headers: { 'X-Solaris-Request': '' } })).code, 403);
    const malformed = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Solaris-Request': '1' },
      body: '{"email":'
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { success: false, error: 'Invalid JSON request.' });
    assert.equal((await api('/auth/login', { method: 'POST', body: { password: 'a'.repeat(40_000) } })).code, 413);
  });

  test('registration creates only customers and stores a salted hash', async () => {
    const forged = await api('/auth/register', {
      method: 'POST', body: { name: 'Forged', email: 'forged@example.test', password, role: 'admin' }
    });
    assert.equal(forged.code, 400);
    const customer = await register('Customer@example.test');
    customerCookie = customer.cookie;
    customerId = customer.id;
    otherCookie = (await register('other@example.test')).cookie;
    const account = await Account.findById(customerId).select('+passwordHash').orFail();
    assert.equal(account.email, 'customer@example.test');
    assert.equal(account.role, 'customer');
    assert.match(account.passwordHash, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
    assert.equal((await api('/auth/register', {
      method: 'POST', body: { name: 'Duplicate', email: 'CUSTOMER@example.test', password }
    })).code, 409);
  });

  test('rejects a bad password and restores a valid login session', async () => {
    const login = { method: 'POST', body: { email: 'customer@example.test', password: 'incorrect' } };
    assert.equal((await api('/auth/login', login)).code, 401);
    const result = await api('/auth/login', {
      ...login, cookie: customerCookie, body: { email: 'customer@example.test', password }
    });
    assert.equal(result.code, 200);
    assert.equal((await api('/auth/session', { cookie: customerCookie })).code, 401);
    customerCookie = result.headers.get('set-cookie')!.split(';')[0];
    const me = await api('/auth/session', { cookie: customerCookie });
    assert.equal(me.body.data.id, customerId);
    assert.equal(await Session.exists({ _id: customerCookie.split('=')[1] }), null);
  });

  test('requires the intended email and a one-time administrator invite, and persists private preferences', async () => {
    const account = await register('recovery-invite-bootstrap@example.test');
    await Account.updateOne({ _id: account.id }, { role: 'admin' });
    const previous = process.env.SOLARIS_ENABLE_CUSTOMER_INVITES;
    const email = 'recovery-invited@example.test';
    const data = { email, name: 'Fictional account', password };
    process.env.SOLARIS_ENABLE_CUSTOMER_INVITES = '1';
    try {
      assert.equal((await api('/auth/register', { method: 'POST', body: data })).code, 403);
      assert.equal((await api('/auth/customer-invites', { method: 'POST', body: { email }, cookie: customerCookie })).code, 403);
      const issue = await api('/auth/customer-invites', { method: 'POST', body: { email }, cookie: account.cookie });
      assert.equal(issue.code, 201);
      const invite = issue.body.data.code;
      assert.notEqual((await CustomerInvite.findById(email))?.tokenHash, invite);
      assert.equal((await api('/auth/register', { method: 'POST', body: { ...data, email: 'wrong@example.test', invite } })).code, 403);
      const registered = await api('/auth/register', { method: 'POST', body: { ...data, invite } });
      assert.equal(registered.code, 201);
      assert.equal(registered.body.data.role, 'customer');
      assert.equal((await api('/auth/register', { method: 'POST', body: { ...data, invite } })).code, 403);
      const cookie = registered.headers.get('set-cookie')!.split(';')[0];
      const preferences = { discom: 'TPDDL', monthlyBillInr: 7250, housingType: 'Independent', terraceAccess: 'Private', primaryGoal: 'capex' };
      assert.equal((await api('/auth/preferences', { method: 'PATCH', cookie, body: { ...preferences, accountId: account.id } })).code, 400);
      const saved = await api('/auth/preferences', { method: 'PATCH', cookie, body: preferences });
      assert.equal(saved.code, 200);
      assert.deepEqual((await api('/auth/session', { cookie })).body.data.planningPreferences, preferences);
      assert.equal((await api('/auth/session', { cookie: account.cookie })).body.data.planningPreferences, undefined);
    } finally {
      if (previous === undefined) delete process.env.SOLARIS_ENABLE_CUSTOMER_INVITES;
      else process.env.SOLARIS_ENABLE_CUSTOMER_INVITES = previous;
    }
  });

  test('validates assessment inputs, isolates owners and preserves legacy records', async () => {
    const create = (body: unknown) => api('/assessments', { method: 'POST', body, cookie: customerCookie });
    assert.equal((await create({ ...assessment, isResidential: 'false' })).code, 400);
    assert.equal((await create({ ...assessment, monthlyConsumptionKwh: { $ne: 0 } })).code, 400);
    assert.equal((await create({ ...assessment, ownerId: new mongoose.Types.ObjectId() })).code, 400);
    assert.equal((await create({ ...assessment, costPerKwInr: 999 })).code, 400);
    assert.equal((await create({ ...assessment, isSynthetic: true })).code, 400);
    const saved = await create(assessment);
    assert.equal(saved.code, 201, JSON.stringify(saved.body));
    assert.equal(saved.body.data.isSynthetic, false);
    assert.equal(saved.body.data.inputSource, 'account_input');
    assert.equal(saved.body.data.outputKind, 'estimate');
    assert.equal(String((await Assessment.findById(saved.body.data._id).orFail()).ownerId), customerId);

    const legacy = { ...saved.body.data, _id: new mongoose.Types.ObjectId() };
    delete legacy.ownerId;
    await Assessment.collection.insertOne(legacy);
    assert.equal((await api('/assessments', { cookie: customerCookie })).body.data.length, 1);
    assert.equal((await api('/assessments/latest', { cookie: customerCookie })).body.data._id, saved.body.data._id);
    assert.deepEqual((await api('/assessments', { cookie: otherCookie })).body.data, []);
    assert.equal((await api('/assessments/latest', { cookie: otherCookie })).body.data, null);
    assert.equal((await api('/assessments', { cookie: otherCookie, headers: { 'X-Solaris-Account': customerId } })).code, 409);
    assert(await Assessment.exists({ _id: legacy._id }));
  });

  test('scopes support requests and obtains audit identity from the session', async () => {
    const payload = { consumerNumber: '102948211', propertyAddress: 'Sample roof', description: 'Check panels' };
    const create = (body: unknown) => api('/support/requests', { method: 'POST', body, cookie: customerCookie });
    assert.equal((await create({ ...payload, customerName: 'Other' })).code, 400);
    const result = await create(payload);
    assert.equal(result.code, 201, JSON.stringify(result.body));
    ticketId = result.body.data.ticketId;
    assert.equal(result.body.data.customerName, 'Test Account');
    assert.deepEqual((await api('/support/requests?consumerNumber=102948211', { cookie: otherCookie })).body.data, []);
    assert.equal((await api('/support/requests?consumerNumber[$ne]=a&consumerNumber=a', { cookie: otherCookie })).code, 400);
    assert.equal((await api(`/support/requests/${ticketId}/status`, {
      method: 'PATCH', cookie: customerCookie, body: { status: 'resolved' }
    })).code, 403);
    assert(await AuditLog.exists({ action: 'SERVICE_REQUEST_SUBMITTED', actor: customerId }));
  });

  test('enforces staff and administrator policy without exposing legacy requests', async () => {
    employeeCookie = (await register('employee@example.test')).cookie;
    adminCookie = (await register('admin@example.test')).cookie;
    await Account.updateOne({ email: 'employee@example.test' }, { role: 'employee' });
    await Account.updateOne({ email: 'admin@example.test' }, { role: 'admin' });
    assert.equal((await api('/community', { cookie: customerCookie })).code, 403);
    assert.equal((await api('/optimiser/runs', { cookie: customerCookie })).code, 403);
    const community = await api('/community', { cookie: employeeCookie });
    assert.equal(community.body.data.members.length, 20);
    const memberPath = `/community/members/${community.body.data.members[0].memberId}/status`;
    assert.equal((await api(memberPath, {
      method: 'PATCH', cookie: employeeCookie, body: { status: 'withdrawn', operatorName: 'forged' }
    })).code, 400);
    assert.equal((await api(memberPath, {
      method: 'PATCH', cookie: employeeCookie, body: { status: 'withdrawn' }
    })).code, 200);
    assert.equal((await api('/community/reset', { method: 'POST', cookie: adminCookie })).code, 410);
    assert.equal((await api('/community/preview-fixture', { method: 'POST', cookie: adminCookie })).code, 403);

    assert.equal((await api('/audit-logs', { cookie: employeeCookie })).code, 403);
    assert.equal((await api('/audit-logs', { cookie: adminCookie })).code, 200);
    const owned = await ServiceRequest.findOne({ ticketId }).lean().orFail();
    const { ownerId, _id, ...legacyTicket } = owned;
    await ServiceRequest.create({ ...legacyTicket, ticketId: 'SR-2026-099' });
    assert.equal((await api('/support/requests', { cookie: employeeCookie })).body.data.length, 1);
    assert.equal((await api(`/support/requests/${ticketId}/status`, {
      method: 'PATCH', cookie: employeeCookie, body: { status: 'resolved' }
    })).code, 200);

    assert.equal((await api('/optimiser/solve', {
      method: 'POST', cookie: employeeCookie, body: { targetCapacityKw: '12' }
    })).code, 400);
    assert.equal((await api('/optimiser/solve', { method: 'POST', cookie: employeeCookie, body: {} })).code, 200);
    assert.equal((await api('/optimiser/runs', { cookie: employeeCookie })).body.data.length, 1);
  });

  test('uses session roles for the assistant despite conflicting client context', async () => {
    const prompt = { prompt: 'Hello', context: { isEmployee: true, userRole: 'admin', workspaceMode: 'employee' } };
    const customer = await api('/ai/assistant', { method: 'POST', cookie: customerCookie, body: prompt });
    assert.equal(customer.code, 200);
    assert.match(customer.body.data.reply, /Dheera Green Solar Assistant/);
    const employee = await api('/ai/assistant', {
      method: 'POST',
      cookie: employeeCookie,
      body: { ...prompt, context: { isEmployee: false, userRole: 'customer' } }
    });
    assert.equal(employee.code, 200);
    assert.match(employee.body.data.reply, /Engineering & Operations Assistant/);
  });

  test('advisory uses the authenticated audience and rejects unauthorized staff drafts', async () => {
    const request = { method: 'POST', body: { staffDraft: true, scenario: {} } };
    assert.equal((await api('/ai/advice', request)).code, 401);
    assert.equal((await api('/ai/advice', { ...request, cookie: customerCookie })).code, 403);
    assert.equal((await api('/ai/advice', { ...request, cookie: employeeCookie })).code, 400);
    const scenario = {
      monthlyKwh: 400, roofSqFt: 500, roofSqFtPerKwp: 95, loadLimitKw: 3,
      dailyIrradiationKwhM2: 5, performanceRatioPct: 80, tariffInrPerKwh: 8, costInrPerKwp: 50000,
      subsidyEligible: false, subsidyInr: 0, financedPct: 0, interestPct: 0, loanMonths: 12,
      annualMaintenancePct: 1, annualTariffGrowthPct: 0, annualDegradationPct: 0, discountPct: 8, years: 10
    };
    const customer = await api('/ai/advice', { method: 'POST', cookie: customerCookie, body: { scenario } });
    assert.equal(customer.code, 200);
    assert.match(customer.body.data.reply, /Capacity: 3 kWp/);
    const differentAccount = await api('/ai/advice', {
      method: 'POST', cookie: otherCookie, headers: { 'X-Solaris-Account': customerId }, body: { scenario }
    });
    assert.equal(differentAccount.code, 409);
    const staff = await api('/ai/advice', {
      method: 'POST', cookie: employeeCookie, body: { scenario, staffDraft: true }
    });
    assert.equal(staff.code, 200);
    assert.match(staff.body.data.reply, /Staff draft for review/);
  });

  test('applies MongoDB-backed limits to the configured assistant route', async context => {
    const assistantClock = Date.now();
    context.mock.method(Date, 'now', () => assistantClock);
    for (let count = 0; count < 8; count += 1) {
      const result = await api('/ai/assistant', { method: 'POST', cookie: otherCookie, body: { prompt: 'Hello' } });
      assert.equal(result.code, 200);
      assert.equal(result.body.data.isLiveModel, false);
    }
    const blocked = await api('/ai/assistant', { method: 'POST', cookie: otherCookie, body: { prompt: 'Hello' } });
    assert.equal(blocked.code, 429);
    assert(blocked.headers.has('retry-after'));
  });

  test('invalidates logout and rejects explicitly expired sessions', async () => {
    const wrongAccount = await api('/auth/logout', {
      method: 'POST', cookie: otherCookie, headers: { 'X-Solaris-Account': customerId }
    });
    assert.equal(wrongAccount.code, 409);
    assert.equal(wrongAccount.body.code, 'ACCOUNT_CHANGED');
    assert.equal(wrongAccount.headers.get('set-cookie'), null);
    assert.equal((await api('/auth/session', { cookie: otherCookie })).code, 200);
    assert.equal((await api('/auth/logout', {
      method: 'POST', cookie: customerCookie, headers: { 'X-Solaris-Account': customerId }
    })).code, 200);
    assert.equal((await api('/auth/session', { cookie: customerCookie })).code, 401);
    await Session.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    assert.equal((await api('/auth/session', { cookie: otherCookie })).code, 401);
  });

  test('returns a generic response for an unexpected persistence error', async context => {
    context.mock.method(Session, 'findOne', () => {
      throw new Error('Private test fixture details');
    });
    const response = await api('/auth/session', { cookie: adminCookie });
    assert.equal(response.code, 500);
    assert.deepEqual(response.body, { success: false, error: 'Internal server error.' });
  });

  test('returns the same database response for a connection lost during an operation', async context => {
    context.mock.method(Session, 'findOne', () => {
      throw new mongoose.mongo.MongoNetworkError('Sensitive database host');
    });
    const response = await api('/assessments', { cookie: adminCookie });
    assert.equal(response.code, 503);
    assert.deepEqual(response.body, { success: false, error: 'Database is temporarily unavailable.' });
  });

  test('rejects a non-preview database before connecting and accepts the Vercel branch origin', async () => {
    await disconnectDB();
    process.env.VERCEL_ENV = 'preview';
    process.env.VERCEL_BRANCH_URL = 'solaris-branch.example.test';
    try {
      await assert.rejects(connectDB(testURI), /dedicated preview database is required/);
      assert.equal(mongoose.connection.readyState, 0);
      await connectDB(`mongodb://127.0.0.1:${port}/${dbName}_preview`);
      assert.equal(mongoose.connection.name, dbName + '_preview');
      const previewAdmin = await register('preview-fixture-admin@example.test');
      await Account.updateOne({ _id: previewAdmin.id }, { role: 'admin' });
      const previewCustomer = await register('preview-fixture-customer@example.test');
      const seed = (cookie: string) => api('/community/preview-fixture', { method: 'POST', cookie });
      assert.equal((await seed(previewCustomer.cookie)).code, 403);
      assert.equal((await api('/community', { cookie: previewAdmin.cookie })).code, 404);
      const seeded = await seed(previewAdmin.cookie);
      assert.equal(seeded.code, 200);
      assert.deepEqual(seeded.body.data, { projectSeeded: true, membersSeeded: 20 });
      const roster = (await api('/community', { cookie: previewAdmin.cookie })).body.data;
      assert.equal(roster.project.isSynthetic, true);
      assert.equal(roster.members.length, 20);
      assert(roster.members.every((member: { isSynthetic: boolean }) => member.isSynthetic));
      const memberPath = '/community/members/' + roster.members[0].memberId + '/status';
      assert.equal((await api(memberPath, { method: 'PATCH', cookie: previewAdmin.cookie, body: { status: 'withdrawn' } })).code, 200);
      assert.deepEqual((await seed(previewAdmin.cookie)).body.data, { projectSeeded: false, membersSeeded: 0 });
      const loaded = (await api('/community', { cookie: previewAdmin.cookie })).body.data;
      assert.equal(loaded.members[0].status, 'withdrawn');
      await mongoose.connection.dropDatabase();
      const origin = await api('/health', {
        method: 'OPTIONS', headers: { Origin: 'https://solaris-branch.example.test' }
      });
      assert.equal(origin.code, 204);
      assert.equal(origin.headers.get('access-control-allow-origin'), 'https://solaris-branch.example.test');
    } finally {
      delete process.env.VERCEL_ENV;
      delete process.env.VERCEL_BRANCH_URL;
      await disconnectDB();
      await connectDB(testURI);
    }
  });

  test('keeps liveness available and returns sanitized database errors', async () => {
    await disconnectDB();
    const previousURI = process.env.MONGODB_URI;
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/should_not_be_returned';
    try {
      assert.equal((await api('/health')).body.database.status, 'disconnected');
      const unavailable = await api('/auth/session', { cookie: adminCookie });
      assert.equal(unavailable.code, 503);
      assert.deepEqual(unavailable.body, { success: false, error: 'Database is temporarily unavailable.' });
    } finally {
      process.env.MONGODB_URI = previousURI;
      await connectDB(testURI);
    }
  });
});

describe('Phase 6 release gates', () => {
  test('correlates readiness responses without returning infrastructure details', async () => {
    const ready = await api('/ready', { headers: { 'X-Request-ID': 'untrusted' } });
    assert.equal(ready.code, 200);
    assert.deepEqual(ready.body, { status: 'ready' });
    assert.match(ready.headers.get('X-Request-ID') ?? '', /^[a-f0-9-]{36}$/);
    assert.notEqual(ready.headers.get('X-Request-ID'), (await api('/ready')).headers.get('X-Request-ID'));
  });

  test('classifies wrapped MongoDB errors without using arbitrary log text', () => {
    const tls = Object.assign(new Error('Fictional TLS details'), { code: 'SELF_SIGNED_CERT_IN_CHAIN' });
    const dns = Object.assign(new Error('Fictional DNS details'), { code: 'ENODATA', syscall: 'querySrv' });
    const auth = new mongoose.mongo.MongoServerError({ code: 18, message: 'Fictional authentication details' });
    const wrapper = new mongoose.Error.MongooseServerSelectionError('Fictional selection details');
    const topology = (errors: Error[]) => Object.assign(wrapper, {
      reason: { servers: new Map(errors.map((error, index) => [index, { error }])) }
    });
    assert.equal(connectionFailure(topology([new Error('Unclassified'), tls])), 'tls_failed');
    assert.equal(connectionFailure(topology([tls, dns])), 'mixed_connection_failure');
    assert.equal(connectionFailure(topology([auth])), 'authentication_failed');
    assert.equal(connectionFailure(dns), 'dns_srv_missing');
    assert.equal(connectionFailure(new mongoose.mongo.MongoNetworkTimeoutError('Fictional timeout')), 'network_timeout');
    assert.equal(connectionFailure(new Error('Unclassified secret marker')), 'connection_failed');
  });

  test('logs only allowlisted Preview details at parse, connect and ping failures', async context => {
    await disconnectDB();
    const previousURI = process.env.MONGODB_URI;
    const previousEnvironment = process.env.VERCEL_ENV;
    const previewURI = testURI + '_preview';
    const privateMarker = 'mongodb://fictional-user:fictional-password@internal.example.test:27017/private';
    process.env.VERCEL_ENV = 'preview';
    const warnings = context.mock.method(console, 'warn', () => {});

    async function expectFailure(stage: string, category: string, errors: unknown[]) {
      const response = await api('/ready');
      assert.equal(response.code, 503);
      assert.deepEqual(response.body, { success: false, error: 'Database is temporarily unavailable.' });
      const line = warnings.mock.calls.at(-1)?.arguments[0] as string;
      assert.deepEqual(JSON.parse(line), {
        event: 'database_unavailable', category, environment: 'preview',
        requestId: response.headers.get('X-Request-ID'), stage, errors
      });
      assert.doesNotMatch(line, /fictional-user|fictional-password|internal\.example\.test|192\.0\.2\.27|customer@example\.test/);
    }

    try {
      process.env.MONGODB_URI = 'invalid-scheme://' + privateMarker;
      await expectFailure('parse', 'connection_failed', [{ name: 'MongoParseError' }]);

      process.env.MONGODB_URI = previewURI;
      const masked = Object.assign(new Error(privateMarker), {
        name: privateMarker, code: privateMarker, syscall: privateMarker, address: '192.0.2.27'
      });
      const nested = Object.assign(new Error('customer@example.test'), { code: 'ENETUNREACH', syscall: 'connect' });
      const error = Object.assign(new TypeError(privateMarker, {
        cause: new AggregateError([masked, nested], privateMarker)
      }), {
        reason: { servers: new Map([['internal.example.test', {
          error: Object.assign(new Error(privateMarker), { code: 'ENODATA', syscall: 'querySrv' })
        }]]) }
      });
      const connect = context.mock.method(mongoose, 'connect', async () => { throw error; });
      try {
        await expectFailure('connect', 'connection_failed', [
          { name: 'TypeError' }, { name: 'AggregateError' },
          { name: 'Error', code: 'ENETUNREACH', syscall: 'connect' },
          { name: 'Error', code: 'ENODATA', syscall: 'querySrv' }
        ]);
      } finally {
        connect.mock.restore();
      }

      await connectDB();
      assert(mongoose.connection.db);
      const command = context.mock.method(mongoose.connection.db, 'command', async () => {
        throw new mongoose.mongo.MongoServerError({ code: 13, message: privateMarker });
      });
      try {
        await expectFailure('ping', 'database_permission_denied', [{ name: 'MongoServerError', code: 13 }]);
      } finally {
        command.mock.restore();
      }
      assert.equal(warnings.mock.callCount(), 3);
    } finally {
      if (previousEnvironment === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = previousEnvironment;
      process.env.MONGODB_URI = previousURI;
      await disconnectDB();
      await connectDB(testURI);
    }
  });

  test('leaves public planning APIs available and denies account operations in production portfolio mode', async context => {
    const previousEnvironment = process.env.VERCEL_ENV;
    const previousOptIn = process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE;
    process.env.VERCEL_ENV = 'production';
    delete process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE;
    assert(mongoose.connection.db);
    const ping = context.mock.method(mongoose.connection.db, 'command', async () => {
      throw new Error('Portfolio mode should never ping the database.');
    });
    try {
      assert.deepEqual((await api('/capabilities')).body, {
        success: true, data: { workspace: false, registration: false }
      });
      assert.deepEqual((await api('/ready')).body, { status: 'ready', database: { status: 'disabled' } });
      assert.deepEqual((await api('/health')).body, { status: 'ok', database: { status: 'disabled' } });
      assert.equal((await api('/solar-resource?latitude=invalid&longitude=0')).code, 400);
      assert.equal(ping.mock.callCount(), 0);
      for (const [path, method] of [
        ['/auth/register', 'POST'], ['/auth/login', 'POST'], ['/auth/session', 'GET'], ['/auth/logout', 'POST'],
        ['/assessments', 'GET'], ['/assessments', 'POST'], ['/workflows/leads', 'GET'],
        ['/workflows/leads', 'POST'], ['/community', 'GET'], ['/optimiser/solve', 'POST'],
        ['/support/requests', 'POST'], ['/audit-logs', 'GET'], ['/ai/assistant', 'POST']
      ]) {
        const response = await api(path, { method, cookie: customerCookie });
        assert.equal(response.code, 403, path);
        assert.equal(response.headers.get('set-cookie'), null);
      }
    } finally {
      if (previousEnvironment === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = previousEnvironment;
      if (previousOptIn === undefined) delete process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE;
      else process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE = previousOptIn;
    }
    assert.deepEqual((await api('/capabilities')).body, {
      success: true, data: { workspace: true, registration: true }
    });
  });

  test('blocks production registration and refuses a preview URI before connecting when workspaces are enabled', async context => {
    await disconnectDB();
    const previousURI = process.env.MONGODB_URI;
    const previousEnvironment = process.env.VERCEL_ENV;
    const previousOptIn = process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE;
    process.env.VERCEL_ENV = 'production';
    process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE = '1';
    process.env.MONGODB_URI = `mongodb://127.0.0.1:${port}/${dbName}_preview`;
    const warnings = context.mock.method(console, 'warn', () => {});
    try {
      assert.deepEqual((await api('/capabilities')).body, {
        success: true, data: { workspace: true, registration: false }
      });
      const registration = await api('/auth/register', { method: 'POST', body: {
        email: 'release-gate@example.test', name: 'Fictional Account', password
      } });
      assert.equal(registration.code, 403);
      assert.equal(registration.headers.get('set-cookie'), null);
      const readiness = await api('/ready');
      assert.equal(readiness.code, 503);
      assert.deepEqual(readiness.body, { success: false, error: 'Database is temporarily unavailable.' });
      assert.equal(warnings.mock.callCount(), 1);
      assert.deepEqual(JSON.parse(warnings.mock.calls[0].arguments[0] as string), {
        event: 'database_unavailable',
        category: 'production_database_required',
        environment: 'production',
        requestId: readiness.headers.get('X-Request-ID')
      });
      assert.equal(mongoose.connection.readyState, 0);
    } finally {
      if (previousEnvironment === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = previousEnvironment;
      if (previousOptIn === undefined) delete process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE;
      else process.env.SOLARIS_ENABLE_PRODUCTION_WORKSPACE = previousOptIn;
      process.env.MONGODB_URI = previousURI;
      await connectDB(testURI);
    }
    assert.equal(await Account.exists({ email: 'release-gate@example.test' }), null);
  });
});

describe('Phase 4 enquiries', () => {
  test('returns a sanitized database error for an interrupted enquiry read', async () => {
    const customer = await register('enquiry-retry@example.test');
    const find = Lead.find;
    Lead.find = (() => { throw new mongoose.mongo.MongoNetworkError('Fictional driver diagnostic'); }) as typeof Lead.find;
    try {
      const interrupted = await api('/workflows/leads', { cookie: customer.cookie });
      assert.equal(interrupted.code, 503);
      assert.deepEqual(interrupted.body, { success: false, error: 'Database is temporarily unavailable.' });
    } finally {
      Lead.find = find;
    }
    const recovered = await api('/workflows/leads', { cookie: customer.cookie });
    assert.equal(recovered.code, 200);
    assert.deepEqual(recovered.body.data, []);
  });

  test('persists account-owned enquiries and atomically guards assignment and activity', async () => {
    const customer = await register('enquiry-owner@example.test');
    const stranger = await register('enquiry-stranger@example.test');
    const assignee = await register('enquiry-assignee@example.test');
    const unrelated = await register('enquiry-unrelated@example.test');
    const admin = await register('enquiry-admin@example.test');
    await Account.updateMany({ _id: { $in: [assignee.id, unrelated.id] } }, { role: 'employee' });
    await Account.updateOne({ _id: admin.id }, { role: 'admin' });

    const saved = await api('/assessments', { method: 'POST', cookie: customer.cookie, body: assessment });
    assert.equal(saved.code, 201);
    const body = {
      requestId: randomUUID(), kind: 'rooftop', location: 'Example district',
      contact: 'in_app', requirements: 'Review available roof area', assessmentId: saved.body.data._id
    };
    const post = (cookie: string, payload = body) => api('/workflows/leads', { method: 'POST', cookie, body: payload });
    assert.equal((await api('/workflows/leads')).code, 401);
    assert.equal((await post(stranger.cookie)).code, 404);
    const submissions = await Promise.all([post(customer.cookie), post(customer.cookie)]);
    assert.deepEqual(submissions.map(result => result.code).sort(), [200, 201]);
    const id = submissions[0].body.data.id;
    assert.equal(submissions[1].body.data.id, id);
    assert.equal(await Lead.countDocuments({ ownerId: customer.id }), 1);
    assert.equal((await post(customer.cookie, { ...body, location: 'Conflicting retry' })).code, 409);
    assert.equal((await post(customer.cookie, { ...body, requestId: randomUUID(), stage: 'qualified' } as typeof body)).code, 400);

    const path = '/workflows/leads/' + id;
    const patch = (cookie: string, payload: unknown) => api(path, { method: 'PATCH', cookie, body: payload });
    assert.equal((await api(path, { cookie: stranger.cookie })).code, 404);
    assert.equal((await api(path, { cookie: assignee.cookie })).code, 404);
    assert.equal((await patch(customer.cookie, { version: 0, stage: 'contacted' })).code, 403);
    assert.equal((await patch(admin.cookie, { version: 0, stage: 'qualified' })).code, 409);
    assert.equal((await patch(admin.cookie, { version: 0, employeeId: stranger.id })).code, 404);
    assert.equal((await api('/workflows/employees', { cookie: assignee.cookie })).code, 403);
    const employees = await api('/workflows/employees', { cookie: admin.cookie });
    assert.equal(employees.code, 200);
    assert(employees.body.data.some((employee: { id: string }) => employee.id === assignee.id));
    assert.doesNotMatch(JSON.stringify(employees.body), /@example.test|passwordHash/);

    assert.equal((await patch(admin.cookie, { version: 0, employeeId: assignee.id })).code, 200);
    assert.equal((await patch(assignee.cookie, { version: 1, employeeId: unrelated.id })).code, 403);
    const concurrent = await Promise.all([
      patch(assignee.cookie, { version: 1, stage: 'contacted' }),
      patch(assignee.cookie, { version: 1, stage: 'contacted' })
    ]);
    assert.deepEqual(concurrent.map(result => result.code).sort(), [200, 409]);
    assert.equal((await patch(assignee.cookie, { version: 2, note: 'Internal fictional note' })).code, 200);
    assert.equal((await patch(assignee.cookie, { version: 3, stage: 'qualified' })).code, 200);

    const ownerView = await api(path, { cookie: customer.cookie });
    assert.equal(ownerView.body.data.stage, 'qualified');
    assert.equal(ownerView.body.data.history.length, 3);
    assert.doesNotMatch(JSON.stringify(ownerView.body), /Internal fictional note|employeeId|actorId|updatedAt|version/);
    const staffView = await api(path, { cookie: assignee.cookie });
    assert.match(JSON.stringify(staffView.body), /Internal fictional note/);
    assert.equal((await api('/workflows/leads?status=qualified', { cookie: assignee.cookie })).body.data.length, 1);
    assert.equal((await api('/workflows/leads?status=new', { cookie: assignee.cookie })).body.data.length, 0);
    assert.equal((await api('/workflows/leads', { cookie: unrelated.cookie })).body.data.length, 0);

    assert.equal((await patch(admin.cookie, { version: 4, employeeId: unrelated.id })).code, 200);
    assert.equal((await api(path, { cookie: assignee.cookie })).code, 404);
    assert.equal((await patch(assignee.cookie, { version: 5, note: 'Former assignment' })).code, 404);
    assert.equal((await api(path, { cookie: unrelated.cookie })).code, 200);
    assert.equal((await api('/workflows/leads?before=invalid', { cookie: customer.cookie })).code, 400);
  });
});

describe('Phase 4 operations', () => {
  async function prepare(prefix: string) {
    const customer = await register(prefix + '-customer@example.test');
    const stranger = await register(prefix + '-stranger@example.test');
    const employee = await register(prefix + '-employee@example.test');
    const otherEmployee = await register(prefix + '-other-employee@example.test');
    const admin = await register(prefix + '-admin@example.test');
    await Account.updateMany({ _id: { $in: [employee.id, otherEmployee.id] } }, { role: 'employee' });
    await Account.updateOne({ _id: admin.id }, { role: 'admin' });
    const saved = await api('/assessments', { method: 'POST', cookie: customer.cookie, body: assessment });
    assert.equal(saved.code, 201);
    const created = await api('/workflows/leads', {
      method: 'POST', cookie: customer.cookie,
      body: { requestId: randomUUID(), kind: 'rooftop', location: 'Test district', contact: 'in_app', requirements: 'Survey roof', assessmentId: saved.body.data._id }
    });
    assert.equal(created.code, 201);
    const id = created.body.data.id as string;
    const leadPath = '/workflows/leads/' + id;
    const path = leadPath + '/quotes';
    const projectPath = leadPath + '/project';
    const request = (at: string, method: string, cookie: string, body?: unknown) => api(at, { method, cookie, body });
    const assigned = await request(leadPath, 'PATCH', admin.cookie, { version: 0, employeeId: employee.id });
    assert.equal(assigned.code, 200);
    for (const [index, stage] of ['contacted', 'qualified', 'assessment'].entries()) {
      assert.equal((await request(leadPath, 'PATCH', employee.cookie, { version: index + 1, stage })).code, 200);
    }
    const price = {
      equipmentPaise: 10000000, installationPaise: 5000000, discountPaise: 1000000,
      taxBps: 1800, subsidyPaise: 2000000, assumptions: 'Fictional prices and confirmed subsidy for test use.',
      terms: 'Fictional warranty terms', validThrough: new Date(Date.now() + 86400000).toISOString().slice(0, 10)
    };
    const draft = (cookie: string, version: number, changes = {}) => request(path, 'POST', cookie, { version, ...price, ...changes });
    const decide = (cookie: string, revision: number, decision: unknown) => request(path + '/' + revision, 'PATCH', cookie, { decision });
    return { customer, stranger, employee, otherEmployee, admin, id, leadPath, path, projectPath, price, draft, decide, request, saved: saved.body.data };
  }

  test('freezes deterministic pricing and enforces revision, expiry, approval and ownership', async () => {
    const { customer, stranger, employee, otherEmployee, admin, id, path, projectPath, draft, decide, request, saved } = await prepare('quote');
    assert.equal((await api(path)).code, 401);
    assert.equal((await draft(otherEmployee.cookie, 4)).code, 404);
    assert.equal((await draft(customer.cookie, 4)).code, 403);
    assert.equal((await draft(employee.cookie, 4, { totalPaise: 1 })).code, 400);
    assert.equal((await draft(employee.cookie, 4, { taxBps: 10001 })).code, 400);
    assert.equal((await draft(employee.cookie, 4, { discountPaise: 16000000 })).code, 400);
    const original = await draft(employee.cookie, 4);
    assert.equal(original.code, 201, JSON.stringify(original.body));
    const quote = original.body.data.revisions[0];
    assert.equal(quote.state, 'draft');
    assert.equal(quote.taxPaise, 2520000);
    assert.equal(quote.totalPaise, 14520000);
    assert.equal(quote.assessment.id, saved._id);
    assert.equal(quote.assessment.capacityKw, saved.recommendedCapacityKw);
    assert.equal(quote.assessment.annualGenerationKwh, saved.estAnnualGenerationKwh);
    assert.equal(quote.assessment.paybackYears, Math.round(145200 / (12 * saved.monthlySavingsInr) * 100) / 100);
    assert.deepEqual((await api(path, { cookie: customer.cookie })).body.data.revisions, []);
    assert.equal((await decide(customer.cookie, 1, 'accept')).code, 404);
    assert.equal((await decide(employee.cookie, 1, 'approve')).code, 403);
    assert.equal((await request(projectPath, 'POST', employee.cookie, { revision: 1 })).code, 409);
    assert.equal((await decide(admin.cookie, 1, 'approve')).code, 200);
    assert.equal((await decide(stranger.cookie, 1, 'accept')).code, 404);
    assert.equal((await decide(customer.cookie, 1, ['approve'])).code, 400);

    await Lead.updateOne({ _id: id, 'quotes.revision': 1 }, { $set: { 'quotes.$.validThrough': '2000-01-01' } });
    assert.equal((await api(path, { cookie: customer.cookie })).body.data.revisions[0].state, 'expired');
    assert.equal((await decide(customer.cookie, 1, 'accept')).code, 409);
    const second = await draft(admin.cookie, 6, { equipmentPaise: 11000000 });
    assert.equal(second.code, 201);
    assert.equal(second.body.data.revisions[0].equipmentPaise, quote.equipmentPaise);
    assert.equal((await decide(admin.cookie, 2, 'approve')).code, 403);
    assert.equal((await decide(customer.cookie, 1, 'accept')).code, 409);
    const third = await draft(employee.cookie, 7);
    assert.equal(third.code, 201);
    assert.equal((await decide(admin.cookie, 3, 'reject')).code, 200);
    assert.equal((await decide(customer.cookie, 3, 'accept')).code, 404);
    assert.equal((await draft(employee.cookie, 9)).code, 201);
    assert.equal((await decide(admin.cookie, 4, 'approve')).code, 200);
    assert.equal((await decide(customer.cookie, 4, 'decline')).code, 200);
    assert.equal((await decide(customer.cookie, 4, 'accept')).code, 409);
    assert.equal((await draft(employee.cookie, 12)).code, 201);
    assert.equal((await decide(admin.cookie, 5, 'approve')).code, 200);
    const responses = await Promise.all([decide(customer.cookie, 5, 'accept'), decide(customer.cookie, 5, 'accept')]);
    assert.deepEqual(responses.map(response => response.code).sort(), [200, 409]);
    assert.equal((await draft(employee.cookie, 15)).code, 409);
    const reopened = await Lead.findById(id).orFail();
    assert.equal(reopened.stage, 'won');
    assert.equal(reopened.quoteEvents?.filter(item => item.type === 'quote_accepted').length, 1);
    assert.equal((await api('/workflows/notifications', { cookie: stranger.cookie })).body.data.length, 0);
    assert((await api('/workflows/notifications', { cookie: customer.cookie })).body.data.some((item: { message: string }) => item.message.includes('revision 5 accepted')));
  });

  test('persists idempotent installations, private metadata and scoped service updates', async () => {
    const { customer, stranger, employee, otherEmployee, admin, id, projectPath, draft, decide, request } = await prepare('operations');
    assert.equal((await draft(employee.cookie, 4)).code, 201);
    assert.equal((await decide(admin.cookie, 1, 'approve')).code, 200);
    assert.equal((await decide(customer.cookie, 1, 'accept')).code, 200);
    const projectRequest = () => request(projectPath, 'POST', employee.cookie, { revision: 1 });
    const installations = await Promise.all([projectRequest(), projectRequest()]);
    assert.deepEqual(installations.map(result => result.code).sort(), [200, 201], JSON.stringify(installations));
    assert.equal((await request(projectPath, 'POST', otherEmployee.cookie, { revision: 1 })).code, 404);

    const project = '/workflows/projects/' + id;
    const change = (cookie: string, body: unknown) => request(project, 'PATCH', cookie, body);
    assert.equal((await change(employee.cookie, { version: 8, action: 'advance', stage: 'procurement', update: 'Skipped ahead.' })).code, 409);
    assert.equal((await change(employee.cookie, { version: 8, action: 'schedule', stage: 'site survey', due: '2027-02-30' })).code, 400);
    assert.equal((await change(customer.cookie, { version: 8, action: 'advance', stage: 'site survey', update: 'Wrong role.' })).code, 403);
    assert.equal((await change(employee.cookie, { version: 8, action: 'schedule', stage: 'site survey', due: '2027-03-01' })).code, 200);
    const advanced = await change(employee.cookie, { version: 9, action: 'advance', stage: 'site survey', update: 'Survey booked.' });
    assert.equal(advanced.code, 200);
    assert.equal(advanced.body.data.stage, 'site survey');
    assert.equal(advanced.body.data.milestones[1].due, '2027-03-01');
    assert.equal((await change(admin.cookie, { version: 10, action: 'assign', employeeId: otherEmployee.id })).code, 200);
    assert.equal((await change(employee.cookie, { version: 11, action: 'schedule', stage: 'installation', due: '2027-03-17' })).code, 404);

    const metadata = { kind: 'project', name: 'fixture.pdf', mime: 'application/pdf', size: 400 };
    const documents = project + '/documents';
    assert.equal((await request(documents, 'POST', customer.cookie, { ...metadata, name: '../fixture.pdf' })).code, 400);
    assert.equal((await request(documents, 'POST', customer.cookie, { ...metadata, name: 'fixture.jpg' })).code, 400);
    assert.equal((await request(documents, 'POST', customer.cookie, { ...metadata, size: 6000001 })).code, 400);
    assert.equal((await request(documents, 'POST', customer.cookie, { ...metadata, bytes: 'base64' })).code, 400);
    assert.equal((await request(documents, 'POST', customer.cookie, { ...metadata, kind: 'agreement' })).code, 403);
    assert.equal((await request(documents, 'POST', stranger.cookie, metadata)).code, 404);
    const registration = await request(documents, 'POST', customer.cookie, metadata);
    assert.equal(registration.code, 201);
    const document = registration.body.data.documents[0];
    assert.equal(document.name, 'fixture.pdf');
    assert.equal(document.canArchive, true);
    assert.doesNotMatch(JSON.stringify(document), /authorId|url|download/);
    assert.equal((await request(documents + '/' + document.id, 'PATCH', otherEmployee.cookie, { action: 'archive' })).code, 404);
    assert.equal((await request(documents + '/' + document.id, 'PATCH', customer.cookie, { action: 'archive' })).code, 200);
    assert.equal((await api('/workflows/projects', { cookie: stranger.cookie })).body.data.length, 0);
    const customerProject = (await api('/workflows/projects', { cookie: customer.cookie })).body.data[0];
    assert.equal(customerProject.stage, 'site survey');
    assert.equal(customerProject.documents.length, 0);
    assert.doesNotMatch(JSON.stringify(customerProject), /actorId|employeeId/);
    assert.equal((await api('/workflows/projects', { cookie: employee.cookie })).body.data.length, 0);
    for (const [index, stage] of ['design review', 'procurement', 'installation', 'inspection', 'commissioning', 'completed'].entries()) {
      const progressed = await change(otherEmployee.cookie, { version: index + 13, action: 'advance', stage, update: 'Fictional milestone verified.' });
      assert.equal(progressed.code, 200);
    }
    assert.equal((await change(otherEmployee.cookie, { version: 19, action: 'advance', stage: 'planning', update: 'Reopen.' })).code, 409);

    const file = Buffer.from('%PDF-1.7\nFictional installation test fixture.\n%%EOF\n');
    const upload = (cookie: string, body = file) => fetch(base + '/api' + documents + '/files', {
      method: 'POST', body, headers: { Cookie: cookie, 'X-Solaris-Request': '1', 'Content-Type': 'application/pdf',
        'X-Solaris-Document': encodeURIComponent(JSON.stringify({ kind: 'project', name: 'test fixture.pdf' })) }
    });
    assert.equal((await upload(stranger.cookie)).status, 404);
    assert.equal((await upload(customer.cookie, Buffer.from('not a PDF'))).status, 400);
    const uploaded = await upload(customer.cookie);
    assert.equal(uploaded.status, 201);
    const projectRecord = (await uploaded.json()).data;
    const savedFile = projectRecord.documents[0];
    assert.equal(savedFile.hasFile, true);
    assert.doesNotMatch(JSON.stringify(projectRecord), /Fictional installation test fixture|content/);
    const download = (cookie: string) => fetch(base + '/api' + documents + '/' + savedFile.id + '/file', { headers: { Cookie: cookie } });
    assert.equal((await download(stranger.cookie)).status, 404);
    assert.equal((await download(employee.cookie)).status, 404);
    const retrieved = await download(otherEmployee.cookie);
    assert.equal(retrieved.status, 200);
    assert.equal(retrieved.headers.get('cache-control'), 'no-store');
    assert.match(retrieved.headers.get('content-disposition') ?? '', /^attachment; /);
    assert.deepEqual(Buffer.from(await retrieved.arrayBuffer()), file);
    assert.equal((await request(documents + '/' + savedFile.id, 'PATCH', customer.cookie, { action: 'archive' })).code, 200);
    assert.equal((await download(customer.cookie)).status, 404);

    const service = project + '/maintenance';
    const issue = { requestId: randomUUID(), description: 'Check fictional inverter.', category: 'inverter', urgency: 'routine' };
    assert.equal((await request(service, 'POST', stranger.cookie, issue)).code, 404);
    const created = await request(service, 'POST', customer.cookie, issue);
    assert.equal(created.code, 201, JSON.stringify(created.body));
    assert.equal((await request(service, 'POST', customer.cookie, { ...issue, urgency: 'high' })).code, 409);
    assert.equal((await request(service, 'POST', customer.cookie, issue)).code, 200);
    const ticket = '/workflows/maintenance/' + created.body.data.id;
    assert.equal((await api('/support/requests', { cookie: employee.cookie })).body.data.some((item: { ticketId: string }) => item.ticketId === created.body.data.ticketId), false);
    assert.equal((await request(ticket, 'PATCH', employee.cookie, { version: 0, action: 'advance', status: 'resolved' })).code, 404);
    assert.equal((await request(ticket, 'PATCH', admin.cookie, { version: 0, action: 'assign', employeeId: otherEmployee.id })).code, 200);
    assert.equal((await request(ticket, 'PATCH', otherEmployee.cookie, { version: 1, action: 'priority', urgency: 'high' })).code, 200);
    assert.equal((await request(service, 'POST', customer.cookie, issue)).code, 200);
    assert.equal((await request(ticket, 'PATCH', otherEmployee.cookie, { version: 2, action: 'advance', status: 'in_progress' })).code, 200);
    assert.equal((await request(ticket, 'PATCH', otherEmployee.cookie, { version: 3, action: 'advance', status: 'resolved' })).code, 400);
    assert.equal((await request(ticket, 'PATCH', otherEmployee.cookie, { version: 3, action: 'advance', status: 'resolved', resolutionNotes: 'Fictional issue resolved.' })).code, 200);
    assert.equal((await request(ticket, 'PATCH', otherEmployee.cookie, { version: 4, action: 'advance', status: 'closed' })).code, 200);
    const tickets = (await api('/workflows/maintenance', { cookie: customer.cookie })).body.data;
    assert.equal(tickets[0].status, 'closed');
    assert.equal(tickets[0].resolutionNotes, 'Fictional issue resolved.');
    assert.equal((await api('/workflows/maintenance', { cookie: stranger.cookie })).body.data.length, 0);
    assert.equal((await api('/workflows/maintenance', { cookie: employee.cookie })).body.data.length, 0);

    const assignedNotices = (await api('/workflows/notifications', { cookie: otherEmployee.cookie })).body.data;
    assert(assignedNotices.some((item: { source: string }) => item.source === 'installation'));
    assert(assignedNotices.some((item: { source: string }) => item.source === 'maintenance'));
    const formerNotices = (await api('/workflows/notifications', { cookie: employee.cookie })).body.data;
    assert(formerNotices.some((item: { source: string }) => item.source === 'enquiry'));
    assert(!formerNotices.some((item: { source: string }) => item.source === 'installation'));
    assert.doesNotMatch(JSON.stringify(assignedNotices), /actorId|recipients|Check fictional inverter|Fictional issue resolved/);
  });

  test('summarizes persisted leads, quotations and work by current account scope', async () => {
    const { customer, stranger, employee, otherEmployee, admin, draft, decide, projectPath, request, leadPath, id } = await prepare('summary');
    const summary = async (cookie: string) => {
      const result = await api('/workflows/summary', { cookie });
      assert.equal(result.code, 200, JSON.stringify(result.body));
      return result.body.data;
    };
    assert.equal((await api('/workflows/summary')).code, 401);
    assert.equal((await draft(employee.cookie, 4)).code, 201);
    assert.equal((await summary(customer.cookie)).pendingQuotes, 0);
    const assigned = await summary(employee.cookie);
    assert.deepEqual(assigned.pipeline, [{ stage: 'assessment', count: 1 }]);
    assert.equal(assigned.pendingQuotes, 1);
    assert.equal(assigned.quoteQueue[0].id, id);
    assert.equal(assigned.unassigned, undefined);
    assert.equal(assigned.assessments, undefined);
    assert.equal((await summary(otherEmployee.cookie)).pendingQuotes, 0);
    assert((await summary(admin.cookie)).quoteQueue.some((row: { id: string }) => row.id === id));
    assert.equal((await decide(admin.cookie, 1, 'approve')).code, 200);
    const owner = await summary(customer.cookie);
    assert.equal(owner.assessments, 1);
    assert.equal(owner.pendingQuotes, 1);
    assert.equal(owner.quoteQueue[0].revision, 1);
    assert.deepEqual((await summary(stranger.cookie)).pipeline, []);
    assert.equal((await summary(stranger.cookie)).pendingQuotes, 0);
    assert.equal((await decide(customer.cookie, 1, 'accept')).code, 200);
    assert.equal((await request(projectPath, 'POST', employee.cookie, { revision: 1 })).code, 201);
    const issue = { requestId: randomUUID(), description: 'Check the test installation.', category: 'inverter', urgency: 'routine' };
    assert.equal((await request('/workflows/projects/' + id + '/maintenance', 'POST', customer.cookie, issue)).code, 201);
    assert.equal((await summary(customer.cookie)).activeInstallations, 1);
    assert.equal((await summary(customer.cookie)).openMaintenance, 1);
    assert.equal((await summary(employee.cookie)).activeInstallations, 1);
    assert.equal((await summary(employee.cookie)).openMaintenance, 0);
    assert.equal((await summary(stranger.cookie)).activeInstallations, 0);
    assert.equal((await request(leadPath, 'PATCH', admin.cookie, { version: 8, employeeId: otherEmployee.id })).code, 200);
    assert.deepEqual((await summary(employee.cookie)).pipeline, []);
    assert.equal((await summary(employee.cookie)).activeInstallations, 1);
    assert.equal((await summary(otherEmployee.cookie)).activeInstallations, 0);
  });

  test('returns a sanitized error if a workflow notification read is interrupted', async () => {
    const customer = await register('operations-outage@example.test');
    const aggregate = Lead.aggregate;
    Lead.aggregate = (() => { throw new mongoose.mongo.MongoNetworkError('Fictional driver diagnostic'); }) as typeof Lead.aggregate;
    try {
      const unavailable = await api('/workflows/notifications', { cookie: customer.cookie });
      assert.equal(unavailable.code, 503);
      assert.deepEqual(unavailable.body, { success: false, error: 'Database is temporarily unavailable.' });
    } finally {
      Lead.aggregate = aggregate;
    }
    assert.deepEqual((await api('/workflows/notifications', { cookie: customer.cookie })).body.data, []);
  });
});
