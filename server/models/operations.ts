import { Schema } from 'mongoose';

const id = Schema.Types.ObjectId;
export const projectStages = ['planning', 'site survey', 'design review', 'procurement', 'installation', 'inspection', 'commissioning', 'completed'] as const;
export const maintenanceStages = ['open', 'technician_assigned', 'in_progress', 'resolved', 'closed'] as const;
export const documentKinds = ['quotation', 'survey', 'agreement', 'commissioning', 'warranty', 'maintenance', 'project'] as const;
export const quoteStates = ['draft', 'approved', 'rejected', 'accepted', 'declined'] as const;

export const notificationEvent = new Schema({
  type: { type: String, required: true },
  at: { type: Date, required: true },
  actorId: { type: id, required: true },
  recipients: [id],
  message: { type: String, required: true, maxlength: 240 }
});

const assessmentSnapshot = new Schema({
  id: { type: id, required: true },
  createdAt: { type: Date, required: true },
  capacityKw: { type: Number, required: true },
  annualGenerationKwh: { type: Number, required: true },
  monthlySavingsInr: { type: Number, required: true },
  paybackYears: Number
}, { _id: false });

export const quoteRevision = new Schema({
  revision: { type: Number, required: true },
  authorId: { type: id, required: true },
  createdAt: { type: Date, required: true },
  state: { type: String, enum: quoteStates, required: true },
  wasApproved: { type: Boolean, default: false },
  currency: { type: String, enum: ['INR'], required: true },
  equipmentPaise: { type: Number, required: true, min: 0 },
  installationPaise: { type: Number, required: true, min: 0 },
  discountPaise: { type: Number, required: true, min: 0 },
  taxBps: { type: Number, required: true, min: 0, max: 10000 },
  taxPaise: { type: Number, required: true, min: 0 },
  subsidyPaise: { type: Number, required: true, min: 0 },
  totalPaise: { type: Number, required: true, min: 0 },
  assumptions: { type: String, required: true, maxlength: 1500 },
  terms: { type: String, required: true, maxlength: 2000 },
  validThrough: { type: String, required: true },
  assessment: { type: assessmentSnapshot, required: true }
}, { _id: false });

const milestone = new Schema({
  stage: { type: String, enum: projectStages, required: true },
  due: String,
  reachedAt: Date,
  update: { type: String, maxlength: 1000 }
}, { _id: false });

export const installation = new Schema({
  revision: { type: Number, required: true },
  employeeId: { type: id, required: true },
  stage: { type: String, enum: projectStages, required: true },
  createdAt: { type: Date, required: true },
  milestones: { type: [milestone], required: true },
  events: { type: [notificationEvent], required: true }
}, { _id: false });

export const projectDocument = new Schema({
  kind: { type: String, enum: documentKinds, required: true },
  name: { type: String, maxlength: 160, required: true },
  mime: { type: String, enum: ['application/pdf', 'image/png', 'image/jpeg'], required: true },
  size: { type: Number, min: 1, max: 6000000, required: true },
  authorId: { type: id, required: true },
  createdAt: { type: Date, required: true },
  hasFile: Boolean,
  content: { type: Buffer, select: false },
  archivedAt: Date
});
