import { createHash } from 'node:crypto';
import { raw, Router, type RequestHandler, type Response } from 'express';
import { Types } from 'mongoose';
import { actor, limitAccountOperation, requireRole } from '../auth/access.js';
import { Account } from '../auth/models.js';
import { Assessment } from '../models/Assessment.js';
import { Lead } from '../models/Lead.js';
import { documentKinds, maintenanceStages, projectStages } from '../models/operations.js';
import { ServiceRequest, type IServiceRequest } from '../models/ServiceRequest.js';
import { numberInRange, onlyKeys, text } from '../validation.js';

export const operationsRouter = Router();
type Principal = ReturnType<typeof actor>;
type LeadDocument = InstanceType<typeof Lead>;
type Scope = { ownerId?: string; employeeId?: string; 'project.employeeId'?: string };
const pageSize = 20;

function endpoint(handler: RequestHandler): RequestHandler {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function fail(res: Response, status: number, error: string) {
  return res.status(status).json({ success: false, error });
}

function success(res: Response, data: unknown, status = 200) {
  return res.status(status).json({ success: true, data });
}

function oid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
}

function integer(value: unknown, max = Number.MAX_SAFE_INTEGER): value is number {
  return numberInRange(value, max) && Number.isSafeInteger(value);
}

function validDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function scope(account: Principal, project = false): Scope {
  if (account.role === 'customer') return { ownerId: account.id };
  if (account.role === 'employee') return project ? { 'project.employeeId': account.id } : { employeeId: account.id };
  return {};
}

function aggregateScope(access: Scope) {
  return Object.fromEntries(Object.entries(access).map(([key, id]) => [key, new Types.ObjectId(id)]));
}

operationsRouter.get('/summary', endpoint(async (_req, res) => {
  const account = actor(res);
  const customer = account.role === 'customer';
  const day = today();
  const currentQuotes = [
    { $match: { stage: { $in: ['assessment', 'quotation'] } } },
    { $project: { location: 1, quote: { $arrayElemAt: [{ $ifNull: ['$quotes', []] }, -1] } } },
    { $match: { 'quote.state': customer ? 'approved' : 'draft', 'quote.validThrough': { $gte: day },
      ...(customer && { 'quote.wasApproved': true }) } }
  ];
  const [leadResults, installations, maintenance, assessments] = await Promise.all([
    Lead.aggregate<{
      pipeline: { stage: string; count: number }[];
      unassigned?: { count: number }[];
      quoteCount: { count: number }[];
      quoteQueue: { id: string; location: string; revision: number; validThrough: string }[];
    }>([
      { $match: aggregateScope(scope(account)) },
      { $facet: {
        pipeline: [{ $group: { _id: '$stage', count: { $sum: 1 } } }, { $project: { _id: 0, stage: '$_id', count: 1 } }],
        ...(account.role === 'admin' && { unassigned: [{ $match: { employeeId: null, stage: { $nin: ['won', 'lost'] } } }, { $count: 'count' }] }),
        quoteCount: [...currentQuotes, { $count: 'count' }],
        quoteQueue: [
          ...currentQuotes,
          { $sort: { 'quote.validThrough': 1, _id: 1 } }, { $limit: 8 },
          { $project: { _id: 0, id: { $toString: '$_id' }, location: 1, revision: '$quote.revision', validThrough: '$quote.validThrough' } }
        ]
      } }
    ]),
    Lead.countDocuments({ ...scope(account, true), 'project.stage': { $exists: true, $ne: 'completed' } }),
    ServiceRequest.countDocuments({ ...scope(account), projectId: { $exists: true }, status: { $ne: 'closed' } }),
    customer ? Assessment.countDocuments({ ownerId: account.id }) : Promise.resolve(undefined)
  ]);
  const lead = leadResults[0];
  return success(res, {
    pipeline: lead?.pipeline ?? [],
    unassigned: account.role === 'admin' ? lead?.unassigned?.[0]?.count ?? 0 : undefined,
    pendingQuotes: lead?.quoteCount[0]?.count ?? 0,
    quoteQueue: lead?.quoteQueue ?? [],
    activeInstallations: installations,
    openMaintenance: maintenance,
    assessments
  });
}));

function event(account: Principal, type: string, message: string, recipients: unknown[] = []) {
  return { type, message, recipients: [...new Set(recipients.filter(Boolean).map(String))], at: new Date(), actorId: account.id };
}

function paged<T>(res: Response, rows: T[], id: (row: T) => string) {
  const data = rows.slice(0, pageSize);
  return res.json({ success: true, data, nextCursor: rows.length > pageSize ? id(data[pageSize - 1]) : undefined });
}

function quoteView(lead: LeadDocument, account: Principal) {
  const staff = account.role !== 'customer';
  const all = lead.quotes ?? [];
  const latest = all.at(-1);
  return {
    version: staff ? lead.version : undefined,
    revisions: all.filter(quote => staff || quote.wasApproved).map(quote => ({
      revision: quote.revision,
      state: quote.revision !== latest?.revision ? 'superseded'
        : quote.state === 'approved' && lead.stage === 'lost' ? 'withdrawn'
        : quote.state === 'approved' && quote.validThrough < today() ? 'expired' : quote.state,
      outcome: staff ? quote.state : undefined,
      createdAt: quote.createdAt,
      equipmentPaise: quote.equipmentPaise, installationPaise: quote.installationPaise,
      discountPaise: quote.discountPaise, taxBps: quote.taxBps, taxPaise: quote.taxPaise,
      subsidyPaise: quote.subsidyPaise, totalPaise: quote.totalPaise, currency: quote.currency,
      validThrough: quote.validThrough, assumptions: quote.assumptions, terms: quote.terms,
      assessment: quote.assessment
    })),
    history: staff ? lead.quoteEvents?.map(entry => ({ type: entry.type, message: entry.message, at: entry.at, actorId: entry.actorId })) : undefined,
    eligible: staff && Boolean(lead.assessmentId) && ['assessment', 'quotation'].includes(lead.stage),
    hasProject: Boolean(lead.project)
  };
}

const leadQuote = '/leads/:id/quotes';
operationsRouter.get(leadQuote, endpoint(async (req, res) => {
  if (!oid(req.params.id)) return fail(res, 404, 'Enquiry not found.');
  const account = actor(res);
  const lead = await Lead.findOne({ _id: req.params.id, ...scope(account) });
  return lead ? success(res, quoteView(lead, account)) : fail(res, 404, 'Enquiry not found.');
}));

operationsRouter.post(leadQuote, requireRole('employee', 'admin'), limitAccountOperation('quote-draft', 12), endpoint(async (req, res) => {
  if (!oid(req.params.id)) return fail(res, 404, 'Enquiry not found.');
  const body = req.body;
  if (!onlyKeys(body, ['version', 'equipmentPaise', 'installationPaise', 'discountPaise', 'taxBps', 'subsidyPaise', 'assumptions', 'terms', 'validThrough'])
    || !integer(body.version) || !integer(body.equipmentPaise, 1e11) || !integer(body.installationPaise, 1e11)
    || !integer(body.discountPaise, 2e11) || !integer(body.subsidyPaise, 4e11) || !integer(body.taxBps, 10000)
    || !text(body.assumptions, 1500) || !text(body.terms, 2000) || !validDay(body.validThrough) || body.validThrough < today()) {
    return fail(res, 400, 'Enter valid pricing, assumptions, terms and validity date.');
  }
  const { equipmentPaise, installationPaise, discountPaise, taxBps, subsidyPaise, validThrough } = body;
  const taxable = equipmentPaise + installationPaise - discountPaise;
  const taxPaise = Math.round(taxable * taxBps / 10000);
  const totalPaise = taxable + taxPaise - subsidyPaise;
  if (equipmentPaise + installationPaise <= 0 || taxable < 0 || totalPaise < 0) {
    return fail(res, 400, 'Discount or subsidy exceeds the applicable price.');
  }

  const account = actor(res);
  const filter = { _id: req.params.id, ...scope(account) };
  const lead = await Lead.findOne(filter);
  if (!lead) return fail(res, 404, 'Enquiry not found.');
  if (lead.version !== body.version || !['assessment', 'quotation'].includes(lead.stage)) {
    return fail(res, 409, 'Refresh the enquiry or move it to the assessment stage.');
  }
  const previous = lead.quotes?.at(-1);
  if (previous?.state === 'accepted') return fail(res, 409, 'An accepted quotation cannot be replaced.');
  const saved = lead.assessmentId && await Assessment.findOne({ _id: lead.assessmentId, ownerId: lead.ownerId, isSynthetic: false });
  if (!saved || saved.recommendedCapacityKw <= 0) {
    return fail(res, 409, 'Link a saved customer assessment with a positive system capacity first.');
  }

  const revision = (previous?.revision ?? 0) + 1;
  const quote = {
    revision, authorId: account.id, createdAt: new Date(), state: 'draft', currency: 'INR',
    equipmentPaise, installationPaise, discountPaise, taxBps, taxPaise, subsidyPaise, totalPaise,
    assumptions: body.assumptions.trim(), terms: body.terms.trim(), validThrough,
    assessment: {
      id: saved._id, createdAt: saved.createdAt, capacityKw: saved.recommendedCapacityKw,
      annualGenerationKwh: saved.estAnnualGenerationKwh, monthlySavingsInr: saved.monthlySavingsInr,
      paybackYears: saved.monthlySavingsInr > 0 ? Math.round(totalPaise / 100 / (12 * saved.monthlySavingsInr) * 100) / 100 : undefined
    }
  };
  const update = await Lead.findOneAndUpdate(
    { ...filter, version: body.version },
    { $push: { quotes: quote, quoteEvents: event(account, 'quote_drafted', 'Quotation revision ' + revision + ' drafted.') }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  return update ? success(res, quoteView(update, account), 201) : fail(res, 409, 'This enquiry changed. Refresh it first.');
}));

operationsRouter.patch(leadQuote + '/:revision', limitAccountOperation('quote-response', 20), endpoint(async (req, res) => {
  const revision = Number(req.params.revision);
  if (!oid(req.params.id) || !integer(revision) || String(revision) !== req.params.revision) {
    return fail(res, 404, 'Quotation not found.');
  }
  const body = req.body;
  if (!onlyKeys(body, ['decision']) || typeof body.decision !== 'string' || !['approve', 'reject', 'accept', 'decline'].includes(body.decision)) {
    return fail(res, 400, 'Choose a valid quotation decision.');
  }
  const adminDecision = body.decision === 'approve' || body.decision === 'reject';
  const account = actor(res);
  if (account.role !== (adminDecision ? 'admin' : 'customer')) return fail(res, 403, 'You cannot take this decision.');
  const filter = { _id: req.params.id, ...scope(account) };
  const lead = await Lead.findOne(filter);
  if (!lead) return fail(res, 404, 'Quotation not found.');
  const quote = lead.quotes?.find(item => item.revision === revision);
  if (!quote || (!adminDecision && !quote.wasApproved)) return fail(res, 404, 'Quotation not found.');
  if (quote !== lead.quotes?.at(-1) || quote.state !== (adminDecision ? 'draft' : 'approved')
    || !['assessment', 'quotation'].includes(lead.stage)) {
    return fail(res, 409, 'The quotation revision is no longer actionable.');
  }
  if (body.decision !== 'reject' && quote.validThrough < today()) {
    return fail(res, 409, 'The quotation has expired.');
  }
  if (adminDecision && quote.authorId.equals(account.id)) {
    return fail(res, 403, 'Another administrator must review this draft.');
  }
  const nextState = body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected'
    : body.decision === 'accept' ? 'accepted' : 'declined';
  const nextLeadStage = nextState === 'approved' ? 'quotation' : nextState === 'accepted' ? 'won' : undefined;
  const message = 'Quotation revision ' + revision + ' ' + nextState + '.';
  const activity = event(account, 'quote_' + nextState, message,
    adminDecision ? [quote.authorId, lead.employeeId, nextState === 'approved' && lead.ownerId] : [lead.employeeId, lead.ownerId]);
  const changes = {
    'quotes.$.state': nextState,
    ...(nextState === 'approved' && { 'quotes.$.wasApproved': true }),
    ...(nextLeadStage && { stage: nextLeadStage })
  };
  const update = await Lead.findOneAndUpdate(
    { ...filter, version: lead.version, 'quotes.revision': revision },
    {
      $set: changes,
      $inc: { version: 1 },
      $push: {
        quoteEvents: activity,
        ...(nextLeadStage && nextLeadStage !== lead.stage && {
          history: { type: 'stage', stage: nextLeadStage, at: activity.at, actorId: account.id }
        })
      }
    },
    { returnDocument: 'after', runValidators: true }
  );
  return update ? success(res, quoteView(update, account)) : fail(res, 409, 'This quotation changed. Refresh it first.');
}));

function projectView(lead: LeadDocument, account: Principal) {
  const project = lead.project!;
  return {
    id: String(lead._id), location: lead.location, stage: project.stage, revision: project.revision,
    milestones: project.milestones.map(item => ({ stage: item.stage, due: item.due, reachedAt: item.reachedAt, update: item.update })),
    history: project.events.map(item => ({ message: item.message, at: item.at, ...(account.role !== 'customer' && { actorId: item.actorId }) })),
    documents: lead.documents?.filter(item => !item.archivedAt).map(item => ({
      id: String(item._id), kind: item.kind, name: item.name, mime: item.mime, size: item.size,
      createdAt: item.createdAt, hasFile: item.hasFile === true, canArchive: account.role === 'admin' || item.authorId.equals(account.id)
    })) ?? [],
    ...(account.role !== 'customer' && { employeeId: String(project.employeeId), version: lead.version })
  };
}

operationsRouter.get('/projects', endpoint(async (req, res) => {
  const account = actor(res);
  const before = req.query.before;
  if (before !== undefined && !oid(before)) return fail(res, 400, 'Invalid project cursor.');
  const rows = await Lead.find({
    ...scope(account, true), project: { $exists: true }, ...(oid(before) && { _id: { $lt: before } })
  }).select('location project documents version').sort({ _id: -1 }).limit(pageSize + 1);
  return paged(res, rows.map(row => projectView(row, account)), row => row.id);
}));

operationsRouter.post('/leads/:id/project', requireRole('employee', 'admin'), limitAccountOperation('project-create', 10), endpoint(async (req, res) => {
  if (!oid(req.params.id)) return fail(res, 404, 'Enquiry not found.');
  const body = req.body;
  if (!onlyKeys(body, ['revision']) || !integer(body.revision) || body.revision === 0) {
    return fail(res, 400, 'Choose an accepted revision.');
  }
  const account = actor(res);
  const filter = { _id: req.params.id, ...scope(account) };
  const lead = await Lead.findOne(filter);
  if (!lead) return fail(res, 404, 'Enquiry not found.');
  if (lead.project) {
    if (lead.project.revision !== body.revision || (account.role === 'employee' && !lead.project.employeeId.equals(account.id))) {
      return fail(res, 409, 'An installation already exists for this enquiry.');
    }
    return success(res, projectView(lead, account));
  }
  const quote = lead.quotes?.at(-1);
  if (quote?.state !== 'accepted' || !quote.wasApproved || quote.revision !== body.revision || lead.stage !== 'won') {
    return fail(res, 409, 'An approved and accepted quotation is required.');
  }
  if (!lead.employeeId || !await Account.exists({ _id: lead.employeeId, role: 'employee' })) {
    return fail(res, 409, 'Assign an active employee to this enquiry first.');
  }
  const started = event(account, 'project_created', 'Installation planning has started.', [lead.ownerId, lead.employeeId]);
  const updated = await Lead.findOneAndUpdate(
    { ...filter, version: lead.version, project: { $exists: false } },
    { $set: { project: {
      stage: 'planning', employeeId: lead.employeeId, revision: body.revision, createdAt: started.at, events: [started],
      milestones: projectStages.map(stage => ({ stage, ...(stage === 'planning' && { reachedAt: started.at }) }))
    } }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  if (updated) return success(res, projectView(updated, account), 201);
  const existing = await Lead.findOne({ ...filter, ...scope(account, true), 'project.revision': body.revision });
  return existing ? success(res, projectView(existing, account)) : fail(res, 409, 'This enquiry changed. Refresh it first.');
}));

function projectFilter(id: string, account: Principal) {
  return { _id: id, project: { $exists: true as const }, ...scope(account, true) };
}

operationsRouter.patch('/projects/:id', requireRole('employee', 'admin'), limitAccountOperation('project-update', 30), endpoint(async (req, res) => {
  if (!oid(req.params.id)) return fail(res, 404, 'Installation not found.');
  const body = req.body;
  if (!onlyKeys(body, ['version', 'action', 'stage', 'due', 'update', 'employeeId']) || !integer(body.version)) {
    return fail(res, 400, 'Enter a valid installation update.');
  }
  const account = actor(res);
  const filter = projectFilter(req.params.id, account);
  const lead = await Lead.findOne(filter);
  if (!lead?.project) return fail(res, 404, 'Installation not found.');
  if (lead.version !== body.version) return fail(res, 409, 'This installation changed. Refresh it first.');
  const project = lead.project;
  const changes: Record<string, string | Date> = {};
  let message: string;
  let recipients: unknown[] = [lead.ownerId, project.employeeId];

  if (body.action === 'assign') {
    if (account.role !== 'admin') return fail(res, 403, 'Only administrators can change coordinators.');
    if (!onlyKeys(body, ['version', 'action', 'employeeId']) || !oid(body.employeeId)) return fail(res, 400, 'Choose an employee.');
    if (project.employeeId.equals(body.employeeId)) return fail(res, 409, 'This coordinator is already assigned.');
    if (!await Account.exists({ _id: body.employeeId, role: 'employee' })) return fail(res, 404, 'Employee not found.');
    changes['project.employeeId'] = body.employeeId;
    message = 'The installation coordinator was assigned.';
    recipients = [body.employeeId];
  } else {
    const index = project.milestones.findIndex(item => item.stage === body.stage);
    const milestone = project.milestones[index];
    if (!milestone) return fail(res, 400, 'Choose an installation milestone.');

    if (body.action === 'schedule' && onlyKeys(body, ['version', 'action', 'stage', 'due']) && validDay(body.due)) {
      changes['project.milestones.' + index + '.due'] = body.due;
      message = 'Deadline updated for ' + milestone.stage + '.';
    } else if (body.action === 'advance' && onlyKeys(body, ['version', 'action', 'stage', 'update']) && text(body.update, 1000)) {
      if (projectStages[projectStages.indexOf(project.stage) + 1] !== milestone.stage) {
        return fail(res, 409, 'Complete the next installation stage in order.');
      }
      changes['project.stage'] = milestone.stage;
      changes['project.milestones.' + index + '.reachedAt'] = new Date();
      changes['project.milestones.' + index + '.update'] = body.update.trim();
      message = 'Installation moved to ' + milestone.stage + '.';
    } else return fail(res, 400, 'Enter a valid milestone date or progress update.');
  }
  const updated = await Lead.findOneAndUpdate(
    { ...filter, version: body.version },
    { $set: changes, $push: { 'project.events': event(account, 'project_' + body.action, message, recipients) }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  return updated ? success(res, projectView(updated, account)) : fail(res, 409, 'This installation changed. Refresh it first.');
}));

const documentPath = '/projects/:id/documents';
const documentExtensions: Record<string, RegExp> = {
  'application/pdf': /\.pdf$/i, 'image/png': /\.png$/i, 'image/jpeg': /\.jpe?g$/i
};

operationsRouter.post(documentPath, limitAccountOperation('project-document', 12), endpoint(async (req, res) => {
  if (!oid(req.params.id)) return fail(res, 404, 'Installation not found.');
  const body = req.body;
  if (!onlyKeys(body, ['kind', 'name', 'mime', 'size']) || !documentKinds.some(kind => body.kind === kind)
    || !text(body.name, 160) || /[\\/\p{C}]/u.test(body.name) || typeof body.mime !== 'string'
    || !Object.hasOwn(documentExtensions, body.mime) || !documentExtensions[body.mime].test(body.name.trim())
    || !integer(body.size, 6_000_000) || body.size === 0) {
    return fail(res, 400, 'Enter valid document metadata for a PDF, PNG or JPEG up to 6 MB.');
  }
  const account = actor(res);
  if (account.role === 'customer' && body.kind !== 'project') {
    return fail(res, 403, 'Customers can register metadata for project documents only.');
  }
  const item = { kind: body.kind, name: body.name.trim(), mime: body.mime, size: body.size, createdAt: new Date(), authorId: account.id };
  const updated = await Lead.findOneAndUpdate(
    projectFilter(req.params.id, account), { $push: { documents: item }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  return updated ? success(res, projectView(updated, account), 201) : fail(res, 404, 'Installation not found.');
}));

const fileMimes = Object.keys(documentExtensions);
const maxDocumentBytes = 2 * 1024 * 1024;

operationsRouter.post(documentPath + '/files', limitAccountOperation('project-document', 12),
  raw({ type: fileMimes, limit: maxDocumentBytes, inflate: false }),
  endpoint(async (req, res) => {
    if (!oid(req.params.id)) return fail(res, 404, 'Installation not found.');
    const mime = req.get('Content-Type')?.split(';', 1)[0] ?? '';
    const content = req.body;
    if (!fileMimes.includes(mime) || !Buffer.isBuffer(content)) return fail(res, 415, 'Choose a PDF, PNG or JPEG.');
    const signatures: Record<string, string> = { 'application/pdf': '255044462d', 'image/png': '89504e470d0a1a0a', 'image/jpeg': 'ffd8ff' };
    if (!content.subarray(0, 8).toString('hex').startsWith(signatures[mime])) return fail(res, 400, 'The file does not match its declared type.');

    let metadata: unknown;
    try {
      metadata = JSON.parse(decodeURIComponent(req.get('X-Solaris-Document') ?? ''));
    } catch {
      return fail(res, 400, 'Enter a filename and document category.');
    }
    if (!onlyKeys(metadata, ['name', 'kind']) || !documentKinds.some(kind => metadata.kind === kind)
      || !text(metadata.name, 160) || /[\\/\p{C}]/u.test(metadata.name) || !documentExtensions[mime].test(metadata.name.trim())) {
      return fail(res, 400, 'Enter a valid filename and document category.');
    }
    const account = actor(res);
    if (account.role === 'customer' && metadata.kind !== 'project') return fail(res, 403, 'Choose the project document category.');
    const access = projectFilter(req.params.id, account);
    const item = { name: metadata.name.trim(), kind: metadata.kind, mime, size: content.length, content, hasFile: true, authorId: account.id, createdAt: new Date() };
    // Size is bounded atomically even when uploads race on the same installation.
    const updated = await Lead.findOneAndUpdate({
      ...access,
      $expr: { $lt: [{ $size: { $filter: {
        input: { $ifNull: ['$documents', []] }, as: 'item', cond: { $eq: ['$$item.hasFile', true] }
      } } }, 4] }
    }, { $push: { documents: item }, $inc: { version: 1 } }, { returnDocument: 'after', runValidators: true });
    if (updated) return success(res, projectView(updated, account), 201);
    if (!await Lead.exists(access)) return fail(res, 404, 'Installation not found.');
    return fail(res, 409, 'This installation already has four files. Archive a file before uploading another.');
  }));

operationsRouter.get(documentPath + '/:documentId/file', limitAccountOperation('project-download', 30), endpoint(async (req, res) => {
  if (!oid(req.params.id) || !oid(req.params.documentId)) return fail(res, 404, 'Document file not found.');
  const account = actor(res);
  const [result] = await Lead.aggregate<{ item: { name: string; content: Uint8Array | { buffer: Uint8Array } } }>([
    { $match: { _id: new Types.ObjectId(req.params.id), project: { $exists: true }, ...aggregateScope(scope(account, true)) } },
    { $unwind: '$documents' },
    { $match: { 'documents._id': new Types.ObjectId(req.params.documentId), 'documents.archivedAt': { $exists: false }, 'documents.hasFile': true } },
    { $project: { _id: 0, item: { name: '$documents.name', content: '$documents.content' } } }
  ]);
  if (!result?.item.content) return fail(res, 404, 'Document file not found.');
  const value = result.item.content;
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value instanceof Uint8Array ? value : value.buffer);
  return res.attachment(result.item.name).type('application/octet-stream').send(bytes);
}));

operationsRouter.patch(documentPath + '/:documentId', limitAccountOperation('project-document', 12), endpoint(async (req, res) => {
  if (!oid(req.params.id) || !oid(req.params.documentId)) return fail(res, 404, 'Document metadata not found.');
  if (!onlyKeys(req.body, ['action']) || req.body.action !== 'archive') return fail(res, 400, 'Choose the archive action.');
  const account = actor(res);
  const updated = await Lead.findOneAndUpdate(
    { ...projectFilter(req.params.id, account), documents: { $elemMatch: {
      _id: req.params.documentId, archivedAt: { $exists: false }, ...(account.role !== 'admin' && { authorId: account.id })
    } } },
    { $set: { 'documents.$.archivedAt': new Date(), 'documents.$.hasFile': false }, $unset: { 'documents.$.content': '' }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  return updated ? success(res, projectView(updated, account)) : fail(res, 404, 'Document metadata not found.');
}));

const maintenanceCategories = ['inverter', 'panel_cleaning', 'wiring_grid', 'structural_check', 'general'] as const;
const maintenancePriorities = ['low', 'routine', 'medium', 'high', 'urgent', 'critical'] as const;

function ticketView(ticket: IServiceRequest, account: Principal) {
  const staff = account.role !== 'customer';
  return {
    id: String(ticket._id), ticketId: ticket.ticketId, projectId: String(ticket.projectId),
    description: ticket.description, category: ticket.category, urgency: ticket.urgency, preferredDate: ticket.preferredDate,
    status: ticket.status, resolutionNotes: ticket.resolutionNotes, createdAt: ticket.createdAt,
    updates: ticket.events?.map(entry => ({ message: entry.message, at: entry.at, ...(staff && { actorId: entry.actorId }) })) ?? [],
    ...(staff && { employeeId: ticket.employeeId?.toString(), version: ticket.version })
  };
}

operationsRouter.get('/maintenance', endpoint(async (req, res) => {
  const account = actor(res);
  const before = req.query.before;
  if (before !== undefined && !oid(before)) return fail(res, 400, 'Invalid service cursor.');
  const rows = await ServiceRequest.find({
    ...scope(account), projectId: { $exists: true }, ...(oid(before) && { _id: { $lt: before } })
  }).sort({ _id: -1 }).limit(pageSize + 1);
  return paged(res, rows.map(row => ticketView(row, account)), row => row.id);
}));

operationsRouter.post('/projects/:id/maintenance', requireRole('customer'), limitAccountOperation('maintenance-create', 8), endpoint(async (req, res) => {
  if (!oid(req.params.id)) return fail(res, 404, 'Installation not found.');
  const body = req.body;
  const category = maintenanceCategories.find(item => item === body?.category);
  const urgency = maintenancePriorities.find(item => item === body?.urgency);
  if (!onlyKeys(body, ['requestId', 'description', 'category', 'urgency', 'preferredDate'])
    || typeof body.requestId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.requestId)
    || !text(body.description, 2000) || !category || !urgency
    || (body.preferredDate !== undefined && (!validDay(body.preferredDate) || body.preferredDate < today()))) {
    return fail(res, 400, 'Enter a service category, priority and description.');
  }
  const account = actor(res);
  const lead = await Lead.findOne(projectFilter(req.params.id, account)).select('_id');
  if (!lead) return fail(res, 404, 'Installation not found.');
  const digest = createHash('sha256').update([account.id, req.params.id, body.requestId].join(':')).digest('hex');
  const ticketId = 'MS-' + digest.slice(0, 32);
  const description = body.description.trim();
  await ServiceRequest.init();
  try {
    const ticket = await ServiceRequest.create({
      ticketId, customerName: account.name, ownerId: account.id, projectId: lead._id,
      category, urgency, initialUrgency: urgency, preferredDate: body.preferredDate,
      description, version: 0, status: 'open',
      events: [event(account, 'maintenance_open', 'An installation service request was opened.', [account.id])]
    });
    return success(res, ticketView(ticket, account), 201);
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
    const ticket = await ServiceRequest.findOne({ ticketId, ownerId: account.id, projectId: lead._id });
    if (!ticket || ticket.description !== description || ticket.category !== category || ticket.initialUrgency !== urgency
      || ticket.preferredDate !== body.preferredDate) {
      return fail(res, 409, 'This service submission key has already been used.');
    }
    return success(res, ticketView(ticket, account));
  }
}));

operationsRouter.patch('/maintenance/:id', requireRole('employee', 'admin'), limitAccountOperation('maintenance-update', 30), endpoint(async (req, res) => {
  if (!oid(req.params.id)) return fail(res, 404, 'Service request not found.');
  const body = req.body;
  if (!onlyKeys(body, ['version', 'action', 'status', 'employeeId', 'urgency', 'resolutionNotes']) || !integer(body.version)) {
    return fail(res, 400, 'Enter a valid service update.');
  }
  const account = actor(res);
  const filter = { _id: req.params.id, ...scope(account), projectId: { $exists: true } };
  const ticket = await ServiceRequest.findOne(filter);
  if (!ticket) return fail(res, 404, 'Service request not found.');
  if (ticket.version !== body.version) return fail(res, 409, 'This service request changed. Refresh it first.');
  let changes: Record<string, unknown>;
  let message: string;
  let employeeId = ticket.employeeId?.toString();

  if (body.action === 'assign') {
    if (account.role !== 'admin') return fail(res, 403, 'Only administrators can assign service requests.');
    if (!onlyKeys(body, ['version', 'action', 'employeeId']) || !oid(body.employeeId)) return fail(res, 400, 'Choose an employee.');
    if (ticket.status === 'resolved' || ticket.status === 'closed' || employeeId === body.employeeId) {
      return fail(res, 409, 'This request cannot be assigned to that employee.');
    }
    if (!await Account.exists({ _id: body.employeeId, role: 'employee' })) return fail(res, 404, 'Employee not found.');
    employeeId = body.employeeId;
    changes = { employeeId, status: ticket.status === 'open' ? 'technician_assigned' : ticket.status };
    message = 'A technician was assigned to the service request.';
  } else if (body.action === 'priority' && onlyKeys(body, ['version', 'action', 'urgency'])
    && maintenancePriorities.some(priority => body.urgency === priority)) {
    if (ticket.status === 'closed' || ticket.urgency === body.urgency) return fail(res, 409, 'The priority cannot be changed.');
    changes = { urgency: body.urgency };
    message = 'Service priority changed to ' + body.urgency + '.';
  } else if (body.action === 'advance' && onlyKeys(body, ['version', 'action', 'status', 'resolutionNotes'])) {
    const index = maintenanceStages.findIndex(item => item === ticket.status);
    if (index < 1 || !maintenanceStages[index + 1] || maintenanceStages[index + 1] !== body.status) {
      return fail(res, 409, 'Advance to the next service stage after assignment.');
    }
    if (body.status === 'resolved' ? !text(body.resolutionNotes, 2000) : body.resolutionNotes !== undefined) {
      return fail(res, 400, 'Enter a customer-visible note when resolving the request.');
    }
    changes = { status: body.status, ...(text(body.resolutionNotes, 2000) && { resolutionNotes: body.resolutionNotes.trim() }) };
    message = 'Service request moved to ' + String(body.status).replaceAll('_', ' ') + '.';
  } else return fail(res, 400, 'Choose a valid service action.');

  const updated = await ServiceRequest.findOneAndUpdate(
    { ...filter, version: body.version },
    { $set: changes, $push: { events: event(account, 'maintenance_' + body.action, message, [ticket.ownerId, employeeId]) }, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  return updated ? success(res, ticketView(updated, account)) : fail(res, 409, 'This service request changed. Refresh it first.');
}));

type Notice = { id: string; message: string; at: Date; source: string };

function notices(field: string, source: string, recipient: Types.ObjectId, access: Scope) {
  const scoped = aggregateScope(access);
  const recipientField = field + '.recipients';
  return [
    { $match: { ...scoped, [recipientField]: recipient } },
    { $unwind: '$' + field },
    { $match: { [recipientField]: recipient } },
    { $project: { _id: 0, id: { $toString: '$' + field + '._id' }, message: '$' + field + '.message', at: '$' + field + '.at', source: { $literal: source } } },
    { $sort: { at: -1 as const, id: -1 as const } },
    { $limit: 30 }
  ];
}

operationsRouter.get('/notifications', endpoint(async (_req, res) => {
  const account = actor(res);
  const recipient = new Types.ObjectId(account.id);
  const results = await Promise.all([
    Lead.aggregate<Notice>(notices('history', 'enquiry', recipient, scope(account))),
    Lead.aggregate<Notice>(notices('quoteEvents', 'quotation', recipient, scope(account))),
    Lead.aggregate<Notice>(notices('project.events', 'installation', recipient, scope(account, true))),
    ServiceRequest.aggregate<Notice>(notices('events', 'maintenance', recipient, scope(account)))
  ]);
  const data = results.flat().sort((left, right) => +right.at - +left.at || right.id.localeCompare(left.id)).slice(0, 30);
  return success(res, data);
}));
