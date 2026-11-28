import mongoose from 'mongoose';
import type { Response } from 'express';

const DEFAULT_URI = 'mongodb://127.0.0.1:27017/solaris_dheera';
let pendingConnection: Promise<typeof mongoose> | undefined;

class DatabaseConfigurationError extends Error {
  constructor(readonly reason: 'missing_uri' | 'preview_database_required', message: string) {
    super(message);
  }
}

function connectionFailure(error: unknown) {
  if (error instanceof DatabaseConfigurationError) return error.reason;
  if (error instanceof mongoose.mongo.MongoParseError) return 'invalid_uri';
  if (error instanceof mongoose.mongo.MongoServerError
    && (error.code === 18 || /authentication failed|bad auth/i.test(error.message))) {
    return 'authentication_failed';
  }
  if (isDatabaseUnavailable(error)) return 'connection_unavailable';
  return 'connection_failed';
}

export function databaseUnavailable(res: Response) {
  return res.status(503).json({ success: false, error: 'Database is temporarily unavailable.' });
}

export function isDatabaseUnavailable(error: unknown): boolean {
  const driver = mongoose.mongo;
  return error instanceof mongoose.Error.MongooseServerSelectionError
    || error instanceof driver.MongoServerSelectionError
    || error instanceof driver.MongoNetworkError
    || error instanceof driver.MongoNotConnectedError
    || error instanceof driver.MongoTopologyClosedError
    || error instanceof driver.MongoClientClosedError
    || (error instanceof mongoose.Error && /buffering timed out/.test(error.message));
}

export async function connectDB(uri?: string): Promise<typeof mongoose> {
  if (isDbConnected()) return mongoose;

  const connectionUri = uri || process.env.MONGODB_URI ||
    (process.env.NODE_ENV === 'production' || process.env.VERCEL ? undefined : DEFAULT_URI);
  if (!connectionUri) throw new DatabaseConfigurationError('missing_uri', 'Database configuration is missing.');
  if (process.env.VERCEL_ENV === 'preview' || (process.env.VERCEL && process.env.VERCEL_ENV !== 'production')) {
    // The driver parses the URI without making a connection.
    const database = new mongoose.mongo.MongoClient(connectionUri).options.dbName;
    if (!database?.endsWith('_preview')) {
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

export async function ensureDbConnected(): Promise<boolean> {
  if (isDbConnected()) return true;
  try {
    await connectDB();
    return true;
  } catch (error) {
    // Driver error messages can contain deployment or connection details.
    console.warn('[Solaris API] Database connection failed:', connectionFailure(error));
    return false;
  }
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
