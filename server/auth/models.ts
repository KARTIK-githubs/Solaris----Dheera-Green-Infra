import { model, Schema } from 'mongoose';

export const roles = ['customer', 'employee', 'admin'] as const;
export type AccountRole = typeof roles[number];

const preferences = new Schema({
  discom: { type: String, enum: ['BRPL', 'BYPL', 'TPDDL'], required: true },
  monthlyBillInr: { type: Number, min: 1500, max: 25000, required: true },
  housingType: { type: String, enum: ['Apartment', 'Independent', 'MSME'], required: true },
  terraceAccess: { type: String, enum: ['Shared', 'Private'], required: true },
  primaryGoal: { type: String, enum: ['vnm', 'capex', 'resco'], required: true }
}, { _id: false });

export const Account = model('Account', new Schema({
  name: { type: String, required: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, maxlength: 254 },
  role: { type: String, enum: roles, required: true, default: 'customer' },
  planningPreferences: preferences,
  passwordHash: { type: String, required: true, select: false }
}, { timestamps: true }));

export const Session = model('Session', new Schema({
  _id: { type: String, required: true },
  accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
  expiresAt: { type: Date, required: true, expires: 0 }
}));

export const RateWindow = model('RateWindow', new Schema({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 }
}));

export const CustomerInvite = model('CustomerInvite', new Schema({
  _id: { type: String, required: true },
  tokenHash: { type: String, required: true },
  expiresAt: { type: Date, required: true, expires: 0 }
}));
