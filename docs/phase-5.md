# Solaris Phase 5 interface

## Design system

The interface pairs forest green with warm paper, charcoal text and a restrained amber accent. The `--sol-*` tokens in `src/index.css` control surfaces, contrast, spacing treatments, borders and shadows. Manrope is used for headings and Inter for body text. `SolarisBrand`, the public header, buttons, fields, disclosure panels and workspace sections share these tokens. The rooftop WebP is a locally served generated illustration, labelled as an illustrative site.

## Delivered UI milestone

- The public landing page explains the feasibility workflow, financing, community allocation, local bill OCR and project operations. It links to the calculator, documentation and original contributor credits.
- Sign-in and registration share a new layout, announce errors and explain current account limitations. The workspace handles loading, session failures and access restrictions with clear next actions.
- Customer, employee and administrator views use the existing scoped enquiry and operations data. Workspace shortcuts jump to the relevant sections. The shell shows the signed-in role instead of a simulated active system. The demonstration dashboard stays reachable and labelled.
- The rooftop assessment puts bill review before site inputs. Its financial scenario plots cumulative cash flow in rupees and retains the exact values in a keyboard-scrollable table. Community capacity bars use the existing allocation values.
- The assistant and navigation drawer use native dialogs for focus containment and Escape dismissal. The assistant explains the difference between rule-based and AI-assisted responses and points to scenario-specific explanations without asserting that an actual system is installed.
- Route-level lazy loading separates planning, dashboard and staff pages from the public entry. OCR and PDF dependencies still load only when used. No dependency or calculation engine changed.

## Completed assessment and operations

- Property Details → Electricity Usage → Roof & Load → Solar Potential → Financial Analysis → Results. Previous and Next preserve inputs. The flow validates values inline and moves focus to the active step heading. Confirmed bill inputs stay local until the standard assessment is saved explicitly.
- The resource step labels NASA POWER values and manual assumptions. The separate financial projection preserves overrides, presents estimated outcomes and keeps exact cash flow in a keyboard-scrollable table.
- Customer status summaries show owned assessments and enquiries, current approved quotes, active installations and service requests. Employees see assigned leads, drafts and work. Administrators see the pipeline, unassigned leads, quote approvals and workload. Counts come from the server-side `/api/workflows/summary` read endpoint. It uses the existing account and assignment scopes and returns at most eight actionable quotations ordered by expiry.
- Operational views add a quotation revision comparison table, a dated installation timeline, service and notification status presentation, and keyboard-accessible confirmations. The community roster links to the allocation model. The audit ledger and general support screen share the workspace design. Private document metadata remains separate from file storage and download.

## Verification

All 62 automated tests passed against disposable MongoDB, including a new summary test for ownership, role-specific quote visibility and reassignment. TypeScript and the production build passed. Chromium checked the public, sign-in, assessment and all three workspace views at 320, 390, 768 and 1366 px. The three-role scenario verified quote drafting, approval, acceptance, installation, metadata and maintenance assignment. The seeded community confirmation, navigation drawer and report dialog passed Escape and focus-return checks. The guided flow passed backtracking, inline validation, local bill confirmation, mocked NASA POWER lookup and fallback, and cash-flow data checks.

Rendered QA corrected mobile overflow and replaced font-dependent icons in the reviewed views. Keyboard focus, reduced motion, live status/error semantics, accessible names and contrast for the primary token pairs were checked. This was a browser accessibility review. A full assistive-technology audit remains open.

Route splitting and lazy OCR loading remain intact. The production entry JavaScript measured about 294 kB uncompressed, compared with about 697 kB in Phase 4. The landing page did not request OCR assets.

Hosted Preview has been rate-limited and hosted verification remains outstanding. Private document storage and production MongoDB connectivity remain separate infrastructure work. Production access remains restricted.
