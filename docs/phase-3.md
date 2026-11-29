# Solaris Phase 3 bill review and advisory

## Bill review

Open **Use an electricity bill** on the rooftop assessment. Select a PNG, JPEG, or text PDF, or enter the fields manually. Solaris reads the file locally. There is no bill-upload API, document URL, or raw-bill storage. OCR and PDF workers and English OCR language data are served by Solaris and loaded on demand. An explicit assessment save uses the existing authenticated Phase 1 endpoint and stores only assessment inputs and results.

Images must match the selected MIME type, have a supported signature and valid dimensions, and decode in the browser. The input is limited to 6 MB, 14 megapixels and 6,000 pixels per axis. PDF.js parses the text layer of up to four pages with an extraction deadline and character cap. Unreadable or scanned PDFs can be replaced by a clear page image or manual entry. Multi-language OCR and provider-specific layout support are outside the current implementation.

Extraction uses explicit labels and units. It does not extract names, meter IDs, addresses, or customer identifiers. The provider and period are displayed for review only. Conflicting values remain blank and marked ambiguous. A detected value is a candidate, not verified accuracy. No fields are inferred by AI. Users should check that the selected consumption represents one month. Only on confirmation do consumption, total bill, and optional kW and explicit tariff update the current assessment scenario. Empty optional fields retain visible calculator assumptions. Confirmation does not automatically save or alter historical assessments.

## Advisory and privacy

The existing assistant uses verified account sessions, trusted roles, anti-CSRF request checks, and shared account and global request limits. The rooftop explanation accepts only the defined numeric and boolean Phase 2 inputs and recomputes the answer server-side with the deterministic model. Its staff draft option checks the session's employee or administrator role. Drafts are displayed for review. They never send messages or mutate customer records.

`GROQ_API_KEY` remains server-only and optional. Groq receives the session role and a fixed advisory topic. It receives no document, raw OCR, customer identifier, question text, or scenario values. The provider can select an advisory focus from a fixed list. Arbitrary model text and extra fields are discarded. Quantitative results come from deterministic recalculation. The application uses its local advisory text when the provider is unavailable, throttled, or returns an invalid result, or when no key is configured. Upstream calls have a small token budget, a 5.5-second timeout per attempt and one retry for HTTP 502, 503 or 504.

The financing and irradiation assumptions in [Phase 2](phase-2.md) still apply. Illustrative results do not establish policy eligibility, returns or engineering feasibility. The staff draft requests verification of load, roof, tariff, and debt assumptions before use. The global assistant answers supported topics with curated explanations; it does not browse customer records or replay entire chat history.

## Verification

Local tests passed for field allowlisting, invalid and oversized file rejection, conflicting values and manual corrections, deterministic scenario recomputation, role and account authorization, provider timeouts/cost safeguards, transient retries, rate limits and malformed outputs. The full regression suite passed against isolated MongoDB. TypeScript and the production build passed. A Chromium smoke test used fictional PNG, JPEG and text PDF files and confirmed a manual correction reached the Phase 2 inputs after confirmation. Live Groq was not verified.
