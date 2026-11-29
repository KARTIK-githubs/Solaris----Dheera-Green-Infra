import { Schema, model } from 'mongoose';
import { installation, notificationEvent, projectDocument, quoteRevision } from './operations.js';

export const leadStages = ['new', 'contacted', 'qualified', 'assessment', 'quotation', 'won', 'lost'] as const;
export type LeadStage = typeof leadStages[number];
export const leadTransitions: Record<LeadStage, readonly LeadStage[]> = {
  new: ['contacted', 'lost'],
  contacted: ['qualified', 'lost'],
  qualified: ['assessment', 'lost'],
  assessment: ['quotation', 'lost'],
  quotation: ['lost'],
  won: [],
  lost: []
};

const event = new Schema({
  type: { type: String, enum: ['created', 'assigned', 'stage', 'note'], required: true },
  actorId: { type: Schema.Types.ObjectId, required: true },
  at: { type: Date, required: true },
  stage: { type: String, enum: leadStages },
  employeeId: Schema.Types.ObjectId,
  note: { type: String, maxlength: 1200 },
  recipients: [Schema.Types.ObjectId],
  message: { type: String, maxlength: 240 }
});

const schema = new Schema({
  ownerId: { type: Schema.Types.ObjectId, required: true, immutable: true },
  requestId: { type: String, required: true, immutable: true },
  employeeId: Schema.Types.ObjectId,
  assessmentId: { type: Schema.Types.ObjectId, immutable: true },
  kind: { type: String, enum: ['rooftop', 'community'], required: true },
  location: { type: String, required: true, maxlength: 160 },
  contact: { type: String, enum: ['account_email', 'in_app'], required: true },
  requirements: { type: String, required: true, maxlength: 1200 },
  stage: { type: String, enum: leadStages, default: 'new', required: true },
  version: { type: Number, default: 0, required: true },
  history: { type: [event], required: true },
  quotes: { type: [quoteRevision], default: undefined },
  quoteEvents: { type: [notificationEvent], default: undefined },
  project: installation,
  documents: { type: [projectDocument], default: undefined }
}, { timestamps: true, versionKey: false });

schema.index({ ownerId: 1, requestId: 1 }, { unique: true });
schema.index({ ownerId: 1, _id: -1 });
schema.index({ employeeId: 1, _id: -1 });
schema.index({ stage: 1, _id: -1 });
schema.index({ 'project.employeeId': 1, _id: -1 });

export const Lead = model('Lead', schema);
