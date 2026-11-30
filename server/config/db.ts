import mongoose from 'mongoose';
import type { Response } from 'express';

const DEFAULT_URI = 'mongodb://127.0.0.1:27017/solaris_dheera';
let pendingConnection: Promise<typeof mongoose> | undefined;

class DatabaseConfigurationError extends Error {
  constructor(readonly reason: 'missing_uri' | 'preview_database_required' | 'production_database_required', message: string) {
    super(message);
  }
}

export function connectionFailure(error: unknown, depth = 0): string {
  if (error instanceof DatabaseConfigurationError) return error.reason;
  const driver = mongoose.mongo;
  if (error instanceof driver.MongoParseError) return 'invalid_uri';
  if (!(error instanceof Error)) return 'connection_failed';

  const { code, syscall } = error as NodeJS.ErrnoException;
  if (syscall === 'querySrv' || syscall === 'queryTxt') {
    const record = syscall === 'querySrv' ? 'srv' : 'txt';
    if (code === 'ENOTFOUND' || code === 'ENODATA') return `dns_${record}_missing`;
    if (code === 'ECONNREFUSED' || code === 'EREFUSED') return `dns_${record}_refused`;
    if (code === 'ETIMEOUT' || code === 'ETIMEDOUT') return `dns_${record}_timeout`;
    return `dns_${record}_failed`;
  }
  if (error instanceof driver.MongoServerError
    && (error.code === 18 || error.codeName === 'AuthenticationFailed' || /authentication failed|bad auth/i.test(error.message))) {
    return 'authentication_failed';
  }
  if (error instanceof driver.MongoServerError && error.code === 13) return 'database_permission_denied';
  if (depth < 3) {
    if (error.cause instanceof Error) {
      const cause = connectionFailure(error.cause, depth + 1);
      if (cause !== 'connection_failed') return cause;
    }
    const selection = error instanceof driver.MongoServerSelectionError
      || error instanceof mongoose.Error.MongooseServerSelectionError;
    const topology = selection && 'reason' in error ? error.reason : undefined;
    if (topology && typeof topology === 'object' && 'servers' in topology && topology.servers instanceof Map) {
      const categories = new Set<string>();
      for (const server of topology.servers.values()) {
        const cause = connectionFailure(server.error, depth + 1);
        if (cause !== 'connection_failed' && cause !== 'connection_unavailable') categories.add(cause);
      }
      if (categories.size === 1) return [...categories][0];
      if (categories.size > 1) return 'mixed_connection_failure';
    }
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'host_lookup_failed';
  if (code === 'ETIMEDOUT' || error instanceof driver.MongoNetworkTimeoutError) return 'network_timeout';
  if (error instanceof driver.MongoOperationTimeoutError) return 'operation_timeout';
  if (code === 'ECONNREFUSED') return 'network_refused';
  if (code === 'ECONNRESET') return 'network_reset';
  if (typeof code === 'string' && /^(?:ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_VERIFY_|SELF_SIGNED_CERT_|DEPTH_ZERO_SELF_SIGNED_CERT$)/.test(code)) {
    return 'tls_failed';
  }
  if (error instanceof driver.MongoNetworkError) return 'network_failed';
  if (isDatabaseUnavailable(error)) return 'connection_unavailable';
  return 'connection_failed';
}

export function logDatabaseFailure(error: unknown, requestId?: string) {
  const scope = process.env.VERCEL_ENV;
  console.warn(JSON.stringify({
    event: 'database_unavailable',
    category: connectionFailure(error),
    environment: scope === 'production' || scope === 'preview' ? scope : 'other',
    requestId
  }));
}

export function databaseUnavailable(res: Response) {
  return res.status(503).json({ success: false, error: 'Database is temporarily unavailable.' });
}

export function isDatabaseUnavailable(error: unknown): boolean {
  const driver = mongoose.mongo;
  return error instanceof mongoose.Error.MongooseServerSelectionError
    || error instanceof driver.MongoServerSelectionError
    || error instanceof driver.MongoNetworkError
    || error instanceof driver.MongoOperationTimeoutError
    || error instanceof driver.MongoNotConnectedError
    || error instanceof driver.MongoTopologyClosedError
    || error instanceof driver.MongoClientClosedError
    || (error instanceof mongoose.Error && /buffering timed out/.test(error.message));
}

export async function connectDB(uri?: string): Promise<typeof mongoose> {
  if (isDbConnected()) return mongoose;

  const scope = process.env.VERCEL_ENV;
  const connectionUri = uri || process.env.MONGODB_URI ||
    (process.env.NODE_ENV === 'production' || process.env.VERCEL || scope ? undefined : DEFAULT_URI);
  if (!connectionUri) throw new DatabaseConfigurationError('missing_uri', 'Database configuration is missing.');
  if (scope === 'production' || scope === 'preview' || process.env.VERCEL) {
    // The driver parses the URI without making a connection.
    const database = new mongoose.mongo.MongoClient(connectionUri).options.dbName;
    if (scope === 'production' && database !== 'solaris_production') {
      throw new DatabaseConfigurationError('production_database_required', 'The dedicated production database is required.');
    }
    if (scope !== 'production' && !database?.endsWith('_preview')) {
      throw new DatabaseConfigurationError('preview_database_required', 'A dedicated preview database is required.');
    }
  }

  pendingConnection ??= mongoose.connect(connectionUri, {
    serverSelectionTimeoutMS: 2500
  }).finally(() => {
    pendingConnection = undefined;
  });

  return await pendingConnection;
}

export function isDbConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function ensureDbConnected(requestId?: string): Promise<boolean> {
  if (isDbConnected()) return true;
  try {
    await connectDB();
    return true;
  } catch (error) {
    logDatabaseFailure(error, requestId);
    return false;
  }
}

export async function checkDbReadiness(requestId?: string): Promise<boolean> {
  try {
    await connectDB();
    const database = mongoose.connection.db;
    if (!database) return false;
    await database.command({ ping: 1 }, { timeoutMS: 2500 });
    return true;
  } catch (error) {
    logDatabaseFailure(error, requestId);
    return false;
  }
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
