import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { apiClient, type AccountSession, type ApiResponse, type EnquiryEmployee } from '../services/apiClient';
import type { Activity, Installation, Maintenance, Notice, QuoteBook } from '../services/operations';

type Role = AccountSession['role'];
const panel = 'sol-panel space-y-3';
const input = 'sol-field';
const button = 'sol-button sol-button-primary';
const link = 'sol-text-button disabled:opacity-50';
const rowStyle = 'sol-work-details space-y-2';
const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
const asRupees = (paise: number) => (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const dateTime = (date: string) => new Date(date).toLocaleString('en-IN');
const formText = (form: FormData, key: string) => String(form.get(key) || '');

function ActivityList({ items }: { items: Activity[] }) {
  if (!items.length) return null;
  return <ul className="sol-timeline text-sm">
    {items.slice().reverse().map((item, index) => <li key={item.at + index}><time dateTime={item.at}>{dateTime(item.at)}</time><p>{item.message}</p></li>)}
  </ul>;
}

function useAction<T>(changed: (data: T) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(perform: () => Promise<ApiResponse<T>>, reset?: HTMLFormElement) {
    setBusy(true);
    setError('');
    const result = await perform();
    setBusy(false);
    if (!result.success || !result.data) {
      setError(result.error ?? 'This update could not be saved.');
      return;
    }
    reset?.reset();
    changed(result.data);
  }
  return { busy, error, run };
}

function Amount({ field, caption, required = false }: { field: string; caption: string; required?: boolean }) {
  return <label>{caption}<input className={input} name={field} type="number" min="0" step="0.01" required={required} defaultValue={required ? undefined : 0} /></label>;
}

export function QuotePanel({ leadId, role, changed }: { leadId: string; role: Role; changed: () => void }) {
  const [book, setBook] = useState<QuoteBook>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const quoteAction = useAction<QuoteBook>(result => { setBook(result); changed(); });
  const projectAction = useAction<Installation>(() => {
    setBook(previous => previous && { ...previous, hasProject: true });
    changed();
  });
  useEffect(() => {
    let current = true;
    void apiClient.getQuoteBook(leadId).then(result => {
      if (!current) return;
      if (result.success && result.data) setBook(result.data);
      else setError(result.error ?? 'Unable to load quotations.');
    });
    return () => { current = false; };
  }, [leadId, reload]);

  function draft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (book?.version === undefined) return;
    const form = new FormData(event.currentTarget);
    const amount = (key: string) => Math.round(Number(form.get(key)) * 100);
    void quoteAction.run(() => apiClient.draftQuote(leadId, {
      version: book.version!, equipmentPaise: amount('equipment'), installationPaise: amount('installation'),
      discountPaise: amount('discount'), taxBps: amount('tax'), subsidyPaise: amount('subsidy'),
      validThrough: formText(form, 'validThrough'), assumptions: formText(form, 'assumptions'), terms: formText(form, 'terms')
    }), event.currentTarget);
  }

  const failure = error || quoteAction.error || projectAction.error;
  const busy = quoteAction.busy || projectAction.busy;
  return <section className={rowStyle} aria-label="Quotations">
    <h3 className="font-bold">Quotations</h3>
    {!book && !error && <p role="status">Loading quotations…</p>}
    {book && book.revisions.length > 1 && <div className="sol-table-scroll" role="region" aria-label="Quotation revision comparison" tabIndex={0}>
      <table className="w-full text-left text-sm">
        <caption className="p-2 text-left font-bold">Compare quotation revisions</caption>
        <thead><tr>{['Revision', 'Status', 'Total (₹)', 'Capacity (kWp)', 'Valid through (UTC)'].map(column =>
          <th key={column} scope="col" className="p-2">{column}</th>)}</tr></thead>
        <tbody>{book.revisions.slice().reverse().map(quote => <tr key={quote.revision} className="border-t border-[var(--sol-line)]">
          <th scope="row" className="p-2">{quote.revision}</th><td className="p-2">{label(quote.state)}</td>
          <td className="p-2 whitespace-nowrap">{asRupees(quote.totalPaise)}</td><td className="p-2">{quote.assessment.capacityKw}</td>
          <td className="p-2 whitespace-nowrap"><time dateTime={quote.validThrough}>{quote.validThrough}</time></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {book && !book.revisions.length && <p>{role === 'customer' ? 'No approved quotation yet.' : 'No quotation revisions yet.'}</p>}
    {book && book.revisions.slice().reverse().map(quote => <details className={rowStyle} key={quote.revision} open={quote.state !== 'superseded' || undefined}>
      <summary className="cursor-pointer font-semibold">Revision {quote.revision} · {label(quote.state)} · {asRupees(quote.totalPaise)}</summary>
      <p>Valid through {quote.validThrough} (UTC). {quote.outcome && quote.state === 'superseded' && 'Prior outcome: ' + label(quote.outcome) + '.'}</p>
      <p>Equipment {asRupees(quote.equipmentPaise)} · Installation {asRupees(quote.installationPaise)} · Discount {asRupees(quote.discountPaise)} · Tax {quote.taxBps / 100}% ({asRupees(quote.taxPaise)}) · Subsidy {asRupees(quote.subsidyPaise)}</p>
      <p>Saved assessment from {dateTime(quote.assessment.createdAt)} · {quote.assessment.capacityKw} kWp · {quote.assessment.annualGenerationKwh} kWh/year estimated · {asRupees(Math.round(quote.assessment.monthlySavingsInr * 100))}/month estimated savings</p>
      {quote.assessment.paybackYears !== undefined && <p>Estimated simple payback: {quote.assessment.paybackYears} years. Uses the quoted total and constant estimated savings.</p>}
      <p className="break-words whitespace-pre-wrap">Assumptions: {quote.assumptions}</p>
      <p className="break-words whitespace-pre-wrap">Terms: {quote.terms}</p>
      {role === 'admin' && quote.state === 'draft' && <div className="flex gap-2">
        <button className={button} disabled={busy} onClick={() => void quoteAction.run(() => apiClient.decideQuote(leadId, quote.revision, 'approve'))}>Approve revision</button>
        <button className={link} disabled={busy} onClick={() => void quoteAction.run(() => apiClient.decideQuote(leadId, quote.revision, 'reject'))}>Reject revision</button>
      </div>}
      {role === 'customer' && quote.state === 'approved' && <div className="flex gap-2">
        <button className={button} disabled={busy} onClick={() => void quoteAction.run(() => apiClient.decideQuote(leadId, quote.revision, 'accept'))}>Accept quotation</button>
        <button className={link} disabled={busy} onClick={() => void quoteAction.run(() => apiClient.decideQuote(leadId, quote.revision, 'decline'))}>Decline quotation</button>
      </div>}
      {role !== 'customer' && quote.state === 'accepted' && !book.hasProject && <button className={button} disabled={busy}
        onClick={() => void projectAction.run(() => apiClient.startInstallation(leadId, quote.revision))}>Create installation</button>}
    </details>)}
    {book?.eligible && <details className={rowStyle}>
      <summary className="cursor-pointer font-semibold">Prepare a quotation revision</summary>
      <p>Use approved pricing and explicitly document tariff, financing, tax and subsidy assumptions. A new draft supersedes the previous actionable revision.</p>
      <form className="space-y-2" onSubmit={draft}>
        <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
          <Amount field="equipment" caption="Equipment (₹)" required /><Amount field="installation" caption="Installation (₹)" required />
          <Amount field="discount" caption="Discount (₹)" /><Amount field="tax" caption="Configured tax (%)" />
          <Amount field="subsidy" caption="Confirmed subsidy (₹)" />
          <label>Valid through (UTC)<input className={input} required name="validThrough" type="date" /></label>
          <label>Pricing and feasibility assumptions<textarea className={input} required maxLength={1500} name="assumptions" /></label>
          <label>Terms and exclusions<textarea className={input} required maxLength={2000} name="terms" /></label>
        </fieldset>
        <button className={button} disabled={busy}>Save quotation draft</button>
      </form>
    </details>}
    {book?.history && <ActivityList items={book.history} />}
    {failure && <p role="alert">{failure} <button className={link} onClick={() => { setError(''); setReload(value => value + 1); }}>Reload quotations</button></p>}
  </section>;
}

function EmployeePicker({ fieldLabel, currentId }: { fieldLabel: string; currentId?: string }) {
  const [employees, setEmployees] = useState<EnquiryEmployee[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    setLoading(true);
    setError('');
    const result = await apiClient.getEnquiryEmployees(cursor);
    setLoading(false);
    if (!result.success || !result.data) return setError(result.error ?? 'Unable to load employees.');
    const page = result.data;
    setEmployees(previous => [...previous, ...page]);
    setCursor(result.nextCursor);
    setLoaded(true);
  }
  return <div className="space-y-1">
    <label>{fieldLabel}<select key={currentId} className={input} name="employeeId" defaultValue={currentId || ''} required>
      <option value="">Select employee</option>
      {currentId && !employees.some(employee => employee.id === currentId) && <option value={currentId}>Current assignee</option>}
      {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
    </select></label>
    {(!loaded || cursor) && <button type="button" className={link} disabled={loading} onClick={load}>
      {loaded ? 'Load more employees' : 'Find employees'}
    </button>}
    {loaded && !employees.length && <p>No employee accounts are available.</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function onForm(perform: (data: FormData, form: HTMLFormElement) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    perform(new FormData(event.currentTarget), event.currentTarget);
  };
}

function InstallationDetails({ project, role, changed, serviceChanged }: {
  project: Installation; role: Role; changed: (row: Installation) => void; serviceChanged: () => void;
}) {
  const mutation = useAction<Installation>(changed);
  const [serviceNotice, setServiceNotice] = useState('');
  const [retry, setRetry] = useState<{ input: string; key: string }>();
  const service = useAction<Maintenance>(() => {
    setRetry(undefined);
    setServiceNotice('Service request opened.');
    serviceChanged();
  });
  const stage = project.milestones.findIndex(item => item.stage === project.stage);
  const next = project.milestones[stage + 1];
  const update = (payload: object, form?: HTMLFormElement) => {
    void mutation.run(() => apiClient.updateInstallation(project.id, { version: project.version, ...payload }), form);
  };
  function openService(data: FormData, form: HTMLFormElement) {
    setServiceNotice('');
    const input = {
      description: formText(data, 'description'), category: formText(data, 'category'),
      urgency: formText(data, 'urgency'), preferredDate: formText(data, 'preferredDate') || undefined
    };
    const encoded = JSON.stringify(input);
    const key = retry?.input === encoded ? retry.key : crypto.randomUUID();
    setRetry({ input: encoded, key });
    void service.run(() => apiClient.openMaintenance(project.id, { ...input, requestId: key }), form);
  }
  const [documentError, setDocumentError] = useState('');
  const documentCategories = role === 'customer' ? ['project']
    : ['quotation', 'survey', 'agreement', 'commissioning', 'warranty', 'maintenance', 'project'];
  return <details className={rowStyle}>
    <summary className="cursor-pointer font-semibold">{project.location} · {label(project.stage)}</summary>
    <p>Accepted quotation revision {project.revision}</p>
    {next && <p className="sol-status w-fit">Next milestone: {label(next.stage)}{next.due ? ' · due ' + next.due : ''}</p>}
    <h4 className="font-semibold">Milestones</h4>
    <ol className="sol-timeline text-sm">
      {project.milestones.map(item => <li key={item.stage} className="break-words" aria-current={item.stage === project.stage ? 'step' : undefined}>
        {label(item.stage)}{item.reachedAt && <> · reached <time dateTime={item.reachedAt}>{dateTime(item.reachedAt)}</time></>}{item.due && <> · due <time dateTime={item.due}>{item.due}</time></>}
        {item.update && <p className="whitespace-pre-wrap">{item.update}</p>}
      </li>)}
    </ol>
    {role !== 'customer' && <div className="grid gap-2 sm:grid-cols-2">
      <form className={rowStyle} onSubmit={onForm((data, form) => update({ action: 'schedule', stage: formText(data, 'stage'), due: formText(data, 'due') }, form))}>
        <label>Milestone<select className={input} name="stage">{project.milestones.map(item => <option key={item.stage} value={item.stage}>{label(item.stage)}</option>)}</select></label>
        <label>Milestone deadline<input className={input} type="date" name="due" required /></label>
        <button className={button} disabled={mutation.busy}>Save deadline</button>
      </form>
      {next && <form className={rowStyle} onSubmit={onForm((data, form) => update({ action: 'advance', stage: next.stage, update: formText(data, 'update') }, form))}>
        <label>Customer-visible progress update<textarea className={input} name="update" required maxLength={1000} /></label>
        <button className={button} disabled={mutation.busy}>Confirm {label(next.stage)}</button>
      </form>}
      {role === 'admin' && <form className={rowStyle} onSubmit={onForm((data, form) => update({ action: 'assign', employeeId: formText(data, 'employeeId') }, form))}>
        <EmployeePicker fieldLabel="Installation coordinator" currentId={project.employeeId} />
        <button className={button} disabled={mutation.busy}>Assign coordinator</button>
      </form>}
    </div>}
    <ActivityList items={project.history} />
    <details className={rowStyle}>
      <summary className="cursor-pointer font-semibold">Private project documents</summary>
      <p>Upload up to four PDF, PNG or JPEG files per installation, each up to 2 MiB.</p>
      {!project.documents.length && <p>No project documents yet.</p>}
      <ul>{project.documents.map(item => <li key={item.id} className="break-words">
        {label(item.kind)} · {item.name} · {item.size.toLocaleString('en-IN')} bytes
        {item.hasFile ? <> <button type="button" className={link} onClick={() => {
          setDocumentError('');
          void apiClient.downloadDocument(project.id, item.id, item.name).catch(error => setDocumentError(error.message));
        }}>Download</button></> : <span> · Metadata only</span>}
        {item.canArchive && <> <button className={link} disabled={mutation.busy}
          onClick={() => void mutation.run(() => apiClient.archiveDocument(project.id, item.id))}>Archive document</button></>}
      </li>)}</ul>
      {documentError && <p role="alert">{documentError}</p>}
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={onForm((data, form) => {
        const file = data.get('upload');
        setDocumentError('');
        if (!(file instanceof File) || !file.size || file.size > 2 * 1024 * 1024) {
          setDocumentError('Choose a file up to 2 MiB.');
          return;
        }
        void mutation.run(() => apiClient.uploadDocument(project.id, formText(data, 'kind'), file), form);
      })}>
        <label>Document category<select className={input} name="kind">
          {documentCategories
            .map(kind => <option key={kind} value={kind}>{label(kind)}</option>)}
        </select></label>
        <label>Document file<input className={input} name="upload" type="file" accept="application/pdf,image/png,image/jpeg" required /></label>
        <button className={button} disabled={mutation.busy}>Upload document</button>
      </form>
      <details className="space-y-2">
        <summary className="cursor-pointer">Register details for a document stored elsewhere</summary>
        <form className="grid gap-2 sm:grid-cols-2" onSubmit={onForm((data, form) => void mutation.run(() => apiClient.registerDocument(project.id, {
          kind: formText(data, 'kind'), name: formText(data, 'name'), mime: formText(data, 'mime'), size: Number(data.get('size'))
        }), form))}>
          <label>Document category<select className={input} name="kind">
            {documentCategories
              .map(kind => <option key={kind} value={kind}>{label(kind)}</option>)}
          </select></label>
          <label>Filename<input className={input} name="name" maxLength={160} required /></label>
          <label>File type<select className={input} name="mime"><option value="application/pdf">PDF</option><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option></select></label>
          <label>Size (bytes)<input className={input} name="size" type="number" min="1" max="6000000" step="1" required /></label>
          <button className={button} disabled={mutation.busy}>Register metadata</button>
        </form>
      </details>
    </details>
    {role === 'customer' && <details className={rowStyle}>
      <summary className="cursor-pointer font-semibold">Request maintenance</summary>
      <form className="space-y-2" onSubmit={onForm(openService)}>
        <label>Service category<select className={input} name="category">
          {['general', 'inverter', 'panel_cleaning', 'wiring_grid', 'structural_check'].map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
        <label>Priority<select className={input} name="urgency">
          {['routine', 'low', 'medium', 'high', 'urgent', 'critical'].map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
        <label>Preferred date<input className={input} name="preferredDate" type="date" /></label>
        <label>Issue description<textarea className={input} required maxLength={2000} name="description" /></label>
        <button className={button} disabled={service.busy}>Open service request</button>
      </form>
      {serviceNotice && <p role="status">{serviceNotice}</p>}
      {service.error && <p role="alert">{service.error}</p>}
    </details>}
    {mutation.error && <p role="alert">{mutation.error}</p>}
  </details>;
}

function MaintenanceDetails({ ticket, role, changed }: { ticket: Maintenance; role: Role; changed: (row: Maintenance) => void }) {
  const mutation = useAction<Maintenance>(changed);
  const next = ({ technician_assigned: 'in_progress', in_progress: 'resolved', resolved: 'closed' } as Record<string, string>)[ticket.status];
  const update = (payload: object, form: HTMLFormElement) => {
    void mutation.run(() => apiClient.updateMaintenance(ticket.id, { version: ticket.version, ...payload }), form);
  };
  return <details className={rowStyle}>
    <summary className="cursor-pointer font-semibold">{label(ticket.category)} · {label(ticket.status)} · {label(ticket.urgency)}</summary>
    <p className="text-sm">Reference: {ticket.ticketId}</p>
    <p className="break-words whitespace-pre-wrap">{ticket.description}</p>
    {ticket.preferredDate && <p>Preferred date: {ticket.preferredDate}</p>}
    {ticket.resolutionNotes && <p className="break-words whitespace-pre-wrap">Resolution: {ticket.resolutionNotes}</p>}
    {role !== 'customer' && <div className="grid gap-2 sm:grid-cols-2">
      {role === 'admin' && !['resolved', 'closed'].includes(ticket.status) && <form className={rowStyle} onSubmit={onForm((data, form) => update({ action: 'assign', employeeId: formText(data, 'employeeId') }, form))}>
        <EmployeePicker fieldLabel="Service employee" currentId={ticket.employeeId} /><button className={button} disabled={mutation.busy}>Assign service request</button>
      </form>}
      {ticket.status !== 'closed' && <form className={rowStyle} onSubmit={onForm((data, form) => update({ action: 'priority', urgency: formText(data, 'urgency') }, form))}>
        <label>Service priority<select className={input} name="urgency" key={ticket.urgency} defaultValue={ticket.urgency}>
          {['low', 'routine', 'medium', 'high', 'urgent', 'critical'].map(item => <option key={item} value={item}>{label(item)}</option>)}
        </select></label>
        <button className={button} disabled={mutation.busy}>Change priority</button>
      </form>}
      {next && <form className={rowStyle} onSubmit={onForm((data, form) => update({
        action: 'advance', status: next, ...(next === 'resolved' && { resolutionNotes: formText(data, 'resolutionNotes') })
      }, form))}>
        {next === 'resolved' && <label>Customer-visible resolution<textarea className={input} required maxLength={2000} name="resolutionNotes" /></label>}
        <button className={button} disabled={mutation.busy}>Move to {label(next)}</button>
      </form>}
    </div>}
    <ActivityList items={ticket.updates} />
    {mutation.error && <p role="alert">{mutation.error}</p>}
  </details>;
}

function Section<T extends { id: string }>({ id, title, empty, request, revision, children }: {
  id: string;
  title: string;
  empty: string;
  request: (before?: string) => Promise<ApiResponse<T[]>>;
  revision: number;
  children: (row: T, changed: (row: T) => void) => ReactNode;
}) {
  const [data, setData] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let current = true;
    void request().then(result => {
      if (!current) return;
      setBusy(false);
      setError(result.error ?? '');
      if (result.success && result.data) {
        setData(result.data);
        setCursor(result.nextCursor);
      }
    });
    return () => { current = false; };
  }, [request, revision]);

  async function loadMore() {
    setBusy(true);
    const result = await request(cursor);
    setBusy(false);
    setError(result.error ?? '');
    if (result.success && result.data) {
      const page = result.data;
      setData(previous => [...previous, ...page]);
      setCursor(result.nextCursor);
    }
  }

  return <section className={panel} id={id} tabIndex={-1}>
    <h2 className="sol-panel-title">{title}</h2>
    {busy && <p role="status">Loading…</p>}
    {error && <p role="alert">{error}</p>}
    {!busy && !error && !data.length && <p className="sol-empty">{empty}</p>}
    {data.map(row => <div key={row.id}>{children(row, item => setData(previous => previous.map(entry => entry.id === item.id ? item : entry)))}</div>)}
    {cursor && <button className={link} disabled={busy} onClick={loadMore}>Load more</button>}
  </section>;
}

export function OperationsPanel({ role, revision, onChanged }: { role: Role; revision: number; onChanged: () => void }) {
  const notice = (item: Notice) => <article className="sol-work-row text-sm">
    <h3 className="font-semibold">{label(item.source)}</h3>
    <time dateTime={item.at} className="text-xs text-[var(--sol-muted)]">{dateTime(item.at)}</time>
    <p className="mt-1 break-words">{item.message}</p>
  </article>;
  return <>
    <div><button className={link} onClick={onChanged}>Refresh operations</button></div>
    <Section id="workspace-installations" title="Installations and milestones" empty="No installations in this view." request={apiClient.getInstallations} revision={revision}>
      {(project, changed) => <InstallationDetails project={project} role={role} changed={row => { changed(row); onChanged(); }} serviceChanged={onChanged} />}
    </Section>
    <Section id="workspace-maintenance" title="Installation service requests" empty="No installation service requests in this view." request={apiClient.getMaintenance} revision={revision}>
      {(ticket, changed) => <MaintenanceDetails ticket={ticket} role={role} changed={row => { changed(row); onChanged(); }} />}
    </Section>
    <Section id="workspace-notices" title="Notifications" empty="No notifications yet." request={apiClient.getNotifications} revision={revision}>
      {notice}
    </Section>
  </>;
}
