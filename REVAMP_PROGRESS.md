# Solaris revamp progress

| Phase | Scope |
| --- | --- |
| 1 | Backend integration, accounts, data access and API security |
| 2 | Solar modelling and external solar data |
| 3 | AI, bill OCR and automation |
| 4 | Business workflows, document storage and notifications |
| 5 | Frontend and usability |
| 6 | Deployment, end-to-end checks and portfolio presentation |

## Phase 1

Development branch is `revamp/solaris-foundation`, based on `main` at `fa13cd5`. The Express and Vercel entry points share the application. MongoDB stores accounts, session digests, ownership and shared request counters. Browser sign-in uses cookies and the shared API client. Assessment and support records are scoped by account. Staff manage the shared community roster and optimisation history. Administrators can read the server audit ledger. The public calculator uses the existing deterministic engine. See [setup and permissions](docs/phase-1.md) for configuration, role provisioning, migration and local verification.

The server changes are in `server/auth`, `server/index.ts`, `server/config`, `server/models`, `server/routes` and the Vercel adapter. Browser integration is in `src/context/AppContext.tsx`, `src/services/apiClient.ts` and the corresponding pages. CI and tests are in `.github/workflows/verify.yml` and `server/tests`.

## Verification and continuation

The pre-merge pass reviewed the complete PR diff and retained contributor credits and the calculation engines. Browser-only passwords, public administrative access, the database-wide cohort reset and local-only roster mutations were intentionally retired. The protected staff roster remains available with an explicitly seeded demo database.

The review distinguished account inputs from model estimates, standardized database outages, made the assistant role session-derived, tightened cross-tab session handling and added a Vercel preview database-name safeguard. See [Vercel preview configuration](docs/phase-1.md#vercel-preview).

Local checks used isolated MongoDB 7.0. All 37 automated checks passed (12 calculation and optimisation cases, 11 backend checks and 14 HTTP checks), along with TypeScript and the production build. Chromium verified public calculator access, registration, session restoration, saved assessments, support tickets and stale-tab account isolation. GitHub Actions repeats these suites, TypeScript checking and the production build. Groq tests use mocked provider responses.

### Hosted preview verification (29 November 2026 IST)

- Primary project: `solaris-dheera-green-infra`. Vercel lists the masked `MONGODB_URI` secret for Preview on `revamp/solaris-foundation` only, with system environment variables enabled. Atlas lists the dedicated preview user with `readWrite` on `solaris_phase1_preview` and one cluster in scope, `Cluster0`. Database permissions were verified in Atlas. Successful hosted writes remain unverified. Production settings and Atlas network rules were left unchanged.
- A redeploy of `09ffadd` loaded the frontend but returned HTTP 500 from the API. Vercel runtime logs identified an extensionless Node ESM import. The fix uses explicit emitted-JavaScript import paths and isolates the function TypeScript configuration. A plain Node run of the compiled function returned HTTP 200 for health and HTTP 401 for an anonymous session request.
- The [protected preview of `c4ed78e`](https://solaris-dheera-green-infra-fox3v1v8l-kartik-githubs-projects.vercel.app/) recalculated solar estimates when the electricity bill changed and sent signed-out save attempts to login. Anonymous requests to session, assessment, support and audit endpoints returned the app's authentication requirement.
- Registration returned a temporary database-unavailable response. Hosted login, logout, session restoration, saved assessment and support-ticket persistence, and two-account isolation remain unverified. No production data was used in testing.
- `bc4ec05` adds allowlisted database failure diagnostics without logging the URI or raw driver errors. [GitHub Actions passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46187558822), including all 37 tests. Vercel blocked both automatic and manual preview builds at the Hobby limit of 100 deployments per day. The dashboard said to retry in 24 hours. The diagnostic revision has yet to run on Vercel.
- Keep [PR #1](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/pull/1) in draft until a fresh preview deploys, the database failure is resolved, and the complete hosted smoke test passes. Email verification and password recovery remain requirements for real customer deployment.

### Final closure follow-up (29 November 2026 IST)

- Vercel accepted a manual Preview build of `8cf04f3` on the primary project. The [deployed preview](https://solaris-dheera-green-infra-o85xk1c7d-kartik-githubs-projects.vercel.app/) recalculated the public solar estimate after a bill change. Anonymous session, assessment, support and audit requests returned the authentication requirement.
- A fictional registration still returned the database-unavailable response. Deployment-specific runtime logs for `/api/auth/register` reported `connection_failed`. This identifies the connection stage. The available log does not establish whether DNS, transport, TLS or credentials caused it.
- `4c034b4` adds allowlisted DNS, TLS and transport categories, including nested driver failures, without logging error details or connection strings. TypeScript, the production build and 37 tests passed locally on disposable MongoDB. [GitHub Actions passed for the diagnostic change](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46189095456). Vercel again rejected a branch deployment at the daily Hobby limit, so the finer diagnostics have yet to run on the hosted preview.
- Hosted duplicate registration, valid and invalid login, session restoration and invalidation, assessment and ticket persistence, two-account isolation, customer/employee/administrator permissions, and rate limiting remain unverified. No production data was used.
- Atlas still has an active project-wide `0.0.0.0/0` rule and older users with `readWriteAnyDatabase`. The dedicated preview user only has `readWrite` on `solaris_phase1_preview`. Restrict broad network and account permissions only after identifying connected applications and validating replacement access paths.
- All three Vercel projects still have separate default domains, existing deployment links and no installed Marketplace integrations. The primary project has the branch-scoped preview URI. `-x9hf` has no project environment variables and is the first candidate for retirement after a reference check. `-9fol` has a masked `MONGODB_URI` entry and needs a dependency check before retirement. No project or network setting changed.
- **Hold PR #1.** Deploy the diagnostic revision with the latest documentation, correlate a fictional registration with the new category and resolve the confirmed cause before repeating the full hosted suite. See the [production release and rollback checklist](docs/phase-1.md#production-release-and-rollback). Email verification and password recovery are required before enabling real customer accounts.

To continue from another conversation, read this file and [setup and permissions](docs/phase-1.md) on the development branch. Review the latest checks and unresolved findings before starting Phase 2. Keep the internship and original team attribution in the README.

### Phase 1 final verification

- Hosted preview at `960f3eb`: correcting the Atlas URI restored connectivity. The owner confirmed signup, login, logout, assessment and support-ticket persistence, and two-account isolation.
- Existing automated HTTP checks passed for duplicate signup, invalid login, session restoration and invalidation, customer/employee/admin permissions, and assistant rate limiting. These checks used disposable MongoDB.
- [CI passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46189521640) on `960f3eb`, including 37 tests, TypeScript and the build. Final hosted runtime-log review remains open. Keep PR #1 in draft.

## Working instructions for all six phases

Use this file as project context. Skip completed checks and audits. Batch relevant work, prefer direct tools, and minimize navigation and deployments. Use targeted tests during development and full CI at closure. Fix confirmed issues and preserve essential security checks. Stop at external blockers, ask for help only when essential, and keep reports under 200 words or the requested limit.


### Phase 1 production readiness

- The deployment-specific Preview request logs showed successful registration, login, logout and support requests, expected signed-out session denials and no 5xx responses in the available window. The final preview log review is complete.
- GitHub Actions passed on `776f8fd`, and GitHub reported no merge conflict. The primary Vercel project was configured to require Vercel Authentication on All Deployments while customer onboarding safeguards are pending.
- Production MongoDB provisioning and verification are pending. Keep PR #1 in draft and start Phase 2 only after approved merge and production verification.


### Phase 1 production configuration verified

- The primary Vercel project stores separate secret `MONGODB_URI` entries for Production and for Preview on `revamp/solaris-foundation`. Secret values were kept private.
- Atlas confirms distinct users with `readWrite` scoped to `solaris_production` and `solaris_phase1_preview`, respectively, on the existing free `Cluster0`. The environments share the cluster and have separate database grants and secret scopes. No paid cluster was provisioned.
- Vercel Authentication requires login for All Deployments. Keep customer onboarding restricted until email verification and password recovery are implemented.
- Production connectivity and deployment health are scheduled for verification after the approved merge. Do not use real customer records in the verification. Phase 2 starts only once the merge and production verification succeed.


### Phase 1 merge and production verification

- PR #1 merged into `main` as `ca8b9a2` from approved head `7349091`. [Main CI passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46286833480).
- The primary Vercel Production deployment for `ca8b9a2` reached Ready. Vercel Authentication remained required for All Deployments, with no active shareable bypass links. Atlas retained separate database-scoped grants for preview and production.
- The protected production frontend and health endpoint loaded. A single fictional login returned database unavailable. Deployment logs reported the sanitized `connection_failed` category. The root cause is unverified and production database connectivity did not pass. No real customer records were used.
- Keep production access restricted. Verify the Production secret privately, resolve the connection failure and repeat only the targeted production connectivity check. Phase 2 is on hold until that check passes.

### Production database diagnosis deferred

- The protected production redeploy `EeDorGRCX6XCfjkYcgC7ewXmZThb` ran after the Production secret was saved. The Vercel project lists distinct Production and branch-bound Preview secret entries. A single fictional login returned database unavailable. The deployment-scoped log reported `connection_failed`, the fallback category after DNS, authentication, TLS, timeout and network classification. The evidence does not identify which cause applies.
- Production remains protected. Troubleshooting is paused without further redeploys, credential changes, or real customer onboarding. Preview remains the verified environment. Phase 2 is proceeding separately from merged `main` with owner authorization.

## Phase 2

The `revamp/solaris-engine` branch introduces a separate rooftop financial scenario and staff community allocation scenario alongside existing workflows, as well as an optional NASA POWER resource lookup. See [Phase 2 methodology](docs/phase-2.md) for formulas, assumptions and provider limitations. Existing saved assessment outputs are preserved.

Local verification passed with 44 tests against the existing suites and disposable MongoDB, plus TypeScript and the production build. The live NASA POWER point response matched the units and annual-mean fields used by the integration. Phase 2 is for draft review with the production deployment unchanged.

### Phase 2 independent review

- The 12 targeted tests passed. The financial scenario no longer reports immediate break-even when a fully subsidised project starts with an operating deficit. Tests also cover zero capacity, fully financed projects, EMI boundaries, NPV and unusual IRR cash flows.
- The scenario explains that NASA POWER's gridded horizontal irradiation approximates the solar resource and that roof tilt, orientation and shading require site assessment. Provider fixtures and the earlier protected Preview lookup remain the evidence for the integration.
- Both community allocation rules passed conservation checks with uneven demand, zero and tiny budgets, multiple households and household caps. The existing optimiser and saved assessments remain unchanged. See draft PR #2 for the final repository CI result.


### Phase 2 merged

PR #2 merged into main as `c0dc35ef2ec64f5fb3e20ab5d72dbb235abf35d4`. [Main CI passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46295798178). Production access settings were left unchanged. The previously documented production database issue remains deferred.

## Phase 3

The `revamp/solaris-ai` branch adds local PNG/JPEG OCR and text-PDF bill extraction, manual review and explicit application of bill inputs. It keeps raw bills in the browser and preserves historical assessments. Deterministic rooftop explanations and employee/admin draft summaries use the Phase 2 calculator. Groq can only select a validated advisory focus based on a fixed topic and session role.

See [Phase 3 workflow, privacy and limitations](docs/phase-3.md). Local verification passed with 56 automated tests, TypeScript and the production build. Chromium verified fictional PNG, JPEG, and text-PDF extraction plus correction and confirmation. A live Groq call remains unverified. The protected production MongoDB issue remains deferred.

### Phase 3 merged

PR #3 merged into `main` as `be7bd2ad6fa1340b9eb1a865afc8cbc2a7cbe587`. [Main CI passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46320351983), including the full test suite, TypeScript and the production build. Production access settings were left unchanged. Production MongoDB connectivity, hosted end-to-end OCR and live Groq remain outstanding.

## Phase 4 · Operations workflows

The `revamp/solaris-workflows` branch and PR #4 connect the signed-in dashboard to MongoDB-backed enquiries, quote revisions and decisions, installations and milestones, installation-linked maintenance and persistent in-app notices. Quote totals use explicit pricing assumptions and an immutable deterministic assessment snapshot. Access follows customer ownership and current employee assignment. The demonstration dashboard remains labelled separately.

[Phase 4 workflow and verification](docs/phase-4.md) documents the APIs, state transitions, role boundaries and operational assumptions. Private documents support validated metadata and archival. Private byte storage still requires a configured provider. There is no external notification delivery. The production access controls and unresolved Phase 3 hosted requirements are unchanged.

Final local verification passed with 61 automated tests against disposable MongoDB, TypeScript and the production build. A three-role Chromium smoke test covered quotation decisions through installation and service assignment. See PR #4 for GitHub CI and protected Preview results.

### Phase 4 merged

PR #4 merged into main as `554d65f06955d89f2f71ff15c82c8cd73cfd565d`. [Main CI passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46326062251) with all 61 tests, TypeScript and the production build. Hosted Preview smoke testing remains outstanding because of the Vercel rate limit. Private document bytes still require configured storage, and production MongoDB connectivity remains unresolved. Production authentication and access settings were left unchanged.

## Phase 5 · Interface and workflow redesign

PR #5 on `revamp/solaris-ui` completes the visual system, public and authentication experience, six-step assessment, role-scoped summaries, quotation comparison, installation and support presentation, notifications, community planning and audit views. The existing calculation, persistence and permission models remain in place. See [Phase 5 interface and verification](docs/phase-5.md).

Local verification passed with 62 tests, TypeScript and the production build. Chromium passed guided assessment, four viewport widths, keyboard and contrast checks, and the customer, employee and administrator quotation-to-service workflow. The initial JavaScript chunk measured about 294 kB uncompressed, with OCR still loaded on demand. Hosted Preview and a full assistive-technology audit remain outstanding. No production environment or database changes were made.


### Phase 5 merged

PR #5 merged into `main` as `1bd42ef5c641a2a9c6a03b1731b481989b9f1a38` from approved head `0511840`. [Main CI passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46370326478), including tests, TypeScript and the production build. The three optional Vercel checks failed and hosted Preview verification remains outstanding. Production access settings were left unchanged.


## Phase 6 · Release readiness

On `revamp/solaris-production`, a single protected fictional login on primary Vercel Production `a49fcfe` returned 503. Its runtime log still showed `connection_failed`. The underlying cause is unresolved. Vercel Authentication remained enabled for All Deployments. Separate Production and Phase 1 branch-scoped Preview secret entries were visible. No credentials, production settings or deployment protection were changed.

The release branch adds correlated, sanitized database diagnostics, an active readiness probe, Vercel database scope checks and a server-side production signup gate. Onboarding no longer simulates utility verification, and the document demonstration labels samples and removes simulated downloads. The [Phase 6 release runbook](docs/phase-6.md) records verification, configuration dependencies, rollback and recovery guidance. Production connectivity, isolated Phase 6 hosted Preview, hosted OCR, live Groq, private storage, account verification and password recovery remain open. Keep production access restricted.

The local release milestone passed 65 automated tests on disposable MongoDB, TypeScript, the production build and the npm audit. Chromium passed the three-role scenario, four viewport widths, focused onboarding and document dialogs, and fictional PNG, JPEG and text-PDF OCR with no write requests during extraction. The release branch removes the type-only dependency that introduced the npm advisories. [GitHub Actions passed](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46520156289) for `e2e099c` in draft PR #6.

### Preview database diagnostics

After the isolated Preview binding was updated, the user reported that Preview deployment `dpl_HgSP2JhjdAxjYQarUGs3LjkLkB3j` at `e2e099c` was Ready but `/api/ready` returned HTTP 503. The December 1 runtime log identified `connection_failed` in Preview. This supersedes the earlier `missing_uri` observation for the previous deployment. The cause remains unverified.

The diagnostic change adds `parse`, `connect` and `ping` stages to Preview readiness failure logs, with bounded allowlists for error names, codes and syscalls. Production log format and the generic HTTP response remain unchanged. All 66 local tests, TypeScript and the production build passed. New tests demonstrate stage classification and verify that fictional credential markers, addresses and customer data are absent from the logs. Hosted readiness and acceptance remain outstanding. Keep PR #6 in draft and Vercel Authentication enabled.

### Phase 6 release hold · December 2026

The Preview-only diagnostics branch at `c7faffa` passed all 66 automated tests, TypeScript and the production build locally and in [GitHub Actions](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/actions/runs/46611728301). Local and CI results are separate from hosted verification.

Protected Preview deployment `WigNGrPnUVwTRMa371uAAxBiut1m` at `c7faffa` returned HTTP 503 from `/api/ready` with `stage: parse`, `name: MongoParseError` and `category: connection_failed`. This records that deployment's URI parsing failure. Readiness after the later binding update remains unverified. The separately observed Production database failure remains unresolved. Hosted acceptance has not passed.

Database and Vercel troubleshooting are paused. Keep [PR #6](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/pull/6) in draft and retain Vercel Authentication for All Deployments. Public launch requires verified production persistence and hosted critical workflows, email verification and recovery for public onboarding, defined data retention, an isolated backup restoration rehearsal and owner approval. Live Groq and private file storage remain optional while their fallback and metadata-only workflows are in use. Documentation, accessibility checks and database-independent regression tests can continue during the hold. See the [release gates](docs/phase-6.md#release-gates).

### v1.0 portfolio release candidate · December 2026

A single check of the protected Preview at `3476a2a` returned `{"status":"ready"}` on December 1. No database or platform correction was needed. This supersedes the earlier Preview readiness blocker for that deployment. Production persistence remains unverified.

The proposed v1.0 Production default is portfolio mode. Enabled features are the rooftop and finance calculators, fictional community allocation, NASA POWER with manual fallback, browser-local OCR and rule-based explanations. Headless Chromium verified the built mode with a deliberately invalid database URI, covering the guided scenario, calculator and simulator at four viewport widths, focus, OCR and edits, NASA fixtures and fallback, and direct workspace-route denial. It observed zero account calls or writes. The isolated regression suite passed all 67 tests with TypeScript and the production build. Server tests verify protected routes are denied before a database ping and Production registration stays closed even with an explicitly enabled workspace.

Keep the customer, staff and admin implementation available for protected Preview testing. Hosted Preview acceptance and exact-commit CI must be recorded in PR #6. Keep the PR in draft and Vercel Authentication in place until the owner approves the tested release. Real onboarding remains gated separately.
