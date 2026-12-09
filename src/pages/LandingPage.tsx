import {
  ArrowDown, ArrowDownRight, ArrowRight, ChartNoAxesCombined, ClipboardList, FileScan,
  MapPin, PanelsTopLeft, ShieldCheck, Sparkles, Sun, UsersRound, Wrench
} from 'lucide-react';
import { SolarisBrand } from '../components/common/SolarisBrand';
import { useApp } from '../context/AppContext';

const audiences = [
  { title: 'Independent homes', detail: 'Compare roof capacity, expected generation and ownership costs.', route: '/assessment', action: 'Assess your roof' },
  { title: 'Housing societies and RWAs', detail: 'Compare shared capacity and household contributions under different allocation rules.', route: '/community-simulator', action: 'Compare community shares' },
  { title: 'Businesses and MSMEs', detail: 'Model costs with your site demand and review the relevant planning pathway.', route: '/regulations', action: 'Review regulatory options' }
];

const questions = [
  { title: 'How do private and shared systems differ?', detail: 'A rooftop assessment sizes one installation. The community simulator compares how a shared project might distribute capacity and costs across households.' },
  { title: 'Can an estimate confirm subsidy or net-metering approval?', detail: 'Subsidy eligibility and metering approval depend on the applicable scheme, local utility and actual site. Use the regulatory checklist to prepare for those checks.' },
  { title: 'How can I follow a project after the assessment?', detail: 'The account workspace tracks saved assessments, enquiries, quotations, installation and maintenance when the service is available.' }
];

const steps = [
  { title: 'Enter your details', description: 'Start with monthly electricity use, available roof area and sanctioned load.' },
  { title: 'Assess the roof', description: 'Estimate system size and generation, and see which site constraint limits capacity.' },
  { title: 'Compare the finances', description: 'Compare upfront cost, financing and estimated cash flow under different assumptions.' },
  { title: 'Plan the project', description: 'Save the assessment and track the enquiry, quotation, installation and maintenance.' }
];

const features = [
  { icon: PanelsTopLeft, title: 'Rooftop feasibility', detail: 'Size a system around the roof, its sanctioned load and electricity demand.' },
  { icon: MapPin, title: 'Solar resource', detail: 'Use NASA POWER horizontal irradiance as a planning input alongside explicit local assumptions.' },
  { icon: ChartNoAxesCombined, title: 'Financial modelling', detail: 'Explore EMI, payback, NPV, IRR and year-by-year cash flow.' },
  { icon: UsersRound, title: 'Community solar', detail: 'Compare equal and demand-weighted allocation within roof and budget limits.' },
  { icon: FileScan, title: 'Electricity-bill review', detail: 'Read supported bills on your device, check the extracted values, then apply them.' },
  { icon: Sparkles, title: 'Solar assistant', detail: 'Get an explanation of the estimates, assumptions and limitations that affect the result.' },
  { icon: ClipboardList, title: 'Enquiries and quotations', detail: 'Follow an enquiry from assessment to an approved quote with a clear revision history.' },
  { icon: Wrench, title: 'Installation and service', detail: 'Track installation milestones, deadlines and service requests in the workspace.' }
];

function jumpTo(id: string) {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: 'start' });
}

export function LandingPage() {
  const { navigateTo, isAuthenticated, capabilities } = useApp();
  return <div className="sol-landing">
    <button className="sol-skip" onClick={() => jumpTo('solar-introduction')}>Skip to content</button>
    <header className="sol-public-header">
      <div className="sol-wrap sol-public-nav">
        <SolarisBrand />
        <nav aria-label="Product navigation" className="sol-product-nav">
          <button type="button" onClick={() => jumpTo('solutions')}>Solutions</button>
          <button type="button" onClick={() => jumpTo('solar-method')}>How it works</button>
          <button type="button" onClick={() => jumpTo('solar-capabilities')}>Features</button>
          <button type="button" onClick={() => jumpTo('compare')}>Compare</button>
        </nav>
        <button type="button" className="sol-button sol-button-outline sol-public-signin" onClick={() => navigateTo(isAuthenticated ? '/dashboard' : '/login')}>
          {isAuthenticated ? 'Workspace' : 'Sign in'} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </header>

    <section className="sol-wrap sol-hero sol-reveal" id="solar-introduction" tabIndex={-1} aria-labelledby="solar-title">
      <div className="sol-hero-copy">
        <p className="sol-kicker"><span /> Rooftop &amp; community solar planning</p>
        <h1 id="solar-title">A clearer path <em>to solar.</em></h1>
        <p className="sol-hero-lead">Find out what your roof can support, what your system could cost, and how the numbers change before you commit.</p>
        <div className="sol-hero-actions">
          <button className="sol-button sol-button-primary" onClick={() => navigateTo('/assessment')}>
            Explore Solar Feasibility <ArrowRight size={18} aria-hidden="true" />
          </button>
          <button className="sol-button sol-button-quiet" onClick={() => navigateTo('/community-simulator')}>
            Community Solar Simulator <ArrowRight size={17} aria-hidden="true" />
          </button>
          <button className="sol-button sol-button-quiet" onClick={() => jumpTo('solar-method')}>
            Learn How It Works <ArrowDown size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      <figure className="sol-hero-figure">
        <img src="/solaris-rooftop.webp" width="1350" height="900" fetchPriority="high" decoding="async" alt="Illustrative rooftop solar panels on a residential building in Delhi NCR" />
        <figcaption><Sun size={19} aria-hidden="true" /><span>Rooftop solar <small>Illustrative site</small></span></figcaption>
      </figure>
    </section>

    <section className="sol-public-section sol-method" id="solutions" tabIndex={-1} aria-labelledby="solutions-title">
      <div className="sol-wrap">
        <div className="sol-section-heading"><h2 id="solutions-title">Find the right solar pathway.</h2></div>
        <div className="grid gap-4 md:grid-cols-3">
          {audiences.map(audience => <article key={audience.title} className="sol-feature">
            <h3>{audience.title}</h3><p>{audience.detail}</p>
            <button type="button" className="sol-text-button" onClick={() => navigateTo(audience.route)}>{audience.action}</button>
          </article>)}
        </div>
      </div>
    </section>

    <section className="sol-public-section sol-method" id="solar-method" tabIndex={-1} aria-labelledby="method-title">
      <div className="sol-wrap">
        <div className="sol-section-heading">
          <p className="sol-kicker"><span /> How it works</p>
          <h2 id="method-title">From roof to project plan.</h2>
        </div>
        <ol className="sol-steps">
          {steps.map((step, index) => <li key={step.title}>
            <span className="sol-step-index" aria-hidden="true">0{index + 1}</span>
            <h3>{step.title}</h3><p>{step.description}</p>
          </li>)}
        </ol>
      </div>
    </section>

    <section className="sol-public-section" id="solar-capabilities" tabIndex={-1} aria-labelledby="capabilities-title">
      <div className="sol-wrap">
        <div className="sol-section-heading">
          <p className="sol-kicker"><span /> Platform capabilities</p>
          <h2 id="capabilities-title">Plan a rooftop or shared solar system.</h2>
          <p>{capabilities.workspace
            ? 'Explore a system in the public calculator, or sign in to use your workspace.'
            : 'The calculators are available now. The account workspace requires a separate service connection.'}</p>
        </div>
        <div className="sol-feature-grid">
          {features.map(({ icon: Icon, title, detail }) => <article key={title} className="sol-feature">
            <span className="sol-feature-icon"><Icon size={22} strokeWidth={1.65} aria-hidden="true" /></span>
            <h3>{title}</h3><p>{detail}</p>
          </article>)}
        </div>
      </div>
    </section>

    <section className="sol-public-section sol-method" id="compare" tabIndex={-1} aria-labelledby="compare-title">
      <div className="sol-wrap">
        <div className="sol-section-heading"><h2 id="compare-title">Compare ways to go solar.</h2></div>
        <div className="grid gap-4 md:grid-cols-3">
          <article className="sol-feature"><h3>Own your system</h3><p>Compare an upfront purchase and a loan using the rooftop financial projection.</p></article>
          <article className="sol-feature"><h3>Share a community system</h3><p>Compare how participants could divide generation, costs and estimated savings.</p></article>
          <article className="sol-feature"><h3>Assess a developer proposal</h3><p>Use the estimated generation and tariff as inputs when reviewing a developer-owned RESCO offer. Contract terms determine the actual cost.</p></article>
        </div>
      </div>
    </section>

    <section className="sol-public-section" id="impact" tabIndex={-1} aria-labelledby="impact-title">
      <div className="sol-wrap">
        <div className="sol-section-heading"><h2 id="impact-title">Estimate the impact for your site.</h2>
          <p>Compare projected generation and electricity savings before requesting a survey. The estimate uses the site details and assumptions you enter.</p>
        </div>
        <button type="button" className="sol-button sol-button-outline" onClick={() => navigateTo('/assessment')}>Estimate site impact</button>
      </div>
    </section>

    <section className="sol-public-section sol-transparency" id="solar-assumptions" tabIndex={-1} aria-labelledby="assumptions-title">
      <div className="sol-wrap sol-transparency-grid">
        <div>
          <p className="sol-kicker"><span /> Method &amp; privacy</p>
          <h2 id="assumptions-title">See what goes into the estimate.</h2>
          <button className="sol-button sol-button-gold" onClick={() => navigateTo('/assessment')}>Open the calculator <ArrowDownRight size={18} aria-hidden="true" /></button>
        </div>
        <div className="sol-method-notes">
          <article><h3><ChartNoAxesCombined size={20} aria-hidden="true" /> Reproducible calculations</h3><p>The same inputs produce the same calculations. Savings, payback and generation are estimates based on the assumptions shown.</p></article>
          <article><h3><Sun size={20} aria-hidden="true" /> Site conditions matter</h3><p>Satellite irradiance reflects a gridded horizontal estimate. Roof tilt, orientation, shade and structural suitability require site verification.</p></article>
          <article><h3><ShieldCheck size={20} aria-hidden="true" /> Bill processing stays local</h3><p>Raw bill files stay in the browser. Review and correct any extracted values before you apply them.</p></article>
        </div>
      </div>
    </section>

    <section className="sol-public-section" id="faq" tabIndex={-1} aria-labelledby="faq-title">
      <div className="sol-wrap">
        <div className="sol-section-heading"><h2 id="faq-title">Common questions</h2></div>
        <div className="grid gap-3">
          {questions.map(question => <details key={question.title} className="sol-feature">
            <summary className="cursor-pointer font-semibold">{question.title}</summary>
            <p>{question.detail}</p>
          </details>)}
        </div>
      </div>
    </section>

    <footer className="sol-footer">
      <div className="sol-wrap sol-footer-grid">
        <div><SolarisBrand /><p>A solar planning collaboration with Dheera Green Infra.</p></div>
        <nav aria-label="Footer navigation">
          <button onClick={() => navigateTo('/assessment')}>Solar calculator</button>
          <button onClick={() => navigateTo('/community-simulator')}>Community solar simulator</button>
          <button onClick={() => navigateTo('/regulations')}>Regulatory checker</button>
          <button onClick={() => jumpTo('compare')}>Compare options</button>
          <button onClick={() => jumpTo('faq')}>Common questions</button>
          <a href="https://github.com/KARTIK-githubs/Solaris----Dheera-Green-Infra#readme">Project documentation</a>
        </nav>
        <p className="sol-footer-credit">Original Solaris engine by Aryan Das, Ayush Bhatt and Priyal Choudhary. Adapted by Kartik Aggarwal during his internship with Dheera Green Infra.</p>
      </div>
    </footer>
  </div>;
}
