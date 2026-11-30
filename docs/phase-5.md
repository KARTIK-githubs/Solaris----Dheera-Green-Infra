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

## Visual verification and continuation

The browser smoke pass used fictional accounts and disposable local MongoDB. Recheck landing, authentication, calculator and workspace at narrow phone, tablet and desktop sizes. The mobile calculator keeps overflow inside the financial table and wraps headings and labels. Verify keyboard navigation, Escape and focus return, reduced motion, visible auth errors, and all three permissions. The automated backend and calculation checks remain the regression baseline.

Continue on `revamp/solaris-ui` and the same draft PR. Next, finish the step-by-step roof-to-results layout, role-specific pipeline and workload summaries backed by persisted data, and detailed views for community planning, the audit ledger, installation and service workflows. Review the remaining demonstration pages, validate data alternatives on all charts, and complete focused screen-reader and hosted Preview checks before moving the PR out of draft.

Hosted Preview, production MongoDB connectivity and private document storage are still infrastructure-dependent. Production access was kept restricted.

The milestone passed all 61 automated checks against disposable MongoDB, TypeScript and the production build. Local Chromium passed at 320, 390, 768 and 1366 px for the public/auth/assessment routes, with a separate three-role quotation-to-service smoke test. Rendered review caught calculator heading overflow and exposed font ligatures in the mobile navigation. The affected rows now wrap and the shell uses locally bundled icons. The landing document did not request OCR assets. The initial JavaScript chunk was about 308 kB uncompressed after route splitting, compared with about 697 kB in the Phase 4 build.
