import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../context/AppContext';
import { ArrowDown, ArrowRight, ClipboardList, LifeBuoy, PanelsTopLeft, Sparkles } from 'lucide-react';
import { OperationsPanel, QuotePanel } from './OperationsPanel';
import type { OperationsSummary } from '../services/operations';
import {
  apiClient, type AccountSession, type Enquiry, type EnquiryAction,
  type EnquiryEmployee, type EnquiryInput, type SavedAssessment
} from '../services/apiClient';

const stages = ['new', 'contacted', 'qualified', 'assessment', 'quotation', 'won', 'lost'];
const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const day = (date: string) => new Date(date).toLocaleDateString('en-IN');
const panel = 'sol-panel space-y-3';
const field = 'sol-field mt-1';
const action = 'sol-button sol-button-primary';
const link = 'sol-text-button';

function NewEnquiry({ assessments, onCreated }: { assessments: SavedAssessment[]; onCreated: (row: Enquiry) => void }) {
  const [retry, setRetry] = useState<{ input: string; id: string }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input: EnquiryInput = {
      kind: data.get('kind') === 'community' ? 'community' : 'rooftop',
      location: String(data.get('location')),
      requirements: String(data.get('requirements')),
      contact: data.get('contact') === 'account_email' ? 'account_email' : 'in_app',
      assessmentId: String(data.get('assessmentId') || '') || undefined
    };
    const encoded = JSON.stringify(input);
    const id = retry?.input === encoded ? retry.id : crypto.randomUUID();
    setRetry({ input: encoded, id });
    setSaving(true);
    setError('');
    const result = await apiClient.createEnquiry({ ...input, requestId: id });
    setSaving(false);
    if (!result.success || !result.data) {
      setError(result.error ?? 'Unable to submit enquiry.');
      return;
    }
    form.reset();
    setRetry(undefined);
    onCreated(result.data);
  }

  return <form className={panel} onSubmit={submit}>
    <h2 className="text-lg font-bold">New solar enquiry</h2>
    <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
      <label>Project type<select name="kind" className={field}><option value="rooftop">Rooftop</option><option value="community">Community</option></select></label>
      <label>Project locality<input name="location" className={field} required maxLength={160} placeholder="Locality and city" /></label>
      <label>Contact preference<select name="contact" className={field}><option value="in_app">In app</option><option value="account_email">Account email</option></select></label>
      <label>Saved assessment<select name="assessmentId" className={field}><option value="">None</option>
        {assessments.map(row => <option key={row._id} value={row._id}>{day(row.createdAt)} · {row.recommendedCapacityKw} kWp</option>)}
      </select></label>
      <label className="sm:col-span-2">Requirements<textarea name="requirements" className={field} required maxLength={1200} rows={3} /></label>
    </fieldset>
    <button className={action} disabled={saving}>{saving ? 'Submitting…' : 'Submit enquiry'}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function EnquiryDetails({ row, role, update, refresh, workflowChanged }: {
  row: Enquiry;
  role: AccountSession['role'];
  update: (row: Enquiry) => void;
  refresh: () => void;
  workflowChanged: () => void;
}) {
  const [employees, setEmployees] = useState<EnquiryEmployee[]>([]);
  const [employeeCursor, setEmployeeCursor] = useState<string>();
  const [employeeLoading, setEmployeeLoading] = useState(false);
  const [employeeLoaded, setEmployeeLoaded] = useState(false);
  const [employeeError, setEmployeeError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadEmployees() {
    setEmployeeLoading(true);
    setEmployeeError('');
    const result = await apiClient.getEnquiryEmployees(employeeCursor);
    setEmployeeLoading(false);
    if (!result.success || !result.data) {
      setEmployeeError(result.error ?? 'Unable to load employees.');
      return;
    }
    const rows = result.data;
    setEmployees(previous => [...previous, ...rows]);
    setEmployeeCursor(result.nextCursor);
    setEmployeeLoaded(true);
  }

  async function save(event: FormEvent<HTMLFormElement>, key: 'stage' | 'employeeId' | 'note') {
    event.preventDefault();
    if (row.version === undefined) return;
    const form = event.currentTarget;
    const value = String(new FormData(form).get(key) || '');
    const change = { [key]: value } as EnquiryAction;
    setSaving(true);
    setError('');
    const result = await apiClient.updateEnquiry(row.id, row.version, change);
    setSaving(false);
    if (!result.success || !result.data) {
      setError(result.error ?? 'Unable to update enquiry.');
      return;
    }
    form.reset();
    update(result.data);
  }

  return <div className="sol-work-details space-y-3">
    <p className="break-words whitespace-pre-wrap">{row.requirements}</p>
    <p>Contact preference: {row.contact === 'in_app' ? 'In app' : 'Account email'}</p>
    <p>{row.assessmentId ? 'Saved assessment linked' : 'No saved assessment linked'}</p>
    {role === 'admin' && <div className="space-y-2">
      {(!employeeLoaded || employeeCursor) &&
        <button type="button" className={link} onClick={loadEmployees} disabled={employeeLoading}>
          {employeeLoading ? 'Loading…' : employeeLoaded ? 'Load more employees' : 'Find employees'}
        </button>}
      {employeeError && <p role="alert">{employeeError}</p>}
      {employeeLoaded && !employees.length && <p>No employee accounts are available.</p>}
      {employees.length > 0 && <form className="flex items-end gap-2" onSubmit={event => save(event, 'employeeId')}>
        <label>Assigned employee<select className={field} name="employeeId" defaultValue={row.employeeId || ''} key={row.employeeId} required>
          <option value="">{row.employeeId && !employees.some(employee => employee.id === row.employeeId) ? 'Current assignee is outside this page' : 'Select employee'}</option>
          {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
        </select></label>
        <button className={action} disabled={saving}>Assign</button>
      </form>}
    </div>}
    {role !== 'customer' && <>
      <p className="text-sm">{row.employeeId ? 'Assigned to an employee' : 'Unassigned'}</p>
      {!!row.allowedStages?.length && <form className="flex items-end gap-2" onSubmit={event => save(event, 'stage')}>
        <label>Next stage<select className={field} name="stage" required>
          {row.allowedStages.map(stage => <option key={stage} value={stage}>{label(stage)}</option>)}
        </select></label>
        <button className={action} disabled={saving}>Update stage</button>
      </form>}
      <form className="space-y-2" onSubmit={event => save(event, 'note')}>
        <label>Internal follow-up note<textarea className={field} name="note" required maxLength={1200} rows={2} /></label>
        <button className={action} disabled={saving}>Save note</button>
      </form>
    </>}
    {error && <p role="alert">{error} <button className={link} onClick={refresh}>Refresh enquiry</button></p>}
    <QuotePanel leadId={row.id} role={role} changed={workflowChanged} />
    {!!row.history?.length && <div>
      <h3 className="font-semibold">Activity</h3>
      <ul className="space-y-1 text-sm">
        {row.history.slice().reverse().map((event, index) => <li className="break-words" key={event.at + index}>
          {day(event.at)} · {event.stage ? label(event.stage) : label(event.type)}{event.note && <> · {event.note}</>}
        </li>)}
      </ul>
    </div>}
  </div>;
}

export function EnquiriesPage({ account }: { account: AccountSession }) {
  const { navigateTo, setIsAiModalOpen } = useApp();
  const [assessments, setAssessments] = useState<SavedAssessment[]>([]);
  const [summary, setSummary] = useState<OperationsSummary>();
  const [summaryError, setSummaryError] = useState('');
  const [quoteSelection, setQuoteSelection] = useState(false);
  const [assessmentError, setAssessmentError] = useState('');
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [status, setStatus] = useState('');
  const [details, setDetails] = useState<Enquiry>();
  const [detailPending, setDetailPending] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [operationRevision, setOperationRevision] = useState(0);
  const customer = account.role === 'customer';

  useEffect(() => {
    let active = true;
    void apiClient.getOperationsSummary().then(result => {
      if (!active) return;
      if (result.success && result.data) {
        setSummary(result.data);
        setSummaryError('');
      } else {
        setSummary(undefined);
        setSummaryError(result.error ?? 'Unable to load the workspace summary.');
      }
    });
    return () => { active = false; };
  }, [operationRevision]);

  useEffect(() => {
    if (!customer) return;
    let active = true;
    void apiClient.getAssessments().then(result => {
      if (!active) return;
      if (result.success && result.data) setAssessments(result.data);
      else setAssessmentError(result.error ?? 'Unable to load assessments.');
    });
    return () => { active = false; };
  }, [customer]);

  useEffect(() => {
    let active = true;
    void apiClient.getEnquiries(status).then(result => {
      if (!active) return;
      setLoading(false);
      if (result.success && result.data) {
        setRows(result.data);
        setCursor(result.nextCursor);
      } else {
        setError(result.error ?? 'Unable to load enquiries.');
      }
    });
    return () => { active = false; };
  }, [status, reload]);

  function refreshList(nextStatus = status) {
    setRows([]);
    setCursor(undefined);
    setError('');
    setLoading(true);
    setStatus(nextStatus);
    setReload(value => value + 1);
  }

  async function loadMore() {
    setError('');
    setLoading(true);
    const result = await apiClient.getEnquiries(status, cursor);
    setLoading(false);
    if (result.success && result.data) {
      const page = result.data;
      setRows(previous => [...previous, ...page]);
      setCursor(result.nextCursor);
    } else setError(result.error ?? 'Unable to load more enquiries.');
  }

  async function open(id: string, fromQuotes = false) {
    setQuoteSelection(fromQuotes);
    setDetailPending(true);
    setDetailError('');
    setDetails(undefined);
    const result = await apiClient.getEnquiry(id);
    setDetailPending(false);
    if (result.success && result.data) setDetails(result.data);
    else setDetailError(result.error ?? 'Unable to load the enquiry.');
  }

  function update(row: Enquiry) {
    setOperationRevision(value => value + 1);
    setDetails(row);
    setRows(previous => previous.flatMap(item => item.id !== row.id ? [item] : !status || status === row.stage ? [row] : []));
  }

  async function workflowChanged(id: string) {
    setOperationRevision(value => value + 1);
    const result = await apiClient.getEnquiry(id);
    if (result.success && result.data) {
      const next = result.data;
      setDetails(previous => previous?.id === id ? next : previous);
      setRows(previous => previous.flatMap(item => item.id !== id ? [item] : !status || status === next.stage ? [next] : []));
    }
  }

  const title = customer ? 'My solar workspace' : account.role === 'admin' ? 'Solar operations' : 'Employee workspace';
  const description = customer ? 'Follow your assessments, enquiries and installations in one place.'
    : account.role === 'admin' ? 'Review the lead pipeline, approve quotations and oversee service work.'
      : 'Follow up on assigned leads, prepare quotations and update your installation milestones.';

  function jump(id: string) {
    const panel = document.getElementById(id);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'start' });
  }

  const stageCount = (...included: string[]) => (summary?.pipeline ?? []).reduce((total, item) =>
    total + (included.length === 0 || included.includes(item.stage) ? item.count : 0), 0);
  const quoteTitle = customer ? 'Quotes to review' : account.role === 'admin' ? 'Quotes awaiting approval' : 'Pending quote drafts';
  const metrics = summary ? [
    customer ? ['Saved assessments', summary.assessments ?? 0, 'workspace-assessments'] as const
      : account.role === 'admin' ? ['Unassigned active leads', summary.unassigned ?? 0, 'workspace-leads'] as const
        : ['Leads to contact or qualify', stageCount('new', 'contacted'), 'workspace-leads'] as const,
    [customer ? 'My enquiries' : account.role === 'admin' ? 'Enquiries in pipeline' : 'Assigned leads', stageCount(), 'workspace-leads'] as const,
    [quoteTitle, summary.pendingQuotes, 'workspace-quotes'] as const,
    ['Active installations', summary.activeInstallations, 'workspace-installations'] as const,
    ['Open service requests', summary.openMaintenance, 'workspace-maintenance'] as const
  ] : [];

  return <div className="sol-wrap sol-workspace space-y-5 pb-8">
    <header className="sol-work-heading">
      <p className="sol-kicker"><span /> {customer ? 'Customer workspace' : account.role === 'admin' ? 'Administrator workspace' : 'Staff workspace'}</p>
      <h1>{title}</h1>
      <p>{description}</p>
      <div className="sol-work-actions">
        <button className="sol-button sol-button-gold" onClick={() => navigateTo('/assessment')}><PanelsTopLeft size={17} aria-hidden="true" /> Solar assessment <ArrowRight size={16} aria-hidden="true" /></button>
        <button className="sol-button sol-button-outline" onClick={() => navigateTo('/support')}><LifeBuoy size={16} aria-hidden="true" /> Support</button>
        <button className="sol-button sol-button-outline" onClick={() => setIsAiModalOpen(true)}><Sparkles size={16} aria-hidden="true" /> Solar assistant</button>
        {account.role === 'admin' && <button className="sol-button sol-button-outline" onClick={() => navigateTo('/admin')}><ClipboardList size={16} aria-hidden="true" /> Audit ledger</button>}
      </div>
    </header>
    <nav className="sol-work-jumps" aria-label="Workspace sections">
      {[
        ['workspace-leads', customer ? 'Enquiries' : 'Lead pipeline'],
        ['workspace-installations', 'Installations'],
        ['workspace-maintenance', 'Service requests'],
        ['workspace-notices', 'Notifications'],
        ...(customer ? [['workspace-assessments', 'Saved assessments']] : [])
      ].map(([id, label]) => <button type="button" key={id} onClick={() => jump(id)} className="sol-button sol-button-outline">
        {label} <ArrowDown size={14} aria-hidden="true" />
      </button>)}
    </nav>
    {summaryError && <p role="alert" className="sol-form-error">{summaryError}{' '}
      <button type="button" className={link} onClick={() => setOperationRevision(value => value + 1)}>Retry summary</button>
    </p>}
    {!summary && !summaryError && <p role="status">Loading workspace summary…</p>}
    {summary && <section className="sol-metric-grid" aria-label="Workspace summary">
      {metrics.map(([title, value, id]) => <button type="button" key={title} className="sol-metric" onClick={() => jump(id)}>
        <strong>{value.toLocaleString('en-IN')}</strong><span>{title}</span>
      </button>)}
    </section>}
    {summary && <section className={panel} id="workspace-quotes" tabIndex={-1} aria-labelledby="workspace-quotes-heading">
      <h2 className="sol-panel-title" id="workspace-quotes-heading">{quoteTitle}</h2>
      {!summary.quoteQueue.length && <p className="sol-empty">No current quotations in this queue.</p>}
      {!!summary.quoteQueue.length && <ul>
        {summary.quoteQueue.map(quote => <li key={quote.id} className="sol-work-row">
          <button className="sol-work-row-trigger" type="button" disabled={detailPending}
            aria-expanded={quoteSelection && details?.id === quote.id} onClick={() => {
              if (quoteSelection && details?.id === quote.id) setDetails(undefined);
              else void open(quote.id, true);
            }}>
            <span className="font-semibold break-words">{quote.location}</span>
            <span className="text-sm">Revision {quote.revision} · through {quote.validThrough} UTC</span>
          </button>
        </li>)}
      </ul>}
      {quoteSelection && detailPending && <p role="status">Loading quotation…</p>}
      {quoteSelection && detailError && <p role="alert">{detailError}</p>}
      {quoteSelection && details && <div className="space-y-2">
        <h3 className="font-bold">Quotation for {details.location}</h3>
        <QuotePanel leadId={details.id} role={account.role} changed={() => void workflowChanged(details.id)} />
      </div>}
      {summary.pendingQuotes > summary.quoteQueue.length && <p className="text-sm text-[var(--sol-muted)]">Showing the eight closest expiry dates. Browse all enquiries below.</p>}
    </section>}
    {customer && <NewEnquiry assessments={assessments} onCreated={() => {
      setNotice('Enquiry submitted.');
      refreshList('');
      setOperationRevision(value => value + 1);
    }} />}
    {notice && <p role="status">{notice}</p>}
    <section className={panel} id="workspace-leads" tabIndex={-1} aria-label="Solar enquiries">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="sol-panel-title">{customer ? 'My enquiries' : account.role === 'admin' ? 'Lead pipeline' : 'Assigned enquiries'}</h2>
        <label>Stage <select className="sol-field ml-1 inline-block w-auto" value={status} disabled={loading} onChange={event => refreshList(event.target.value)}>
          <option value="">All stages</option>{stages.map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
      </div>
      {loading && <p role="status">Loading enquiries…</p>}
      {error && <p role="alert">{error} <button className={link} disabled={loading} onClick={() => refreshList()}>Refresh list</button></p>}
      {account.role === 'admin' && summary && <ul className="flex flex-wrap gap-2" aria-label="Pipeline by stage">
        {stages.map(stage => <li key={stage}><button type="button" className="sol-button sol-button-outline"
          aria-pressed={status === stage} disabled={loading} onClick={() => refreshList(status === stage ? '' : stage)}>
          {label(stage)} · {stageCount(stage)}
        </button></li>)}
      </ul>}
      {!loading && !error && !rows.length && <p className="sol-empty">No enquiries in this view.</p>}
      <ul className="space-y-3">
        {rows.map(row => <li key={row.id} className="sol-work-row space-y-2">
          <button type="button" className="sol-work-row-trigger" aria-expanded={!quoteSelection && details?.id === row.id} disabled={detailPending} onClick={() => !quoteSelection && details?.id === row.id ? setDetails(undefined) : void open(row.id)}>
            <span className="font-semibold break-words">{label(row.kind)} · {row.location}</span>
            <span className="flex flex-wrap items-center gap-2 text-sm"><span className="sol-status">{label(row.stage)}</span> {day(row.createdAt)}</span>
          </button>
          {!quoteSelection && details?.id === row.id && <EnquiryDetails row={details} role={account.role} update={update} refresh={() => void open(row.id)} workflowChanged={() => void workflowChanged(row.id)} />}
        </li>)}
      </ul>
      {!quoteSelection && detailPending && <p role="status">Loading enquiry details…</p>}
      {!quoteSelection && detailError && <p role="alert">{detailError}</p>}
      {cursor && <button className={link} onClick={loadMore} disabled={loading}>Load more enquiries</button>}
    </section>
    <OperationsPanel role={account.role} revision={operationRevision} onChanged={() => setOperationRevision(value => value + 1)} />
    {customer && <section className={panel} id="workspace-assessments" tabIndex={-1}>
      <h2 className="sol-panel-title">Saved assessments</h2>
      {assessmentError && <p role="alert">{assessmentError}</p>}
      {!assessmentError && !assessments.length && <p className="sol-empty">No saved assessments to show.</p>}
      <ul className="space-y-2">
        {assessments.map(row => <li key={row._id}>{day(row.createdAt)} · {row.recommendedCapacityKw} kWp estimated capacity · {row.estAnnualGenerationKwh} kWh estimated annual generation</li>)}
      </ul>
    </section>}
    <button className="sol-text-button" onClick={() => navigateTo('/dashboard-preview')}>View the demonstration dashboard</button>
  </div>;
}
