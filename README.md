# Solaris

**Rooftop and community solar planning, with a customer-to-installation workflow.**

Solaris is a React and Express application developed through the Dheera Green Infra collaboration in Delhi. It helps explore indicative rooftop sizing, electricity savings and financing alongside role-based enquiries, quotations, installation milestones and maintenance.

> **v1.0 portfolio demo.** [Try the rooftop calculator](https://solaris-dheera-green-infra.vercel.app/#/assessment) with sample inputs. The [release PR](https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra/pull/6) merged on December 1, 2026. The hosted demo offers planning tools. See the [release runbook](docs/phase-6.md) and [progress record](REVAMP_PROGRESS.md) for workspace verification and deployment details.

## v1.0 release scope

The Production default is **portfolio mode**. Use the rooftop assessment, deterministic financing, community allocation simulator, optional NASA POWER lookup, browser-local bill OCR and rule-based explanations without an account. Planning inputs and results stay in memory and reset when you reload.

The customer, employee and administrator workspaces remain implemented for protected Preview and local use. Production portfolio mode hides sign-in, registration, saved assessments, regulatory screening and report export. The server denies account and workspace API requests before they reach MongoDB. Production registration also stays closed when an operator explicitly enables the authenticated workspace.

## Implemented features

| Area | Implemented functionality | Important limitation |
| --- | --- | --- |
| Solar feasibility | Deterministic sizing, generation estimates and rooftop financial scenarios (EMI, NPV, IRR, payback) | Planning estimates require independent engineering and financial review |
| Solar resource | Optional NASA POWER climatology lookup | Horizontal irradiation approximates the solar resource. Tilt, orientation and shading require a site assessment |
| Community planning | Equal and demand-weighted allocations across participating households, subject to capacity and budget constraints | Interconnection and utility billing rules require independent verification |
| Bill review | Browser-local PNG/JPEG OCR and text-PDF extraction, with user correction and confirmation | Use images or manual entry for scanned PDFs. Raw bills stay in the browser |
| Advisory | Public rule-based explanations in assessment results. Protected workspaces retain authenticated explanations and staff drafts | Hosted live Groq remains unverified |
| Operations | MongoDB-backed enquiries, quotation revisions, installation milestones, maintenance, notices and audit history | Hosted end-to-end persistence remains unverified |
| Documents | Account-scoped metadata and archival | Private file-byte storage and download need an approved provider |
| Access | Customer/employee/admin sessions, authorization and account isolation | Phase 6 blocks Production signup. Email verification and recovery remain incomplete |

Illustrative views use synthetic monitoring data and fictional customer figures. Utility approval and installation outcomes require separate verification.

## Local screenshots

Captured from the local build. The rooftop image is illustrative and the assessment uses fictional inputs.

![Solaris landing page with a link to the rooftop feasibility calculator](solaris-local-landing.webp)

![Guided rooftop assessment results with estimated capacity, payback and projected cash flow](solaris-local-assessment.webp)

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · Express · Mongoose/MongoDB · Tesseract.js · PDF.js · NASA POWER · optional Groq · Vercel.

The solar and financial engines calculate results deterministically. The optional server-side Groq integration selects a focus from a fixed list. Solaris generates the explanation and figures from its own logic.

## Run locally

Requirements: Node.js 24 and npm. MongoDB is required for stored accounts and business workflows.

```bash
npm ci --legacy-peer-deps
cp .env.example .env
npm run dev:all
```

In Windows Command Prompt, use `copy .env.example .env`. In PowerShell, use `Copy-Item .env.example .env`. The frontend runs on port 3000 and the API defaults to port 5000. Set `MONGODB_URI` privately for local database access. The rule-based advisory works without `GROQ_API_KEY`. Keep credentials out of version control. See the [Phase 1 guide](docs/phase-1.md) for setup and staff provisioning.

### Verify

Start a disposable MongoDB instance on `127.0.0.1:27017` for the backend and API suites. Run `npm test` by itself for the database-independent calculator, bill extraction and advisory tests.

```bash
npm run lint
npm run test:all
npm run build
```

The [progress record](REVAMP_PROGRESS.md) distinguishes local, CI and hosted verification.

## Walkthrough with fictional data

Start with the public assessment. For authenticated features, use fictional accounts on a disposable local database. Create an assessment, submit an enquiry, review a quotation, follow installation milestones and open a maintenance request. Provision employee and administrator roles through the documented backend process.

Bill review follows **select file → extract locally → review/correct → confirm → apply inputs**. Saving an assessment is a separate action.

## Project documentation

- [Phase 1 — Authentication and access](docs/phase-1.md)
- [Phase 2 — Solar and finance methodology](docs/phase-2.md)
- [Phase 3 — Browser-local OCR and advisory](docs/phase-3.md)
- [Phase 4 — Business workflows](docs/phase-4.md)
- [Phase 5 — UI and accessibility](docs/phase-5.md)
- [Phase 6 — Release runbook and gates](docs/phase-6.md)

## Release boundaries

The primary Vercel project is `solaris-dheera-green-infra`; `main` is the Production branch. See the release runbook for deployment access controls. The protected Preview at `3476a2a` passed the database readiness probe. Production persistence remains unverified. In portfolio mode, `/api/ready` reports that the application is ready with the database disabled. Email verification, password recovery, hosted persistence, data-protection procedures and backup restoration remain prerequisites for public onboarding.

Solar output, tariff, subsidy and financing scenarios are planning estimates. Confirm roof conditions, tariffs, financing terms and current policy independently. Utility approvals and billing decisions remain with the authorized provider.

## Credits

The original Solaris engine was developed by **Aryan Das, Ayush Bhatt and Priyal Choudhary**. **Kartik Aggarwal** adapted and extended the project through work with Dheera Green Infra. The [original team repository](https://github.com/aryandas2911/Solaris), [team prototype on Kartik’s GitHub](https://github.com/KARTIK-githubs/Solaris) and commit history preserve the project’s origins and contributor record.
