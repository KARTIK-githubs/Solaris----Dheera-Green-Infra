import mongoose, { Schema, Document } from 'mongoose';
import { notificationEvent } from './operations.js';

export interface IServiceRequest extends Document {
  ownerId?: mongoose.Types.ObjectId;
  projectId?: mongoose.Types.ObjectId;
  employeeId?: mongoose.Types.ObjectId;
  version?: number;
  initialUrgency?: string;
  events?: { _id: mongoose.Types.ObjectId; type: string; at: Date; actorId: mongoose.Types.ObjectId; recipients: mongoose.Types.ObjectId[]; message: string }[];
  ticketId: string;
  customerName: string;
  consumerNumber: string;
  propertyAddress: string;
  category: 'inverter' | 'inverter_inspection' | 'panel_cleaning' | 'wiring_grid' | 'metering' | 'meter_billing' | 'structural_check' | 'general' | 'general_support';
  description: string;
  urgency: 'low' | 'routine' | 'medium' | 'high' | 'urgent' | 'critical';
  preferredDate?: string;
  status: 'submitted' | 'open' | 'under_review' | 'technician_assigned' | 'in_progress' | 'resolved' | 'closed';
  assignedEngineer?: string;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
  isSynthetic: boolean;
}

const ServiceRequestSchema: Schema = new Schema(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    customerName: {
      type: String,
      required: true,
      trim: true
    },
    consumerNumber: {
      type: String,
      required(this: IServiceRequest) { return !this.projectId; },
      trim: true
    },
    propertyAddress: {
      type: String,
      required(this: IServiceRequest) { return !this.projectId; },
      trim: true
    },
    category: {
      type: String,
      enum: ['inverter', 'inverter_inspection', 'panel_cleaning', 'wiring_grid', 'metering', 'meter_billing', 'structural_check', 'general', 'general_support'],
      default: 'panel_cleaning'
    },
    description: {
      type: String,
      required: true,
      trim: true
    },
    urgency: {
      type: String,
      enum: ['low', 'routine', 'medium', 'high', 'urgent', 'critical'],
      default: 'routine'
    },
    preferredDate: {
      type: String,
      trim: true
    },
    status: {
      type: String,
      enum: ['submitted', 'open', 'under_review', 'technician_assigned', 'in_progress', 'resolved', 'closed'],
      default: 'open'
    },
    assignedEngineer: {
      type: String,
      trim: true
    },
    resolutionNotes: {
      type: String,
      trim: true
    },
    isSynthetic: {
      type: Boolean,
      default: true,
      immutable: true,
      required: true
    }
  },
  {
    timestamps: true
  }
);

ServiceRequestSchema.add({
  ownerId: { type: Schema.Types.ObjectId, ref: 'Account' },
  projectId: { type: Schema.Types.ObjectId, ref: 'Lead', immutable: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'Account' },
  version: Number,
  initialUrgency: { type: String, enum: ['low', 'routine', 'medium', 'high', 'urgent', 'critical'], immutable: true },
  events: { type: [notificationEvent], default: undefined }
});
ServiceRequestSchema.index({ employeeId: 1, _id: -1 });
ServiceRequestSchema.index({ ownerId: 1, createdAt: -1 });

export const ServiceRequest = mongoose.model<IServiceRequest>('ServiceRequest', ServiceRequestSchema);
