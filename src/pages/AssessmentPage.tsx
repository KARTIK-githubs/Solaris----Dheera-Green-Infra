import { ArrowRight, Download, DraftingCompass, Gauge, PanelsTopLeft, PlugZap, RefreshCw, Save, ShieldCheck, Sun, Workflow } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { BillReviewPanel } from './BillReview';
import type { BillInputs } from '../utils/billExtraction';
import { RooftopScenario } from './PhaseTwoScenario';
import { useApp } from '../context/AppContext';
import { calculateSolarFeasibility, ENGINEERING_ASSUMPTIONS, SOLAR_METRICS } from '../utils/solarCalculations';
import { ConstraintDiagram } from '../components/common/ConstraintDiagram';
import { AlertBanner } from '../components/common/AlertBanner';
import { ReportExportModal } from '../components/common/ReportExportModal';
import { apiClient, type SavedAssessment } from '../services/apiClient';

const steps = ['Property Details', 'Electricity Usage', 'Roof & Load', 'Solar Potential', 'Financial Analysis', 'Results'] as const;

function inputError(value: string, max: number) {
  if (!value.trim()) return 'Enter a value to continue.';
  if (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > max) {
    return 'Enter a value between 0 and ' + max.toLocaleString('en-IN') + '.';
  }
  return '';
}

function AssessmentField({ id, label, value, max, change, hints, presets }: {
  id: string; label: string; value: string; max: number; change: (value: string) => void;
  hints: string; presets?: readonly number[];
}) {
  const error = inputError(value, max);
  return <div className="sol-panel space-y-2">
    <label className="sol-field-label" htmlFor={id}>{label}</label>
    <input id={id} className="sol-field" type="number" inputMode="decimal" step="any" min={0} max={max}
      value={value} onChange={event => change(event.currentTarget.value)}
      aria-invalid={Boolean(error)} aria-describedby={id + '-hint' + (error ? ' ' + id + '-error' : '')} />
    <p className="text-sm text-[var(--sol-muted)]" id={id + '-hint'}>{hints}</p>
    {error && <p className="sol-form-error" id={id + '-error'} role="alert">{error}</p>}
    {presets && <div className="flex flex-wrap gap-2" aria-label={label + ' examples'}>
      {presets.map(example => <button type="button" className="sol-button sol-button-outline" key={example}
        aria-pressed={Number(value) === example} onClick={() => change(String(example))}>{example.toLocaleString('en-IN')}</button>)}
    </div>}
  </div>;
}

export const AssessmentPage: React.FC = () => {
  const { currentUser, updateCurrentUser, navigateTo, isAuthenticated, capabilities } = useApp();

  const [billAmount, setBillAmount] = useState<number>(currentUser.monthlyBillInr ?? 6850);
  const [terraceArea, setTerraceArea] = useState<number>(currentUser.terraceAreaSqFt ?? 650);
  const [sanctionedLoad, setSanctionedLoad] = useState<number>(currentUser.sanctionedLoadKw ?? 5.0);
  const [billInput, setBillInput] = useState(String(billAmount));
  const [roofInput, setRoofInput] = useState(String(terraceArea));
  const [loadInput, setLoadInput] = useState(String(sanctionedLoad));
  const [step, setStep] = useState(0);
  const [scenarioError, setScenarioError] = useState('');
  const [resourceError, setResourceError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [confirmedBill, setConfirmedBill] = useState<BillInputs | null>(null);
  const [sampleVersion, setSampleVersion] = useState(0);

  // Persistence State
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [lastSavedId, setLastSavedId] = useState<string | null>(null);
  const [history, setHistory] = useState<SavedAssessment[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    setLoadingHistory(true);
    setHistoryError(null);
    void apiClient.getAssessments().then(result => {
      if (!active) return;
      if (result.success && result.data) setHistory(result.data);
      else setHistoryError(result.error || 'Could not load your saved assessments.');
      setLoadingHistory(false);
    });
    return () => { active = false; };
  }, [isAuthenticated, lastSavedId]);

  // Deterministic calculation result based on real-time inputs
  const calculation = calculateSolarFeasibility({
    monthlyBillInr: billAmount,
    monthlyConsumptionKwh: confirmedBill?.monthlyKwh,
    terraceAreaSqFt: terraceArea,
    sanctionedLoadKw: sanctionedLoad,
    isResidential: currentUser.tariffCategory === 'Domestic',
  });

  // Derived constraint limits for visual diagram
  const rooftopCapacityKw = terraceArea < ENGINEERING_ASSUMPTIONS.minimumFeasibleRooftopAreaSqFt
    ? 0
    : Math.max(0.5, Math.floor((terraceArea / ENGINEERING_ASSUMPTIONS.terraceAreaPerKwpSqFt) * 10) / 10);
  const sanctionedLoadCapKw = sanctionedLoad;
  const demandOffsetCapKw = Math.round(((calculation.monthlyConsumptionKwh * 12) / ENGINEERING_ASSUMPTIONS.effectiveAnnualYieldKwhPerKwp) * 10) / 10;

  const handleBillChange = (newVal: number) => {
    setBillAmount(newVal);
    updateCurrentUser({ monthlyBillInr: newVal });
    setSaveStatus('idle');
  };

  const handleTerraceChange = (newVal: number) => {
    setTerraceArea(newVal);
    updateCurrentUser({ terraceAreaSqFt: newVal });
    setSaveStatus('idle');
  };

  const handleLoadChange = (newVal: number) => {
    setSanctionedLoad(newVal);
    updateCurrentUser({ sanctionedLoadKw: newVal });
    setSaveStatus('idle');
  };

  const applyBill = (inputs: BillInputs) => {
    setConfirmedBill(inputs);
    setBillAmount(inputs.billInr);
    setBillInput(String(inputs.billInr));
    if (inputs.loadKw !== undefined) {
      setSanctionedLoad(inputs.loadKw);
      setLoadInput(String(inputs.loadKw));
    }
    setSaveStatus('idle');
    setSaveFeedback(null);
  };

  const handleSaveToDatabase = async () => {
    if (!isAuthenticated) {
      navigateTo('/login');
      return;
    }
    setSaveStatus('saving');
    setSaveFeedback(null);

    const payload = {
      monthlyBillInr: billAmount,
      monthlyConsumptionKwh: calculation.monthlyConsumptionKwh,
      terraceAreaSqFt: terraceArea,
      sanctionedLoadKw: sanctionedLoad,
      isResidential: currentUser.tariffCategory === 'Domestic',
      costPerKwInr: 50000,
    };

    const res = await apiClient.saveAssessment(payload);

    if (res.success && res.data) {
      setSaveStatus('saved');
      setLastSavedId(res.data._id);
      setSaveFeedback('Assessment saved to your account.');
    } else {
      setSaveStatus('error');
      setSaveFeedback(res.error || 'Failed to connect to backend server. Scenario preserved in active browser session.');
    }
  };

  useEffect(() => {
    if (moved.current) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [step]);

  function move(next: number) {
    moved.current = true;
    setStep(next);
  }

  function loadSampleRoof() {
    setConfirmedBill(null);
    setSaveStatus('idle');
    setSaveFeedback(null);
    setBillAmount(6850);
    setTerraceArea(720);
    setSanctionedLoad(5);
    setBillInput('6850');
    setRoofInput('720');
    setLoadInput('5');
    setScenarioError('');
    setResourceError('');
    updateCurrentUser({ discom: 'BRPL', tariffCategory: 'Domestic', monthlyBillInr: 6850, terraceAreaSqFt: 720, sanctionedLoadKw: 5 });
    setSampleVersion(version => version + 1);
    move(5);
  }

  const stepProblem = step === 1 ? inputError(billInput, 1e8)
    : step === 2 ? inputError(roofInput, 1e7) || inputError(loadInput, 1e4)
      : step === 3 ? resourceError : step === 4 ? scenarioError : '';

  return (
    <div className="sol-wrap sol-guide space-y-4 pb-8">
      <header className="sol-assessment-heading">
        <p className="sol-kicker"><span /> Rooftop planning</p>
        <h1>Rooftop Solar Feasibility Assessment</h1>
        <p>Plan your system from property details through generation, installation costs and financing.</p>
      </header>
      <nav className="sol-guide-progress" aria-label="Assessment progress">
        <ol>{steps.map((title, index) => <li key={title} aria-current={step === index ? 'step' : undefined}>
          <span aria-hidden="true">{index + 1}</span><span>{title}</span>
        </li>)}</ol>
      </nav>
      <header className="sol-panel">
        <p className="text-sm text-[var(--sol-muted)]">Step {step + 1} of {steps.length}</p>
        <h2 ref={heading} tabIndex={-1} className="sol-panel-title sol-step-heading">{steps[step]}</h2>
      </header>

      {!capabilities.workspace && step === 0 && <button type="button" className="sol-button sol-button-outline"
        onClick={loadSampleRoof}>Try a sample roof</button>}
      {step === 5 && sampleVersion > 0 && <section className="sol-panel">
        <p className="text-sm">Fictional Delhi roof: ₹6,850 monthly bill, 720 sq ft of usable roof and 5 kW sanctioned load.
          At those inputs, the 5 kW sanctioned load limits the design to 5 kWp. Use Previous to explore changes.</p>
      </section>}
      {step === 0 && <section className="sol-panel grid gap-4 sm:grid-cols-2">
        <label className="sol-field-label">Electricity provider
          <select className="sol-field mt-2" value={currentUser.discom} onChange={event =>
            updateCurrentUser({ discom: event.currentTarget.value as typeof currentUser.discom })}>
            <option value="BRPL">BSES Rajdhani (BRPL)</option><option value="BYPL">BSES Yamuna (BYPL)</option><option value="TPDDL">Tata Power Delhi (TPDDL)</option>
          </select>
        </label>
        <label className="sol-field-label">Tariff category
          <select className="sol-field mt-2" value={currentUser.tariffCategory} onChange={event =>
            updateCurrentUser({ tariffCategory: event.currentTarget.value as typeof currentUser.tariffCategory })}>
            <option>Domestic</option><option>Non-Domestic</option><option>Industrial</option>
          </select>
        </label>
        <p className="sm:col-span-2 text-sm text-[var(--sol-muted)]">Choose the connection for the property you are assessing. The standard model uses Delhi NCR assumptions.</p>
      </section>}

      <section className="space-y-3" hidden={step !== 1}>
        <BillReviewPanel onConfirm={applyBill} />
        <AssessmentField id="param-monthly-bill" label="Monthly electricity bill (₹)" value={billInput} max={1e8}
          change={value => { setBillInput(value); if (!inputError(value, 1e8)) handleBillChange(Number(value)); }}
          hints={confirmedBill ? 'Demand uses the confirmed bill consumption. You can compare a different demand in the financial scenario.'
            : 'The standard assessment estimates consumption using a blended ₹8.20/kWh when no bill consumption is confirmed.'}
          presets={[3500, 6850, 12000, 20000]} />
        <p className="text-sm text-[var(--sol-muted)]">Monthly demand used in the standard model: {calculation.monthlyConsumptionKwh.toLocaleString('en-IN')} kWh.</p>
      </section>

      {step === 2 && <section className="grid gap-3 sm:grid-cols-2">
        <AssessmentField id="param-terrace-area" label="Usable rooftop area (sq ft)" value={roofInput} max={1e7}
          change={value => { setRoofInput(value); if (!inputError(value, 1e7)) handleTerraceChange(Number(value)); }}
          hints="The standard rooftop estimate allows about 95 sq ft per kWp on a flat roof." presets={[150, 400, 650, 1200]} />
        <AssessmentField id="param-sanctioned-load" label="Sanctioned connected load (kW)" value={loadInput} max={1e4}
          change={value => { setLoadInput(value); if (!inputError(value, 1e4)) handleLoadChange(Number(value)); }}
          hints="Use the connected load shown on your electricity bill." presets={[3, 5, 7, 10]} />
      </section>}

      {step === 3 && <section className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-3">
          <ConstraintDiagram
            rooftopCapacityKw={rooftopCapacityKw}
            sanctionedLoadCapKw={sanctionedLoadCapKw}
            demandOffsetCapKw={demandOffsetCapKw}
            recommendedCapacityKw={calculation.recommendedCapacityKw}
            limitingFactor={calculation.limitingFactor || 'energy_demand'}
            isViable={calculation.isViable}
          />

          {calculation.feasibilityNotes && calculation.feasibilityNotes.length > 0 && (
            <AlertBanner
              variant={!calculation.isViable ? 'error' : calculation.limitingFactor === 'roof' || calculation.limitingFactor === 'sanctioned_load' ? 'warning' : 'info'}
              code={!calculation.isViable ? '[SPACE DEFICIT]' : calculation.limitingFactor === 'roof' ? '[ROOF BOTTLENECK]' : calculation.limitingFactor === 'sanctioned_load' ? '[SANCTIONED LOAD LIMIT]' : '[SIZING SUMMARY]'}
            >
              {calculation.feasibilityNotes[0]}
            </AlertBanner>
          )}

        </div>
        <div className="sol-panel space-y-2">
          <h3 className="font-bold">Standard model assumptions</h3>
          <p className="text-sm">The standard result uses a fixed Delhi NCR yield of 1,334.8 kWh per kWp per year after derating. The optional resource input below changes the financial scenario.</p>
        </div>
      </section>}

      <RooftopScenario key={sampleVersion} view={step === 3 ? 'resource' : step === 4 ? 'inputs' : step === 5 ? 'results' : 'hidden'}
        monthlyKwh={calculation.monthlyConsumptionKwh} roofSqFt={terraceArea} loadLimitKw={sanctionedLoad}
        confirmedTariff={confirmedBill?.tariffInr} onValidationChange={setScenarioError} onResourceValidationChange={setResourceError} />

      <section className="space-y-4" hidden={step !== 5}>
          {/* Persistence Action Box */}
          {capabilities.workspace ? <div className="p-3 bg-[#FBFBF9] border border-[#CBD2CA] rounded-lg space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-headline font-bold text-[#1A2421] uppercase tracking-wider">
                Save the assessment
              </span>
              <span className="text-[10px] font-mono text-[#606D69]">Standard model</span>
            </div>

            <button
              type="button"
              onClick={handleSaveToDatabase}
              disabled={saveStatus === 'saving'}
              className="w-full h-9 bg-[#0F2D24] hover:bg-[#163A2F] text-white rounded font-headline text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <span className="text-[16px]">{saveStatus === 'saving' ? <RefreshCw size={16} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /> : <Save size={16} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" />}</span>
              <span>
                {saveStatus === 'saving' ? 'Saving…' : isAuthenticated ? 'Save assessment' : 'Sign in to save assessments'}
              </span>
            </button>

            {saveFeedback && (
              <div role={saveStatus === 'error' ? 'alert' : 'status'}
                className={`text-[11px] p-2 rounded border font-mono ${
                  saveStatus === 'saved'
                    ? 'bg-[#E1EBE6] text-[#0F2D24] border-[#0F2D24]/20'
                    : 'bg-[#FFF0F0] text-[#5C000B] border-[#BA1A1A]/30'
                }`}
              >
                {saveFeedback}
                {lastSavedId && saveStatus === 'saved' && (
                  <span className="block text-[10px] text-[#606D69] mt-0.5">
                    Record ID: {lastSavedId}
                  </span>
                )}
              </div>
            )}
          </div> : <p className="text-sm sol-panel">Portfolio demo. These results stay in this tab and reset when you reload.</p>}
      {isAuthenticated && (
        <section className="rounded-lg border border-[#CBD2CA] bg-white p-4" aria-label="Saved assessments">
          <h2 className="font-semibold">Saved assessments</h2>
          <p className="text-xs">Generation and savings are estimates based on the inputs saved with each assessment.</p>
          {loadingHistory ? <p role="status" className="text-xs">Loading saved assessments…</p>
            : historyError ? <p role="alert" className="text-xs text-red-800">{historyError}</p>
              : history.length === 0 ? <p className="text-xs">You have no saved assessments yet.</p>
                : <ul className="mt-2 divide-y divide-[#CBD2CA]">
                  {history.map(item => (
                    <li className="py-2 text-xs" key={item._id}>
                      {new Date(item.createdAt).toLocaleDateString('en-IN')} · {item.recommendedCapacityKw} kWp ·
                      {' '}{item.estAnnualGenerationKwh.toLocaleString('en-IN')} kWh/year
                    </li>
                  ))}
                </ul>}
        </section>
      )}

      <details className="sol-disclosure space-y-4">
        <summary className="cursor-pointer font-semibold">Standard Delhi NCR estimate</summary>
        <p className="text-sm">Uses your roof, sanctioned load and electricity usage with a fixed annual yield of
          {' '}{ENGINEERING_ASSUMPTIONS.effectiveAnnualYieldKwhPerKwp.toLocaleString('en-IN')} kWh per kWp and an illustrative
          subsidy assumption. Use the configured estimate above for the subsidy and generation assumptions you entered.</p>
      <div className="sol-work-heading space-y-4">
        
        {/* Top Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-[#D9822B] text-[22px]"><PanelsTopLeft size={22} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#A3D0C4]">
              Standard system sizing
            </span>
          </div>
          <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border ${
            !calculation.isViable
              ? 'bg-[#FFDAD6] text-[#93000A] border-[#FFDAD6]'
              : calculation.limitingFactor === 'roof'
              ? 'bg-[#FFDEA7] text-[#422000] border-[#D9822B]'
              : 'bg-[#E1EBE6] text-[#0F2D24] border-[#CBD8D2]'
          }`}>
            {!calculation.isViable ? 'SPACE CONSTRAINED' : calculation.limitingFactor === 'roof' ? 'ROOF CONSTRAINED' : calculation.limitingFactor === 'sanctioned_load' ? 'LOAD CONSTRAINED' : 'OPTIMAL SYSTEM SIZING'}
          </span>
        </div>

        {/* Primary Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-1">
          <div>
            <span className="text-[11px] font-mono text-[#A3D0C4] block">Recommended Sizing</span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="font-headline text-3xl sm:text-4xl font-bold tracking-tight text-white font-mono tabular-nums">
                {calculation.recommendedCapacityKw.toFixed(1)}
              </span>
              <span className="text-xs font-mono text-[#A3D0C4]">kWp</span>
            </div>
          </div>

          <div>
            <span className="text-[11px] font-mono text-[#A3D0C4] block">Modelled Annual Yield</span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="font-headline text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">
                {calculation.estAnnualGenerationKwh.toLocaleString('en-IN')}
              </span>
              <span className="text-xs font-mono text-[#A3D0C4]">kWh/yr</span>
            </div>
            <span className="text-[10px] text-[#A3D0C4]/70 block font-mono">
              ~{calculation.estMonthlyGenerationKwh.toLocaleString('en-IN')} kWh/mo
            </span>
          </div>

          <div>
            <span className="text-[11px] font-mono text-[#A3D0C4] block">Net Capital Outlay</span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="font-headline text-2xl sm:text-3xl font-bold text-[#FFDEA7] font-mono tabular-nums">
                ₹{calculation.netInstallationCostInr.toLocaleString('en-IN')}
              </span>
            </div>
            <span className="text-[10px] text-[#A3D0C4]/70 block font-mono">
              Gross: ₹{calculation.grossInstallationCostInr.toLocaleString('en-IN')}
            </span>
          </div>

          <div>
            <span className="text-[11px] font-mono text-[#A3D0C4] block">Payback &amp; Return</span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="font-headline text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">
                {calculation.paybackYears}
              </span>
              <span className="text-xs font-mono text-[#A3D0C4]">Years</span>
            </div>
            <span className="text-[10px] text-[#FFDEA7] block font-mono">
              ROI ~{calculation.annualRoiPercentage}% p.a.
            </span>
          </div>
        </div>

        {/* Physical Utilization & Savings Sub-bar */}
        <div className="p-3 bg-[#163A2F] rounded border border-white/5 space-y-2">
          <div className="flex justify-between text-xs font-mono text-[#A3D0C4]">
            <span>Terrace Area Required: <strong className="text-white">{calculation.roofAreaRequiredSqFt} sq.ft</strong> ({calculation.roofSpaceUtilisationPercentage}% of available {terraceArea} sq.ft)</span>
            <span className="text-[#FFDEA7]">Monthly Tariff Offset: ~₹{calculation.monthlySavingsInr.toLocaleString('en-IN')}/mo</span>
          </div>
          <div className="w-full bg-[#0F2D24] h-2 rounded overflow-hidden">
            <div
              className="bg-[#D9822B] h-full rounded transition-all duration-300"
              style={{ width: `${Math.min(100, calculation.roofSpaceUtilisationPercentage)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-[#A3D0C4]">
            <span>DERC Modelled Avoided Carbon: ~{calculation.co2OffsetTonsPerYear} Metric Tons CO₂ / year</span>
            <span>Illustrative subsidy applied: ₹{calculation.subsidyInr.toLocaleString('en-IN')}</span>
          </div>
        </div>

      </div>

      {/* Comparative Financing Models Matrix */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2 items-center justify-between border-b border-[#CBD2CA] pb-2">
          <h2 className="font-headline text-sm font-bold text-[#1A2421] uppercase tracking-wider flex items-center gap-1.5">
            <span className="text-[18px] text-[#0F2D24]"><Workflow size={18} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            Solar Deployment Pathways Comparison
          </h2>
          <span className="text-[11px] font-mono text-[#606D69]">3 Models Evaluated</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          
          {/* Model 1: Rooftop CAPEX */}
          <div className="bg-[#FBFBF9] border border-[#CBD2CA] rounded-lg p-3.5 space-y-2.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#E1EBE6] text-[#0F2D24] border border-[#CBD8D2]">
                  DIRECT OWNERSHIP
                </span>
                <span className="text-[10px] font-mono text-[#606D69]">100% Offset</span>
              </div>
              <h3 className="font-headline text-sm font-bold text-[#1A2421] mt-2">
                1. Individual Rooftop CAPEX
              </h3>
              <p className="text-[11px] text-[#606D69] mt-0.5">
                Upfront purchase of rooftop solar plant with full ownership, PM Surya Ghar subsidy, and maximum tariff savings.
              </p>
            </div>

            <div className="p-2.5 bg-[#F4F5F0] rounded border border-[#CBD2CA] space-y-1 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-[#606D69]">Net Capital:</span>
                <span className="font-bold text-[#1A2421]">₹{calculation.netInstallationCostInr.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#606D69]">Monthly Gain:</span>
                <span className="font-bold text-[#0F2D24]">₹{calculation.monthlySavingsInr.toLocaleString('en-IN')}/mo</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#606D69]">Subsidy Credit:</span>
                <span className="font-bold text-[#D9822B]">₹{calculation.subsidyInr.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          {/* Model 2: RESCO / PPA */}
          <div className="bg-[#FBFBF9] border border-[#CBD2CA] rounded-lg p-3.5 space-y-2.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#ECEEE8] text-[#374340] border border-[#CBD2CA]">
                  DEVELOPER PPA
                </span>
                <span className="text-[10px] font-mono text-[#606D69]">Zero Capex</span>
              </div>
              <h3 className="font-headline text-sm font-bold text-[#1A2421] mt-2">
                2. RESCO / Developer Model
              </h3>
              <p className="text-[11px] text-[#606D69] mt-0.5">
                Third-party developer installs and maintains the plant at zero upfront cost. Consumer purchases power at a fixed PPA rate.
              </p>
            </div>

            <div className="p-2.5 bg-[#F4F5F0] rounded border border-[#CBD2CA] space-y-1 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-[#606D69]">Net Capital:</span>
                <span className="font-bold text-[#1A2421]">₹0 Upfront</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#606D69]">Solar Tariff:</span>
                <span className="font-bold text-[#1A2421]">₹4.50 / kWh</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#606D69]">Est. Monthly Gain:</span>
                <span className="font-bold text-[#0F2D24]">~₹1,850/mo</span>
              </div>
            </div>
          </div>

          {/* Model 3: VNM Community Solar */}
          <div className="bg-[#FBFBF9] border border-[#CBD2CA] rounded-lg p-3.5 space-y-2.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#FFDEA7] text-[#422000] border border-[#D9822B]/40">
                  VIRTUAL NET METERING
                </span>
                <span className="text-[10px] font-mono text-[#606D69]">Multi-Unit</span>
              </div>
              <h3 className="font-headline text-sm font-bold text-[#1A2421] mt-2">
                3. Shared Community Solar (VNM)
              </h3>
              <p className="text-[11px] text-[#606D69] mt-0.5">
                Ideal for apartment owners with constrained or shared terraces. Shared rooftop solar array with pro-rata DISCOM credit off-site.
              </p>
            </div>

            <div className="p-2.5 bg-[#F4F5F0] rounded border border-[#CBD2CA] space-y-1 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-[#606D69]">Target Share:</span>
                <span className="font-bold text-[#1A2421]">1.5 - 2.5 kWp</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#606D69]">Estimated Outlay:</span>
                <span className="font-bold text-[#1A2421]">₹48,000 - ₹75,000</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#606D69]">Ledger Status:</span>
                <span className="font-bold text-[#0F2D24]">Pro-rata Bill Credit</span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Engineering Assumptions & Site Inspection Verification Checklist */}
      <div className="bg-[#FBFBF9] border border-[#CBD2CA] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD2CA] pb-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[18px] text-[#0F2D24]"><ShieldCheck size={18} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            <h2 className="font-headline text-xs font-bold text-[#1A2421] uppercase tracking-wider">
              Engineering Model Specifications &amp; Inspection Protocol
            </h2>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#E1EBE6] text-[#0F2D24] border border-[#CBD8D2]">
            Dheera Green Infra Specification
          </span>
        </div>

        {/* Technical Constants Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
          <div className="p-2.5 bg-[#F4F5F0] rounded border border-[#CBD2CA]">
            <span className="text-[10px] text-[#606D69] block">Yield (Nominal / Eff)</span>
            <span className="font-bold text-[#1A2421]">1,420 / 1,334.8</span>
            <span className="text-[10px] text-[#606D69] block">kWh/kWp/yr (0.94 derate)</span>
          </div>

          <div className="p-2.5 bg-[#F4F5F0] rounded border border-[#CBD2CA]">
            <span className="text-[10px] text-[#606D69] block">RCC Space Ratio</span>
            <span className="font-bold text-[#1A2421]">{ENGINEERING_ASSUMPTIONS.terraceAreaPerKwpSqFt} sq.ft</span>
            <span className="text-[10px] text-[#606D69] block">per kWp clearance</span>
          </div>

          <div className="p-2.5 bg-[#F4F5F0] rounded border border-[#CBD2CA]">
            <span className="text-[10px] text-[#606D69] block">DERC Net-Meter Cap</span>
            <span className="font-bold text-[#1A2421]">{ENGINEERING_ASSUMPTIONS.maxSanctionedLoadCapPercentage}%</span>
            <span className="text-[10px] text-[#606D69] block">of Connected Load</span>
          </div>

          <div className="p-2.5 bg-[#F4F5F0] rounded border border-[#CBD2CA]">
            <span className="text-[10px] text-[#606D69] block">Subsidy Ceiling</span>
            <span className="font-bold text-[#0F2D24]">₹78,000</span>
            <span className="text-[10px] text-[#606D69] block">PM Surya Ghar (3kWp+)</span>
          </div>
        </div>

        {/* Provisional Model Disclaimer Alert */}
        <AlertBanner
          variant="assumption"
          code="[PROVISIONAL MODEL ASSUMPTION]"
          title="On-Site Engineering Verification Protocol"
        >
          The parameters below represent provisional engineering simulation thresholds adopted for analytical feasibility planning. They do not constitute formal regulatory approval or statutory certifications, and must be validated through physical site inspection before DISCOM Form A submission:
        </AlertBanner>

        {/* Mandatory Verification Checklist */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="p-2 bg-[#F4F5F0] rounded border border-[#CBD2CA] flex items-start gap-2">
            <span className="text-[16px] text-[#0F2D24] mt-0.5 shrink-0"><Sun size={16} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            <div>
              <span className="font-semibold text-[#1A2421] block">Shadow Profiling Window (&ge;94%)</span>
              <span className="text-[11px] text-[#606D69]">Provisional baseline: verify &ge;94% shadow-free sunshine between 09:00 and 16:00 IST using solar pathfinder or 3D scan.</span>
            </div>
          </div>

          <div className="p-2 bg-[#F4F5F0] rounded border border-[#CBD2CA] flex items-start gap-2">
            <span className="text-[16px] text-[#0F2D24] mt-0.5 shrink-0"><DraftingCompass size={16} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            <div>
              <span className="font-semibold text-[#1A2421] block">Structural Load-Bearing (&ge;25 kg/m²)</span>
              <span className="text-[11px] text-[#606D69]">Provisional threshold: confirm RCC terrace dead-load capacity meets or exceeds 25 kg/m² for ballasted or anchored frames.</span>
            </div>
          </div>

          <div className="p-2 bg-[#F4F5F0] rounded border border-[#CBD2CA] flex items-start gap-2">
            <span className="text-[16px] text-[#0F2D24] mt-0.5 shrink-0"><Gauge size={16} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            <div>
              <span className="font-semibold text-[#1A2421] block">Distribution Transformer Margin (&gt;15%)</span>
              <span className="text-[11px] text-[#606D69]">Provisional simulation assumption: verify local BSES/TPDDL transformer has &gt;15% reverse power feeding headroom.</span>
            </div>
          </div>

          <div className="p-2 bg-[#F4F5F0] rounded border border-[#CBD2CA] flex items-start gap-2">
            <span className="text-[16px] text-[#0F2D24] mt-0.5 shrink-0"><PlugZap size={16} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            <div>
              <span className="font-semibold text-[#1A2421] block">Bi-Directional AMR Meter Line</span>
              <span className="text-[11px] text-[#606D69]">Inspect service intake line to verify readiness for DISCOM smart net-meter swap and earthing pit resistance &le; 5Ω.</span>
            </div>
          </div>
        </div>
      </div>

      </details>

      {/* Navigation & Action Footer Deck */}
      {capabilities.workspace && <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => navigateTo('/regulations')}
          className="w-full sm:flex-1 h-11 bg-[#0F2D24] hover:bg-[#163A2F] text-white rounded font-headline text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          <span>Proceed to Regulatory Screening</span>
          <span className="text-[18px]"><ArrowRight size={18} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
        </button>

        <button
          type="button"
          onClick={() => setIsExportModalOpen(true)}
          className="w-full sm:w-auto px-5 h-11 bg-white hover:bg-[#F4F5F0] text-[#1A2421] border border-[#CBD2CA] rounded font-headline text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <span className="text-[18px] text-[#0F2D24]"><Download size={18} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
          <span>Download Feasibility Dossier (.PDF)</span>
        </button>
      </div>}

      </section>

      <div className="sol-guide-actions">
        {step > 0 && <button type="button" className="sol-button sol-button-outline" onClick={() => move(step - 1)}>Previous</button>}
        {step < steps.length - 1 && <button type="button" className="sol-button sol-button-primary"
          aria-disabled={Boolean(stepProblem)} onClick={() => { if (!stepProblem) move(step + 1); }}>
          Next: {steps[step + 1]}
        </button>}
      </div>
      {/* Report Export Modal */}
      <ReportExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        defaultReportType="feasibility"
      />

    </div>
  );
};
