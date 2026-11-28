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

To continue from another conversation, read this file and [setup and permissions](docs/phase-1.md) on the development branch. Review the latest checks and unresolved findings before starting Phase 2. Keep the internship and original team attribution in the README.
