# Solaris backend and account access

Run `npm ci --legacy-peer-deps` on Node 24, copy `.env.example` to `.env`, start MongoDB and run `npm run dev:all`. The frontend proxies `/api` to the Express server on port 5000. Vercel forwards `/api` to the same application.

| Setting | Use |
| --- | --- |
| `MONGODB_URI` | Required on Vercel and in production. Local development defaults to `mongodb://127.0.0.1:27017/solaris_dheera`. An Atlas URL works as a server-only variable. |
| `TRUSTED_ORIGINS` | Comma-separated origins such as the HTTPS custom application domain. Use scheme and host without a trailing slash. Local port 3000 is allowed in development. Vercel deployment and branch aliases are included when exposed. The Vercel project production origin is included on production deployments. |
| `PORT` | Standalone Express listener, default 5000. If changed, adjust the development proxy accordingly. |
| `GROQ_API_KEY` | Optional server-side key for the existing assistant. Without it, the assistant returns rule-based answers. |
| `NODE_ENV` | Use `production` for production Express deployments. The session cookie requires HTTPS on Vercel and in production. |
| `MONGODB_URI_TEST` | Existing database suite. Use a disposable MongoDB database named `solaris_dheera_test`. |
| `SOLARIS_TEST_MONGO_PORT` | Local port for the API suite, default 27017. The suite creates and removes its own database. |

Sessions use a randomly generated token in an HttpOnly, SameSite=Lax cookie. The server stores a digest of that token in MongoDB and expires it after seven days. Logout deletes the matching session. The API reads the current role from the account on every protected request. Writes require a custom request header and requests with an Origin must match an allowed origin. The app and API use the same origin in normal operation. When the cookie changes in another tab, account-bound requests fail and the frontend reloads the active session before showing its data.

The login, registration, assistant and selected write limits are backed by atomic MongoDB counters. Database-dependent requests use one HTTP 503 response for unavailable persistence. Login and registration have an email and application-wide cap. The assistant has account and application-wide caps. These fixed windows are shared across server instances.

## Permissions

| API | Access |
| --- | --- |
| `GET /api/health` | Public liveness and connection state |
| `POST /api/auth/register`, `POST /api/auth/login` | Public with origin and request-header checks. Registration always creates a customer. |
| `GET /api/auth/session`, `POST /api/auth/logout` | Current session. Logout is idempotent. |
| `GET/POST /api/assessments`, `GET /api/assessments/latest` | Any account, limited to records owned by that account |
| `GET /api/support/requests` | Customers see their own records. Employees and administrators can view owned tickets to provide support. |
| `POST /api/support/requests` | Any account can submit under its own account ID. |
| `PATCH /api/support/requests/:ticketId/status` | Employees and administrators, for owned tickets |
| `GET /api/community`, `PATCH /api/community/members/:id/status` | Employees and administrators managing the configured roster |
| `POST /api/community/reset` | Retired. The route returns 410 for authorized staff. |
| `POST /api/optimiser/solve`, `GET /api/optimiser/runs` | Employees and administrators managing the shared cohort |
| `GET /api/audit-logs` | Administrators |
| `POST /api/ai/assistant` | Signed-in accounts. Requests are rate-limited. The assistant uses the session role and accepts only validated numeric and status fields as scenario hints. |

Staff register normally, then a database operator verifies the account off-platform and updates that exact account's `role` to `employee` or `admin`. The operator should revoke the account's existing sessions as part of a privilege change. There is no browser or API action for role elevation. Audit entries use the authenticated account ID. Application restrictions on audit mutation do not prevent changes by a privileged database operator.

## Demonstration and older records

The public calculator runs locally. Saving requires sign-in. The installation, generation and savings pages illustrate the reference installation. Staff pages use their configured roster and show a loading or error state when persisted data is unavailable. For a local demonstration roster, point `MONGODB_URI` to a disposable database ending in `_demo` and run `npm run seed:demo` before starting the server. This command is disabled in production.

New saved assessments record `inputSource: account_input`, `outputKind: estimate` and `isSynthetic: false`. Inputs come from an account and may describe a real rooftop or an example. Solaris does not independently verify them. Generation, savings and sizing are model estimates. Seeded roster fixtures and sample installation telemetry are synthetic demonstrations. Earlier assessment records may have `isSynthetic: true` without explicit provenance because the previous implementation used the flag for modelled results. Those records keep their original values.

Browser-only accounts must register again with a new password. The frontend discards the previous browser credential store. Planning preferences remain local to the browser and are keyed by the account ID.

Existing assessments and support tickets without an owner are retained and omitted from the account workflows. To migrate them, first back up the collections and build a verified mapping of individual document IDs to account IDs. Rehearse on a copy, update only mapped ownerless documents, and retain the changed ID list for rollback. Rollback should remove the owner field only from records assigned by that migration. Never infer ownership from a name, an account number supplied in the app, or a newly registered email.

## Vercel preview

1. Create a dedicated MongoDB database such as `solaris_phase1_preview`. Use a preview-only database user with `readWrite` scoped to that database. A separate Atlas project or cluster provides additional separation. Leave production credentials and network permissions unchanged.
2. In the intended Solaris project, open **Settings → Environment Variables**. Enable **Automatically expose System Environment Variables**. Set `MONGODB_URI` in **Preview** for **`revamp/solaris-foundation`** and include the preview database name explicitly in the connection URL. Keep the URI server-only. The app rejects a Vercel preview URI whose database name does not end in `_preview`.
3. Set `TRUSTED_ORIGINS` in that same Preview scope only if using a custom preview hostname. Enter the exact HTTPS origin without a trailing slash. Leave `GROQ_API_KEY` unset for the first smoke test.
4. Redeploy the latest PR commit under **Deployments**. Open its **Preview** link while signed in to Vercel. Confirm the deployment uses the dedicated database and credentials before creating records. Use two fictional accounts to check registration, refresh after sign-in, assessment save and retrieval, account isolation, and logout. A cold public health check only reports the current process connection state. Saving and reading an assessment verifies persistence.

The database-name check is a safeguard against misconfiguration. Environment scope and a preview-only database user are required to confirm isolation.

### Diagnosing a preview database outage

Use the primary project's deployment-specific **Runtime Logs** after one fictional registration attempt. A Ready deployment or a successful public calculator check only confirms that the application can start. The database-dependent smoke tests require successful writes and reads.

| Sanitized runtime category | Check |
| --- | --- |
| `missing_uri`, `preview_database_required`, `invalid_uri` | Confirm `MONGODB_URI` is scoped to the Phase 1 branch in Preview. Use the Atlas driver connection string and explicitly include `/solaris_phase1_preview` before its query parameters. |
| `authentication_failed` | Confirm the preview-only SCRAM user is scoped to the intended cluster. Verify credentials using Atlas and, if needed, enter the replacement directly in Vercel. Encode reserved characters in the URI credentials exactly once. Atlas SCRAM authenticates against `admin`. Keep the application database in the path. |
| `dns_srv_*`, `dns_txt_*`, `host_lookup_failed` | Compare the Atlas connection hostname with the stored configuration privately. Check SRV and TXT lookups from the deployment runtime. Use an Atlas-provided standard seed list if Atlas offers one and the runtime cannot resolve SRV. Preserve TLS and replica-set options. |
| `network_timeout`, `network_refused`, `network_reset`, `tls_failed`, `connection_unavailable` | Verify cluster health, the project's IP access list, routing and TLS before adjusting timeouts. Keep TLS verification enabled and preserve existing applications' access. |

Redeploy after an environment change. Keep connection strings, raw driver errors and credentials out of issue descriptions and logs. Atlas access-list entries are project-wide. Inventory each client before narrowing an existing broad rule, verify the replacement access path, and schedule the change separately. Prefer separate preview and production Atlas projects and restricted egress for production.

## Production release and rollback

1. Confirm the primary project's production branch and domain. Review duplicate project links in portfolios, documentation, callbacks and monitoring before disconnecting a project. Obtain approval before retirement or production changes.
2. Provision a separate production database and database-scoped credentials in the Vercel Production environment. Set the exact trusted HTTPS origins and verify production and preview secrets have separate scopes. Keep production credentials and data outside preview and automated tests.
3. Require a successful isolated preview smoke test for all three roles, persistence, session invalidation, rate limits and runtime logs. Confirm GitHub Actions is green on the merge candidate.
4. Capture the current production deployment ID, commit and environment scope. Back up production before any data migration and rehearse the owner mapping and rollback on a copy. Confirm a restore path and deployed-version compatibility with any new writes.
5. After approval, promote only the reviewed release and verify the public calculator and authorized production health using an agreed test workflow. On failure, restore the prior ready production deployment and verify the domain points to it. Revert code on the production branch if needed. Reversing a deployment does not reverse database changes. Use the documented migration rollback or backup recovery procedure where applicable.

## Before enabling real customer accounts

Email ownership verification and secure password recovery are pending production requirements. Require verified addresses before customer onboarding, and use short-lived, single-use recovery tokens with session revocation after a reset. Keep the deployment restricted to test users until those controls are available.

## Checks

Run `npm run lint`, `npm run test:all` and `npm run build`. The GitHub Actions workflow supplies disposable MongoDB. The Groq provider tests use mocked responses and do not verify a live provider account. The API and primary writes can succeed independently of audit writes if MongoDB fails between the two operations. Review that boundary before relying on audit records for transactional guarantees.
