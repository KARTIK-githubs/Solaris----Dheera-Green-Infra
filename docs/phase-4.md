# Solaris Phase 4 operations

## Enquiries and lead pipeline

The signed-in dashboard reads enquiries from MongoDB. Customers can submit a rooftop or community enquiry, optionally link a saved assessment they own, and follow the stage history. Employees see their assigned enquiries and can record follow-up notes or advance the stage. Administrators can view the pipeline, filter it by stage and assign leads to accounts with an employee role. The previous demonstration dashboard is available from the workspace and remains labelled as demonstration data.

The lead stores its customer owner, project type, locality, contact preference, requirements, optional assessment reference, assignment and stage. Use a locality and city in the form. The account email option records a preference. This milestone does not send email or disclose the customer's email address in lead responses.

The normal path is New → Contacted → Qualified → Assessment → Quotation. Staff can close an active enquiry as Lost. Approval moves an enquiry to Quotation. Acceptance of the current approved revision moves it to Won. Qualification and missing-data checks are recorded as internal follow-up notes. Customers see stage and creation events. Internal notes, staff identities and administrative change timestamps stay on staff views.

## API and consistency

| Method and path | Access |
| --- | --- |
| `GET /api/workflows/leads?status=&before=` | Customers see owned records. Employees see assigned records. Administrators see the pipeline. |
| `POST /api/workflows/leads` | Customers create their own records using a UUID request key. |
| `GET /api/workflows/leads/:id` | Scope matches the enquiry list. Returns role-filtered activity. |
| `PATCH /api/workflows/leads/:id` | Assigned staff or administrators submit the current version and one action. Only administrators can assign employees. |
| `GET /api/workflows/employees?before=` | Administrators can list employee IDs and display names. |

The existing session, origin and request checks cover the workflow routes. Creation and updates use MongoDB-backed per-account limits. The owner and request key have a unique compound index. A repeated key with the same fields returns the original lead. Reusing it with different fields returns a conflict. Assignment, stage and note changes use a version check and append history in the same MongoDB update. Invalid and stale writes do not change records. List queries use a 20-record cursor page.

## Quotations and installations

Staff prepare a draft from a linked, account-owned saved assessment. The snapshot preserves its reference, timestamp, capacity, production estimate and monthly savings estimate. The server calculates the quote in integer paise. Equipment plus installation minus discount is the taxable subtotal. Tax is rounded once from the explicitly entered basis-point rate, and a confirmed subsidy is applied after tax. Simple payback divides the quoted total by twelve months of constant estimated savings. Financing, local tariff, tax and subsidy assumptions belong in the explicit assumptions field. The quote does not infer a rate, eligibility, or financing offer.

Revision pricing and terms are append-only. A new draft immediately supersedes the previous revision. An independent administrator approves or rejects the current draft. The customer can accept or decline only the current approved and unexpired revision. Expiry is inclusive through the entered UTC date. Acceptance locks the quote and moves the lead to Won. Concurrent decisions use the lead's version and record the decision and notice in the same update.

Authorized staff can start one installation from an accepted revision. Repeating the same creation returns the existing installation. Administrators can reassign its coordinator independently. Coordinator access follows the current assignment. Staff set milestone deadlines and confirm the stages in order: Planning → Site Survey → Design Review → Procurement → Installation → Inspection → Commissioning → Completed. Customers see deadlines, progress notes and history for their own installation.

## Maintenance, documents and notifications

Installation-linked maintenance extends the existing support collection with assignment, version, history and an installation reference. The owner can submit one request per idempotency key. Staff can change priority in scope. Administrators assign the technician. The service path is Open → Technician Assigned → In Progress → Resolved → Closed. Resolving requires a customer-visible note. The existing general support API retains its prior behavior and excludes installation-linked records, which use the stricter assignment scope.

Project metadata supports PDF, PNG and JPEG filenames with matching declared types and sizes up to 6 MB. The project owner can register customer project metadata. Assigned staff and admins can register other categories. Only the creator within scope or an administrator can archive an entry. The API stores metadata only. Uploads and downloads require a configured private storage provider and a content-validation path. There are no public file URLs or file-byte endpoints, and electricity-bill OCR remains local to the browser.

Notifications are persisted on the same records as the corresponding assignment, quote decision, milestone or maintenance update. The feed filters recipients and current owner or staff assignment before projecting generic messages. It returns the latest 30 notices. Email and other external delivery are outside this implementation.

| Method and path | Use |
| --- | --- |
| `GET /api/workflows/leads/:id/quotes` | List scoped quote revisions and staff decision history. |
| `POST /api/workflows/leads/:id/quotes` | Create an immutable pricing revision. |
| `PATCH /api/workflows/leads/:id/quotes/:revision` | Admin approval or rejection, or customer acceptance or decline. |
| `POST /api/workflows/leads/:id/project` | Start an installation from the accepted revision. |
| `GET /api/workflows/projects?before=` | List scoped installations, milestones and document metadata. |
| `PATCH /api/workflows/projects/:id` | Assign, schedule or advance a milestone. |
| `POST /api/workflows/projects/:id/documents` | Register private metadata. |
| `PATCH /api/workflows/projects/:id/documents/:documentId` | Archive private metadata. |
| `POST /api/workflows/projects/:id/maintenance` | Open an installation-linked request. |
| `GET /api/workflows/maintenance?before=` | List owned or assigned installation-linked requests. |
| `PATCH /api/workflows/maintenance/:id` | Assign, set priority or advance a request. |
| `GET /api/workflows/notifications` | Read only the current account's notices. |

## Verification

Run the targeted API suite against disposable MongoDB with `node --import tsx --test --test-name-pattern='Phase 4' server/tests/api.test.ts`. It covers ownership, assignment, invalid and conflicting transitions, quote expiry and historical prices, racing acceptances, idempotent project creation, metadata permissions, maintenance, notification isolation and sanitized database failures. Local Chromium exercised the employee draft, admin approval, customer acceptance, installation progress, metadata registration and service assignment across three sessions. See PR #4 for CI and Preview status.
