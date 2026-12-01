# Solaris Phase 6 release runbook

Solaris serves the React build and Express API through the primary Vercel project, `solaris-dheera-green-infra`. MongoDB stores accounts, hashed sessions, saved estimates and operational records. The public calculator can run without a database. Account verification, recovery and production persistence remain release gates. Keep Vercel Authentication set to **All Deployments**.

## v1.0 release candidate · December 2026

Phase 6 remains in [draft PR #6](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/pull/6). The protected Preview at `3476a2a` returned `{"status":"ready"}` on December 1. This verifies a database ping on that specific Preview. Earlier URI parsing failures are preserved in the [progress record](../REVAMP_PROGRESS.md). Production database persistence remains unverified.

**Proposed Production mode:** the public rooftop assessment, financing calculations, fictional community allocation simulator, NASA POWER with manual fallback, browser-local OCR and rule-based explanations are available without an account. Inputs and results remain in memory. Portfolio mode hides sign-in, signup, private navigation, saved assessments, report export and regulatory screening. The API rejects protected operations before database access. `/api/ready` returns `{"status":"ready","database":{"status":"disabled"}}` in this mode.

Protected Preview and local development retain authenticated operations with their existing role and ownership checks. Keep Vercel Authentication enabled for All Deployments through final approval. Production signup remains disabled even when the authenticated workspace is explicitly enabled.

## Deployment and data isolation

| Setting | Required configuration |
| --- | --- |
| Source | This GitHub repository, with `main` as Production and the release branch as Preview |
| Build | `npm ci --legacy-peer-deps`, `npm run build`, output `dist`, Express at `/api/[...path]` |
| `MONGODB_URI` | Production uses `solaris_production`. Phase 6 Preview needs a branch-scoped secret for a separate database ending in `_preview`. Give each environment a separate Atlas user with access to its own database. |
| `VERCEL`, `VERCEL_ENV`, Vercel URL metadata | Enable Vercel system variables. They identify scope and known deployment origins. |
| `TRUSTED_ORIGINS` | Set only exact authorized origins when a non-default deployment host requires it. |
| `GROQ_API_KEY` | Optional server-side secret for authenticated advisory. Public explanations use local rules. |
| `SOLARIS_PORTFOLIO_ONLY=1` | Optional local or Preview override to exercise the Production portfolio experience. Production defaults to this experience. |
| `SOLARIS_ENABLE_PRODUCTION_WORKSPACE=1` | Explicit future Production opt-in for existing accounts. Leave unset for v1.0. Require renewed approval and verify hosted persistence before enabling it. This setting cannot enable Production registration. |

At the initial Phase 6 inspection, the primary dashboard showed Production Ready at `a49fcfe`, sourced from `main`. Project settings then showed a Production MongoDB secret and a Preview secret scoped to `revamp/solaris-foundation`. The `revamp/solaris-production` binding was added later. Atlas database grants were verified separately in Phase 1. The two similarly named Vercel projects (`-x9hf` and `-9fol`) were left in place.

During initial Phase 6 verification, one fictional login on protected Production `a49fcfe` returned HTTP 503 with `connection_failed`. That build used the older logger, which did not identify the underlying cause. This is historical evidence from that deployment.

## Diagnostics and recovery

Use this procedure only when troubleshooting resumes with owner approval.

1. Confirm the affected deployment ID, commit, project and scope. `GET /api/health` reports that the process can serve requests and its current connection state. In workspace mode, `GET /api/ready` pings the database and returns readiness or a generic 503. Verify write permissions and persistence separately. In portfolio mode readiness reports that the database is disabled.
2. Use the server-generated `X-Request-ID` to find the matching record in Vercel Runtime Logs. Phase 6 logs the request ID, environment scope and error category. For Preview readiness failures it also records the stage and allowlisted error fields. Keep credentials, raw error text and other sensitive details out of issue reports.
3. For missing or invalid configuration, check the environment binding and URI privately. For authentication or permission errors, check the Atlas user, database grant, authentication database and URI encoding. For DNS errors, verify the SRV hostname and resolver. For TLS errors, confirm trusted certificates and runtime compatibility. For network errors or timeouts, compare the expected Vercel egress path with existing Atlas access controls and cluster health. A mixed or generic category needs deeper provider evidence. Keep certificate verification and network restrictions in place.
4. Apply only the confirmed correction. Vercel environment changes take effect in new deployments, so redeploy once only if required. Recheck readiness. Verify persistence and account isolation separately using approved fictional fixtures on isolated Preview. An authorized production persistence check needs its own plan for fixture records and cleanup.
5. If a release regresses, keep access restricted and use the Vercel dashboard to return to a verified deployment with compatible database permissions and schema. Rollback can restore an old environment snapshot. Record the deployment ID and recheck protection and readiness. Database recovery is separate. The Atlas project owner should confirm backup availability and retention, then rehearse restoration into an isolated non-production database before launch. No rollback or restore rehearsal was performed in Phase 6.

Provider references are the [Atlas connection guide](https://www.mongodb.com/docs/atlas/troubleshoot-connection/), [Vercel environment variable guide](https://vercel.com/docs/environment-variables) and [Vercel rollback guide](https://vercel.com/docs/instant-rollback).

## Account security and privacy

- Production signup is denied server-side. Local and protected Preview registration remain available. There is no application email verification or password recovery. Keep onboarding restricted until a legitimate delivery provider and verified, expiring, single-use flows are in place.
- Authentication uses scrypt, hashed session tokens, HttpOnly cookies, hosted Secure cookies, SameSite=Lax, expiration and revocation. Login returns a shared error for invalid credentials and uses rate limits. Persisted resource authorization relies on account ownership, current employee assignment or the administrator role.
- Bill OCR runs in the browser and requires an explicit confirmation before extracted inputs are applied. Supported files include PNG, JPEG and text PDFs. For scans inside PDFs, use an image or enter the values manually. Private document metadata and archival remain functional. Private byte storage, download authorization, retention and deletion need a configured provider. The separate document demonstration uses fictional sample records and a keyboard-accessible dialog. Download controls were removed.
- Onboarding asks for planning preferences and no longer simulates DISCOM verification or requests a consumer account number. It states that preferences stay in browser storage. Existing browser cache is device-local. Persistent support records may contain identifiers entered into the support workflow. Define retention and deletion rules before collecting real customer records.
- Groq requests are server-side, bounded and limited to an advisory topic and account role. Deterministic calculations govern figures. Provider failures use the rule-based fallback. Mocked provider tests passed. The Vercel environment list showed no Groq key entry, and a live request remains unverified.

## Verification evidence

At the initial `e2e099c` milestone, a clean dependency install, 65 automated tests against disposable MongoDB, TypeScript and the production build passed locally. The tests exercise the database probe, production database scope, signup restriction, diagnostic correlation, financial and allocation outcomes, and operational workflows through installation completion and maintenance resolution. Chromium passed the three-role workflow, four viewport widths, keyboard checks and the sample dialog's Escape and focus return. Chromium also extracted fictional PNG, JPEG and text PDFs and applied corrections after explicit confirmation. No write request was sent by that OCR flow.

The initial JavaScript entry measured 300.66 kB uncompressed and 94.12 kB gzip. Local Chromium saw no landing-page requests for OCR assets. No live latency benchmark was performed.

The dependency audit initially reported four high and five moderate findings under the type-only `@vercel/node` dependency. The API adapter now uses Node's standard HTTP types and the repository npm audit reports zero findings. A successful hosted build leaves database readiness and application workflows to be verified separately. A pattern scan of 291 tracked historical text blobs found no common MongoDB URI credentials, Groq or GitHub tokens, Google API keys, or private-key markers. The scan is limited to recognizable patterns in tracked text.

GitHub Actions passed at both `e2e099c` and `c7faffa`. The 66-test milestone added coverage for the Preview readiness diagnostic stages and exclusion of sensitive details. See the [progress record](../REVAMP_PROGRESS.md) for the observed hosted failures.

## Release gates

| Gate | Evidence and status |
| --- | --- |
| Production database health and persistence | **Failed.** One protected fictional login returned 503 with `connection_failed`. Root cause and persistence remain unverified. |
| Protected access | **Verified.** Vercel Authentication covers All Deployments. No setting changed. |
| Account security | **Locally verified.** Production signup is gated on the release branch. Email verification and password recovery remain blocked by delivery configuration and implementation. |
| Tests and build | **Verified at `c7faffa`.** All 66 automated tests, TypeScript and the production build passed locally and in CI. The earlier local dependency audit passed. |
| Pricing and calculations | **Locally verified.** Deterministic calculation, financing, community allocation and quote snapshot cases pass. NASA POWER horizontal climatology is an input estimate. Subsidy and tariff assumptions require independent confirmation. |
| Workflows and accessibility | **Locally verified.** Three-role Chromium flow covered quotation through service assignment. API tests cover revision integrity, idempotency, permissions and persistence. Chromium checked 320, 390, 768 and 1366 px and keyboard interactions. A full assistive-technology review remains outstanding. |
| Protected Preview persistence, permissions and critical workflows | **Partially verified.** Database readiness passed at `3476a2a`. Full hosted workflow acceptance is separate. |
| Hosted OCR and live Groq | **Unverified.** Local fictional bill OCR passed. Live Groq is optional while the rule-based fallback is in use. |
| Data retention and recovery | **Pending.** Define retention and deletion rules before collecting real customer records. Confirm backup availability and rehearse isolated restoration. |
| Private file storage | **Optional.** Retain metadata-only handling until file storage is explicitly in scope and a private provider is configured. |
| Public portfolio launch | **Pending.** Requires an accepted release candidate, explicit owner approval and post-merge Production verification in portfolio mode. |
| Real customer onboarding | **Blocked.** Requires verified Production persistence and hosted critical workflows, email verification and recovery, data retention, an isolated restore rehearsal and separate owner approval. |
