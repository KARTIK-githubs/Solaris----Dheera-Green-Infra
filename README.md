
# Solaris

A full-stack solar feasibility and management application adapted and extended during my internship at Dheera Green Infra, Delhi.

Solaris provides rooftop and community solar assessments, financial projections, electricity bill analysis and customer-to-installation management workflows.

**Live Demo:** [Solaris](https://solaris-dheera-green-infra.vercel.app/#/assessment)

## About the Project

Installing a solar power system involves several decisions, including system capacity, available rooftop space, electricity consumption, installation costs, subsidies and financing.

Solaris brings these factors together in a single application. It helps users estimate suitable solar system configurations, understand potential electricity savings and compare financial scenarios before proceeding with an installation.

The application also includes customer, employee and administrator workspaces for managing enquiries, quotations, installation progress and maintenance requests.

## Screenshots

### Landing Page

![Solaris Landing Page](solaris-local-landing.webp)

### Rooftop Solar Assessment

![Solaris Assessment](solaris-local-assessment.webp)

Screenshots were captured from the local application using illustrative inputs.

## Features

### Rooftop Solar Planning

- Solar system capacity estimation.
- Rooftop area and electricity consumption analysis.
- Estimated annual electricity generation.
- Installation cost and subsidy calculations.
- Electricity bill savings projections.
- Solar investment payback estimation.
- Location-based solar resource data through NASA POWER.

### Financial Analysis

- Upfront investment estimation.
- Loan and EMI calculations.
- Long-term cash flow projections.
- Net Present Value (NPV).
- Internal Rate of Return (IRR).
- Comparison of financial scenarios.

### Community Solar

- Solar planning for residential societies and shared rooftops.
- Capacity and budget-based system sizing.
- Equal and demand-weighted electricity allocation.
- Household-level financial projections.
- Shared solar feasibility assessment.

### Electricity Bill Analysis

- Electricity bill image upload.
- Text extraction using Tesseract.js.
- Text-based PDF extraction using PDF.js.
- Manual review and correction of extracted information.
- Application of confirmed bill details to solar assessments.

Bill processing takes place directly in the browser without sending uploaded bills to an external OCR service.

### Business Workflows

- Customer registration and authentication.
- Role-based customer, employee and administrator workspaces.
- Customer enquiries and assessment management.
- Quotation creation and revision.
- Employee assignment.
- Installation milestone tracking.
- Maintenance and support requests.
- Activity and audit history.

These workflows require a configured backend and database and are not enabled in the hosted portfolio demo.

## How It Works

The user begins by entering electricity consumption, rooftop details, location and financial preferences.

The solar calculation engine uses these inputs to estimate a suitable system capacity and potential electricity generation.

The financial engine then evaluates installation costs, subsidy assumptions, electricity savings and financing options.

Users can review the estimated results and compare different scenarios before making a decision.

```mermaid
flowchart TD
    A["User Inputs"] --> B["Solar Feasibility Engine"]
    B --> C["System Capacity and Generation"]
    C --> D["Financial Analysis"]
    D --> E["Cost and Savings Estimates"]
    E --> F["Payback and Cash Flow"]
    F --> G["Assessment Results"]
    G --> H["Customer Enquiry"]
    H --> I["Quotation and Installation"]
```

The enquiry and installation stages are available through authenticated workspaces.

## Solar Calculation Engine

Solaris uses deterministic calculations rather than relying on generative AI for numerical results.

The calculation engine considers factors such as:

- Monthly electricity consumption.
- Available rooftop area.
- Solar irradiation.
- System capacity constraints.
- Electricity tariff assumptions.
- Installation and maintenance costs.
- Subsidy and financing assumptions.

NASA POWER data can be used to obtain location-based solar irradiation estimates. The application also supports fallback inputs when external solar resource data is unavailable.

The financial calculations help users understand the estimated costs and returns associated with a solar installation.

Actual generation and savings depend on site conditions, equipment efficiency, shading, electricity tariffs and other external factors.

## AI and Advisory

Solaris includes an advisory component that explains assessment results using calculated values and predefined rules.

An optional server-side Groq integration is implemented for protected workflows. The core application does not depend on an AI API to perform solar or financial calculations.

This keeps numerical results consistent and allows the planning tools to function without an external AI service.

## System Architecture

```mermaid
flowchart TD
    A["React Frontend"] --> B["Solar and Financial Engines"]
    A --> C["Browser-local OCR"]
    B --> D["NASA POWER"]
    A --> E["Express API"]
    E --> F["Authentication and Authorization"]
    F --> G["Business Workflows"]
    G --> H["MongoDB"]
    E --> I["Optional Groq Integration"]
```

The planning tools run without requiring an account or database connection in portfolio mode.

The Express backend handles authentication, authorization and persistent business workflows when the authenticated application is enabled.

## Tech Stack

| Component | Technology |
|---|---|
| Frontend | React 19, TypeScript |
| Styling | Tailwind CSS |
| Build Tool | Vite |
| Backend | Node.js, Express |
| Database | MongoDB, Mongoose |
| Image OCR | Tesseract.js |
| PDF Processing | PDF.js |
| Solar Resource Data | NASA POWER |
| Advisory | Rule-based logic, optional Groq |
| Testing | Node.js test runner |
| Deployment | Vercel |

## Running Locally

### Prerequisites

- Node.js 24
- npm
- Git
- MongoDB for authenticated workflows

### Installation

Clone the repository:

```bash
git clone https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra.git
cd Solaris----Dheera-Green-Infra
```

Install dependencies:

```bash
npm ci --legacy-peer-deps
```

Create a local environment file.

For Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

For Linux or macOS:

```bash
cp .env.example .env
```

Configure the required environment variables using `.env.example` as a reference.

MongoDB is required for account storage and persistent business workflows. The optional Groq API key is not required for rule-based advisory features.

Start the frontend and backend:

```bash
npm run dev:all
```

Default local addresses:

- Frontend: http://localhost:3000
- Backend: http://localhost:5000

Keep API keys, database credentials and other secrets out of version control.

## Testing

Run the calculator, bill extraction and advisory tests:

```bash
npm test
```

Run TypeScript checks:

```bash
npm run lint
```

Run the complete test suite:

```bash
npm run test:all
```

The backend and API test suites require a disposable local MongoDB instance.

Create a production build:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Project Structure

```text
Solaris/
├── src/                 # Frontend and calculation logic
│   ├── tests/           # Calculator and advisory tests
│   └── ...
├── server/              # Express backend
│   ├── tests/           # Backend and API tests
│   ├── seed/            # Demonstration data
│   └── ...
├── docs/                # Technical documentation
├── .env.example         # Environment configuration
├── package.json
├── REVAMP_PROGRESS.md
└── README.md
```

## Hosted Demo

The hosted application currently runs in portfolio mode.

Available features include:

- Rooftop solar assessment.
- Solar generation and financial projections.
- Community solar allocation.
- Electricity bill extraction and review.
- Rule-based assessment explanations.

The demo supports illustrative inputs and does not require a customer account.

Assessment inputs and results are not permanently stored in portfolio mode.

Authenticated workspaces, saved assessments and persistent customer operations remain available for configured local and protected environments.

The hosted application may require Vercel deployment access.

## Documentation

Additional technical documentation is available in the repository:

- [Authentication and Access Control](docs/phase-1.md)
- [Solar and Financial Calculations](docs/phase-2.md)
- [OCR and Advisory](docs/phase-3.md)
- [Business Workflows](docs/phase-4.md)
- [User Interface and Accessibility](docs/phase-5.md)
- [Deployment and Release](docs/phase-6.md)
- [Development Progress](REVAMP_PROGRESS.md)

## Limitations

Solaris is a solar planning and decision-support application, not a substitute for a professional site survey or engineering assessment.

- Solar generation depends on roof orientation, shading and local weather conditions.
- Electricity tariffs and subsidy assumptions require independent verification.
- Financial projections are estimates and do not guarantee investment returns.
- Community solar arrangements depend on applicable utility and regulatory requirements.
- OCR results require user review before being applied to calculations.
- Scanned PDFs may require image upload or manual entry.
- Hosted database persistence and live AI integration have not been fully verified.

Production customer onboarding remains disabled in the portfolio deployment.

## Future Improvements

- More detailed roof orientation and shading analysis.
- Updated regional tariff and subsidy datasets.
- Integration with verified installation and equipment pricing.
- Improved account recovery and email verification.
- Secure document storage for authenticated customers.
- Further validation using real installation data.

## Sustainability

The project aligns with the following United Nations Sustainable Development Goals:

- SDG 7 — Affordable and Clean Energy
- SDG 11 — Sustainable Cities and Communities
- SDG 13 — Climate Action

## Project Background

Solaris was adapted and extended during my internship at Dheera Green Infra, Delhi.

The internship work focused on solar feasibility analysis, financial modelling, full-stack application development, electricity bill processing and business workflow management.

The original project contributions are preserved in the repository history.
