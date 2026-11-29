import { Router, type RequestHandler, type Response } from 'express';
import { Types } from 'mongoose';
import { actor, limitAccountOperation, requireRole } from '../auth/access.js';
import { Account } from '../auth/models.js';
import { Assessment } from '../models/Assessment.js';
import { Lead, leadStages, leadTransitions, type LeadStage } from '../models/Lead.js';
import { numberInRange, onlyKeys, text } from '../validation.js';
import { operationsRouter } from './operationsRoutes.js';

export const workflowRouter = Router();
type Principal = ReturnType<typeof actor>;
type LeadDocument = InstanceType<typeof Lead>;
const pageSize = 20;

function endpoint(handler: RequestHandler): RequestHandler {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function objectId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
}

function stage(value: unknown): value is LeadStage {
  return typeof value === 'string' && leadStages.some(item => item === value);
}

function fail(res: Response, status: number, error: string) {
  return res.status(status).json({ success: false, error });
}

function scope(account: Principal) {
  if (account.role === 'customer') return { ownerId: account.id };
  if (account.role === 'employee') return { employeeId: account.id };
  return {};
}

function present(lead: LeadDocument, account: Principal, includeHistory = false) {
  const staff = account.role !== 'customer';
  return {
    id: String(lead._id),
    assessmentId: lead.assessmentId?.toString(),
    kind: lead.kind,
    location: lead.location,
    contact: lead.contact,
    requirements: lead.requirements,
    stage: lead.stage,
    createdAt: lead.createdAt,
    ...(staff && {
      version: lead.version,
      updatedAt: lead.updatedAt,
      employeeId: lead.employeeId?.toString(),
      allowedStages: leadTransitions[lead.stage]
    }),
    ...(includeHistory && {
      history: lead.history
        .filter(event => staff || event.type === 'created' || event.type === 'stage')
        .map(event => ({
          type: event.type, at: event.at, stage: event.stage,
          ...(staff && { actorId: event.actorId?.toString(), employeeId: event.employeeId?.toString(), note: event.note })
        }))
    })
  };
}

workflowRouter.get('/leads', endpoint(async (req, res) => {
  const { before, status } = req.query;
  if ((before !== undefined && !objectId(before)) || (status !== undefined && !stage(status))) {
    return fail(res, 400, 'Invalid lead filters.');
  }
  const account = actor(res);
  const rows = await Lead.find({
    ...scope(account),
    ...(objectId(before) && { _id: { $lt: before } }),
    ...(stage(status) && { stage: status })
  }).select('assessmentId kind location contact requirements stage version createdAt updatedAt employeeId').sort({ _id: -1 }).limit(pageSize + 1);
  const data = rows.slice(0, pageSize).map(row => present(row, account));
  return res.json({ success: true, data, nextCursor: rows.length > pageSize ? data.at(-1)?.id : undefined });
}));

workflowRouter.get('/employees', requireRole('admin'), endpoint(async (req, res) => {
  const before = req.query.before;
  if (before !== undefined && !objectId(before)) return fail(res, 400, 'Invalid employee cursor.');
  const employees = await Account.find({ role: 'employee', ...(objectId(before) && { _id: { $lt: before } }) })
    .select('name').sort({ _id: -1 }).limit(pageSize + 1).lean();
  const data = employees.slice(0, pageSize).map(employee => ({ id: String(employee._id), name: employee.name }));
  return res.json({ success: true, data, nextCursor: employees.length > pageSize ? data.at(-1)?.id : undefined });
}));

workflowRouter.get('/leads/:id', endpoint(async (req, res) => {
  if (!objectId(req.params.id)) return fail(res, 404, 'Enquiry not found.');
  const account = actor(res);
  const lead = await Lead.findOne({ _id: req.params.id, ...scope(account) }).select('-quotes -quoteEvents -project -documents');
  if (!lead) return fail(res, 404, 'Enquiry not found.');
  return res.json({ success: true, data: present(lead, account, true) });
}));

workflowRouter.post('/leads', requireRole('customer'), limitAccountOperation('lead-create', 8), endpoint(async (req, res) => {
  const body = req.body;
  if (!onlyKeys(body, ['requestId', 'kind', 'location', 'contact', 'requirements', 'assessmentId'])) {
    return fail(res, 400, 'Invalid enquiry fields.');
  }
  const { requestId, kind, location, contact, requirements, assessmentId } = body;
  if (typeof requestId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId)
    || (kind !== 'rooftop' && kind !== 'community') || (contact !== 'account_email' && contact !== 'in_app')
    || !text(location, 160) || !text(requirements, 1200) || (assessmentId !== undefined && !objectId(assessmentId))) {
    return fail(res, 400, 'Enter a valid location, contact preference and project requirements.');
  }
  const account = actor(res);
  if (assessmentId && !await Assessment.exists({ _id: assessmentId, ownerId: account.id, isSynthetic: false })) {
    return fail(res, 404, 'Assessment not found.');
  }
  await Lead.init();
  const identity = { ownerId: account.id, requestId };
  const fields = { kind, location: location.trim(), contact, requirements: requirements.trim(), assessmentId } as const;
  try {
    const lead = await Lead.create({
      ...identity, ...fields,
      history: [{ type: 'created', actorId: account.id, at: new Date(), stage: 'new' }]
    });
    return res.status(201).json({ success: true, data: present(lead, account) });
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
    const existing = await Lead.findOne(identity).orFail();
    if (existing.kind !== kind || existing.location !== fields.location || existing.contact !== contact
      || existing.requirements !== fields.requirements || existing.assessmentId?.toString() !== assessmentId) {
      return fail(res, 409, 'This enquiry submission key has already been used.');
    }
    return res.json({ success: true, data: present(existing, account) });
  }
}));

workflowRouter.patch('/leads/:id', requireRole('employee', 'admin'), limitAccountOperation('lead-update', 30), endpoint(async (req, res) => {
  if (!objectId(req.params.id)) return fail(res, 404, 'Enquiry not found.');
  const body = req.body;
  if (!onlyKeys(body, ['version', 'stage', 'employeeId', 'note'])
    || !numberInRange(body.version, Number.MAX_SAFE_INTEGER) || !Number.isSafeInteger(body.version)
    || Object.keys(body).length !== 2) {
    return fail(res, 400, 'Supply a version and one enquiry action.');
  }
  const account = actor(res);
  const filter = { _id: req.params.id, ...scope(account) };
  const lead = await Lead.findOne(filter).select('stage employeeId version');
  if (!lead) return fail(res, 404, 'Enquiry not found.');
  if (lead.version !== body.version) return fail(res, 409, 'This enquiry changed. Refresh and try again.');
  const event = { at: new Date(), actorId: account.id };
  let changes: { employeeId?: Types.ObjectId; stage?: LeadStage } = {};
  let history;
  if ('employeeId' in body) {
    if (account.role !== 'admin') return fail(res, 403, 'Only administrators can assign enquiries.');
    if (!objectId(body.employeeId)) return fail(res, 400, 'Choose a valid employee.');
    if (!await Account.exists({ _id: body.employeeId, role: 'employee' })) {
      return fail(res, 404, 'Employee not found.');
    }
    const employeeId = new Types.ObjectId(body.employeeId);
    if (lead.employeeId?.equals(employeeId)) return fail(res, 409, 'This employee is already assigned.');
    changes = { employeeId };
    history = { ...event, type: 'assigned', employeeId, recipients: [employeeId], message: 'A solar enquiry was assigned to you.' };
  } else if ('stage' in body) {
    if (!stage(body.stage)) return fail(res, 400, 'Choose a valid stage.');
    if (!leadTransitions[lead.stage].includes(body.stage)) {
      return fail(res, 409, 'This enquiry cannot move to the requested stage.');
    }
    changes = { stage: body.stage };
    history = { ...event, type: 'stage', stage: body.stage };
  } else {
    if (!text(body.note, 1200)) return fail(res, 400, 'Enter a follow-up note.');
    history = { ...event, type: 'note', note: body.note.trim() };
  }
  const updated = await Lead.findOneAndUpdate(
    { ...filter, version: body.version },
    { $set: changes, $inc: { version: 1 }, $push: { history } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) return fail(res, 409, 'This enquiry changed. Refresh and try again.');
  return res.json({ success: true, data: present(updated, account, true) });
}));

workflowRouter.use(operationsRouter);
