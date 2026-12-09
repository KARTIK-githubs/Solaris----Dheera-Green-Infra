import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { Account } from '../auth/models.js';
import { hashPassword } from '../auth/passwords.js';
import { connectDB, disconnectDB } from '../config/db.js';

async function provision() {
  const uri = process.env.MONGODB_URI;
  if (!uri || process.env.VERCEL || process.env.NODE_ENV === 'production'
    || (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'preview')) {
    throw new Error('Run locally with the isolated Preview database URI.');
  }

  let database: string | undefined;
  try {
    database = new mongoose.mongo.MongoClient(uri).options.dbName;
  } catch {
    throw new Error('The Preview database URI is invalid.');
  }
  if (!database?.endsWith('_preview')) {
    throw new Error('The URI must explicitly name a database ending in _preview.');
  }

  const run = randomBytes(6).toString('hex');
  const accounts = [];
  for (const role of ['admin', 'employee'] as const) {
    const email = `solaris-preview-${run}-${role}@example.test`;
    const password = randomBytes(24).toString('base64url');
    accounts.push({ name: `Fictional Solaris Preview ${role}`, email, role, password, passwordHash: await hashPassword(password) });
  }

  try {
    await connectDB(uri);
    await Account.init();
    await Account.insertMany(accounts.map(({ name, email, role, passwordHash }) => ({ name, email, role, passwordHash })));
    console.table(accounts.map(({ role, email, password }) => ({ role, email, password })));
  } catch {
    throw new Error('Could not provision the Preview fixtures. Check the isolated database connection and write permissions.');
  } finally {
    await disconnectDB();
  }
}

provision().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
