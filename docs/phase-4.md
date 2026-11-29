# Solaris Phase 4 operations

## Enquiries and lead pipeline

The signed-in dashboard reads enquiries from MongoDB. Customers can submit a rooftop or community enquiry, optionally link a saved assessment they own, and follow the stage history. Employees see their assigned enquiries and can record follow-up notes or advance the stage. Administrators can view the pipeline, filter it by stage and assign leads to accounts with an employee role. The previous demonstration dashboard is available from the workspace and remains labelled as demonstration data.

The lead stores its customer owner, project type, locality, contact preference, requirements, optional assessment reference, assignment and stage. Use a locality and city in the form. The account email option records a preference. This milestone does not send email or disclose the customer's email address in lead responses.

The normal path is New → Contacted → Qualified → Assessment → Quotation. Staff can close an active enquiry as Lost. Won is reserved for the future quote-acceptance workflow. Qualification and missing-data checks are recorded as internal follow-up notes. Customers see stage and creation events. Internal notes, staff identities and administrative change timestamps stay on staff views.

## API and consistency

| Method and path | Access |
| --- | --- |
| `GET /api/workflows/leads?status=&before=` | Customers see owned records. Employees see assigned records. Administrators see the pipeline. |
| `POST /api/workflows/leads` | Customers create their own records using a UUID request key. |
| `GET /api/workflows/leads/:id` | Scope matches the enquiry list. Returns role-filtered activity. |
| `PATCH /api/workflows/leads/:id` | Assigned staff or administrators submit the current version and one action. Only administrators can assign employees. |
| `GET /api/workflows/employees?before=` | Administrators can list employee IDs and display names. |

The existing session, origin and request checks cover the workflow routes. Creation and updates use MongoDB-backed per-account limits. The owner and request key have a unique compound index. A repeated key with the same fields returns the original lead. Reusing it with different fields returns a conflict. Assignment, stage and note changes use a version check and append history in the same MongoDB update. Invalid and stale writes do not change records. List queries use a 20-record cursor page.

## Verification and continuation

Run the targeted API suite against a disposable local MongoDB instance with `node --import tsx --test --test-name-pattern='Phase 4 enquiries' server/tests/api.test.ts`. The two enquiry cases cover ownership and assessment scope, assignment and reassignment boundaries, stage validation, private activity, repeat and concurrent submissions, conflicting updates and a database read failure followed by recovery.

Continue with quotations on the same branch and draft PR. Use the scoped lead and linked assessment as the input boundary. Persist immutable quote revisions with explicit pricing, approvals and a revision-bound customer response before wiring installation creation. Then add installation milestones, extend the existing service request model, and connect project and ticket summaries to the workspace. Implement the in-app inbox and document metadata and authorization, keeping private bytes behind a provisioned storage dependency. The current milestone has no file storage or external notification delivery.

Local milestone verification passed with 58 automated tests, TypeScript and the production build.
