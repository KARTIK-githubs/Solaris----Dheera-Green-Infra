# Solaris Phase 2 scenario methodology

The rooftop assessment and staff optimiser retain their existing calculations and persistence. Open **Rooftop financial scenario** on the assessment or **Subscribed household allocation scenario** on the optimiser to run the new planning models. Results stay in the current browser session and do not overwrite saved assessments or solver runs.

## Rooftop scenario

- Annual demand is the supplied monthly kWh times 12. The initial monthly kWh comes from the legacy bill estimate and can be replaced with metered consumption.
- Capacity is the minimum of annual demand divided by effective annual yield, usable roof divided by area per kWp, and the supplied electrical load limit. It is rounded down to 0.1 kWp.
- Specific yield is daily horizontal irradiation in kWh/m²/day times 365 times the performance ratio. This uses horizontal irradiation as a proxy for plane-of-array irradiation, with a reference irradiance of 1 kW/m². Generation equals capacity times specific yield. The performance ratio represents combined losses and is applied once.
- Gross cost is capacity times the entered cost per kWp. A subsidy is applied only when the user confirms eligibility and supplies an amount. It is capped at gross cost and treated as received at installation. The model assumes no particular tariff order or subsidy entitlement.
- Annual gross savings credit the smaller of annual generation and annual demand at the entered tariff after escalation. Annual aggregation assumes the credited generation displaces retail purchases. There is no export revenue, interval self-consumption model, tariff slab calculation, or fixed-charge saving. Generation degrades geometrically. Annual maintenance is a constant percentage of gross installation cost.
- The financed share applies to cost after subsidy. Equity at year zero is the remainder. For monthly rate (r), principal (P), and term (n), EMI is (Pr / (1-(1+r)^{-n})), or (P/n) at zero interest. Annual debt payments count only months still due. The horizon must cover the loan.
- Annual equity cash flow equals savings minus maintenance and debt payments. Cumulative cash flow includes year-zero equity. Break-even is the first nonnegative crossover with straight-line interpolation within the crossing year. A zero-upfront scenario reports immediate break-even only when its first-year cash flow is nonnegative. If it starts with a deficit, it must recover that deficit first. A zero-capacity case has no payback or IRR. Simple payback divides net cost by first-year savings net of maintenance before financing, when positive.
- NPV discounts annual equity cash flows at the entered annual discount rate and includes year-zero equity. IRR is a single-sign-change annual equity return when a root can be bracketed. It is omitted for zero upfront equity, non-conventional cash flows, or roots outside the implemented search range. Taxes, insurance beyond entered maintenance, replacements and salvage value are excluded.

Example with 400 kWh/month, a 3 kW load cap, at least 285 sq ft, 5 kWh/m²/day, and an 80% performance ratio yields 3 kWp and 4,380 estimated first-year kWh. At ₹50,000/kWp and a confirmed ₹30,000 subsidy, estimated net capital cost is ₹120,000.

## Solar resource lookup

[Official NASA POWER climatology documentation](https://power.larc.nasa.gov/docs/services/api/temporal/climatology/). The server queries the fixed climatology point endpoint for the renewable-energy community, reads the annual mean `ANN` for `ALLSKY_SFC_SW_DWN`, and validates the returned energy-per-area-per-day units. This gridded horizontal climatology approximates incident solar resource. Roof tilt, orientation, and shading require a site-specific assessment. The calculator excludes those effects beyond the entered combined loss assumption. No API credential is required.

Coordinates are rounded to half-degree increments to reduce repeated calls. Results include the queried coordinates, source, and retrieval time. Each running instance keeps up to 128 successful lookups for 24 hours, coalesces simultaneous requests for a point, limits outstanding upstream lookups to four, allows 20 misses per minute, and times out after 5.5 seconds. These limits and cache are per instance. A failure preserves the manual assumption or the last successful location, with an explicit message. Direct provider response shape was checked against a public NASA POWER point. Automated tests use fixtures for determinism.

## Community scenario

Only roster members with signed consent and a deposit status are included. A household's allocation is capped by annual demand divided by effective specific yield and its available upfront budget divided by net cost per kWp. Total allocation is capped by roof, aggregate participant limits, and project budget. Each allocation is the smaller of its household cap and a common scale times its weight. Equal allocation gives each participant weight one. Demand allocation weights households by annual demand. This continuous scenario may leave roof area unused and does not optimise discrete equipment, lending, subscriptions or profitability.

Household upfront cost is allocated kWp times the entered net cost per kWp. Estimated gross annual bill savings use allocated annual generation times the entered tariff, capped by demand through the allocation rule. Maintenance, financing, unverified subsidies and export compensation are excluded. These outputs are indicative and cannot replace a site survey, tariff check or engineering review.

## Review verification

The 12 targeted Phase 2 tests cover zero capacity, near-zero interest and invalid loan terms, full financing and partial-year debt, zero-upfront operating deficits, negative returns and non-conventional IRR, constrained allocation across uneven households and small budgets, and NASA lookup validation and fallback. The full repository checks run on draft PR #2.
