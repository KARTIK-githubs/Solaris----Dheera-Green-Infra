import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../services/apiClient';
import type { CommunityMember } from '../types';
import { allocateCommunity, projectRooftop, type RooftopScenarioInput, type SolarResource } from '../utils/solarScenario';

const number = (value: number, digits = 1) => value.toLocaleString('en-IN', { maximumFractionDigits: digits });
const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0
});
const money = (value: number) => currency.format(value);
const years = (value: number | null) => value === null ? 'Not reached' : `${number(value, 2)} yr`;
const fieldClass = 'sol-field';

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (next: number) => void }) {
  return <label className="grid gap-1 text-xs font-semibold">
    {label}
    <input className={fieldClass} type="number" step="any" value={Number.isFinite(value) ? value : ''}
      onChange={event => onChange(event.target.valueAsNumber)} />
  </label>;
}

type ScenarioInputs = Omit<RooftopScenarioInput, 'roofSqFt' | 'loadLimitKw' | 'subsidyEligible'>;
const rooftopFields: [keyof ScenarioInputs, string][] = [
  ['monthlyKwh', 'Monthly demand (kWh)'], ['roofSqFtPerKwp', 'Roof area per kWp (sq ft)'],
  ['dailyIrradiationKwhM2', 'Daily irradiation (kWh/m²/day)'], ['performanceRatioPct', 'Performance ratio (%)'],
  ['tariffInrPerKwh', 'Retail tariff (₹/kWh)'], ['costInrPerKwp', 'Installation cost (₹/kWp)'],
  ['subsidyInr', 'Confirmed subsidy amount (₹)'], ['financedPct', 'Financed share (%)'],
  ['interestPct', 'Loan interest (%/yr)'], ['loanMonths', 'Loan term (months)'],
  ['annualMaintenancePct', 'Annual maintenance (% of gross cost)'], ['annualTariffGrowthPct', 'Tariff change (%/yr)'],
  ['annualDegradationPct', 'Generation degradation (%/yr)'], ['discountPct', 'Discount rate (%/yr)'],
  ['years', 'Projection term (years)']
];

function CashFlowChart({ data }: { data: readonly { year: number; cumulativeInr: number }[] }) {
  const first = data[0];
  const last = data.at(-1);
  if (!first || !last) return null;
  const limit = Math.max(1, ...data.map(item => Math.abs(item.cumulativeInr)));
  return <figure className="sol-chart">
    <figcaption>Estimated cumulative cash flow</figcaption>
    <p className="text-xs text-[var(--sol-muted)]">Indian rupees. Bars show positive and negative balances relative to zero.</p>
    <div className="sol-chart-bars" aria-hidden="true">
      {data.map(item => <div className="sol-chart-column" key={item.year}>
        <div><i style={{ height: Math.max(0, item.cumulativeInr / limit * 100) + '%' }} /></div>
        <div><i className="sol-chart-negative" style={{ height: Math.max(0, -item.cumulativeInr / limit * 100) + '%' }} /></div>
      </div>)}
    </div>
    <div className="flex justify-between gap-2 text-xs">
      <p>Year {first.year} · {money(first.cumulativeInr)}</p><p>Year {last.year} · {money(last.cumulativeInr)}</p>
    </div>
    <p className="mt-1 text-xs text-[var(--sol-muted)]">Exact values are listed in the table below.</p>
  </figure>;
}

export function RooftopScenario({ monthlyKwh, roofSqFt, loadLimitKw, confirmedTariff, view, onValidationChange, onResourceValidationChange }: Pick<RooftopScenarioInput, 'monthlyKwh' | 'roofSqFt' | 'loadLimitKw'> & {
  confirmedTariff?: number;
  view: 'resource' | 'inputs' | 'results' | 'hidden';
  onValidationChange: (error: string) => void;
  onResourceValidationChange: (error: string) => void;
}) {
  const [values, setValues] = useState<Partial<Pick<ScenarioInputs, 'tariffInrPerKwh' | 'monthlyKwh'>> & Omit<ScenarioInputs, 'tariffInrPerKwh' | 'monthlyKwh'>>({
    roofSqFtPerKwp: 95, dailyIrradiationKwhM2: 4.5, performanceRatioPct: 80,
    costInrPerKwp: 50000, subsidyInr: 0, financedPct: 0,
    interestPct: 8.5, loanMonths: 60, annualMaintenancePct: 1.2, annualTariffGrowthPct: 0,
    annualDegradationPct: 0.7, discountPct: 8, years: 20
  });
  const { isAuthenticated, workspaceMode, currentUser } = useApp();
  const [advisory, setAdvisory] = useState<{ key: string; reply: string }>();
  const [advisoryLoading, setAdvisoryLoading] = useState(false);
  const [eligible, setEligible] = useState(false);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [resource, setResource] = useState<SolarResource | null>(null);
  const [loading, setLoading] = useState(false);
  const [resourceError, setResourceError] = useState('');
  const currentInputs = {
    ...values, monthlyKwh: values.monthlyKwh ?? monthlyKwh,
    tariffInrPerKwh: values.tariffInrPerKwh ?? confirmedTariff ?? 8.2,
    roofSqFt, loadLimitKw, subsidyEligible: eligible
  };
  const advisoryKey = currentUser.id + JSON.stringify(currentInputs);
  let model: ReturnType<typeof projectRooftop> | undefined;
  let inputError = '';
  try {
    model = projectRooftop(currentInputs);
  } catch (error) {
    inputError = error instanceof Error ? error.message : 'Check the scenario inputs.';
  }

  const irradiationError = !Number.isFinite(values.dailyIrradiationKwhM2) || values.dailyIrradiationKwhM2 < 0.01 || values.dailyIrradiationKwhM2 > 15
    ? 'Enter daily irradiation between 0.01 and 15 kWh/m²/day.' : '';

  useEffect(() => onValidationChange(inputError), [inputError, onValidationChange]);
  useEffect(() => onResourceValidationChange(irradiationError), [irradiationError, onResourceValidationChange]);

  function exportConfiguredEstimate() {
    if (!model) return;
    const { projection, ...summary } = model;
    const rows = [
      ['Dheera Green Infra - Solaris configured planning estimate'],
      ['Irradiation source', resource ? 'NASA POWER horizontal climatology' : 'Manual assumption'],
      [], ['Input', 'Value'], ...Object.entries(currentInputs),
      [], ['Estimate', 'Value'], ...Object.entries(summary),
      [], ['Year', 'Generation kWh', 'Savings INR', 'Maintenance INR', 'Debt INR', 'Net INR', 'Cumulative INR'],
      ...projection.map(row => [row.year, row.generationKwh, row.savingsInr, row.maintenanceInr, row.debtInr, row.netInr, row.cumulativeInr])
    ];
    const url = URL.createObjectURL(new Blob([rows.map(row => row.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Dheera_Green_Solaris_configured_estimate.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function explain(staffDraft: boolean) {
    setAdvisoryLoading(true);
    setAdvisory(undefined);
    const result = await apiClient.explainRooftop(currentInputs, staffDraft);
    setAdvisory({ key: advisoryKey, reply: result.data?.reply ?? result.error ?? 'The explanation is unavailable.' });
    setAdvisoryLoading(false);
  }

  async function lookup() {
    setLoading(true);
    setResourceError('');
    const result = await apiClient.getSolarResource(latitude, longitude);
    if (result.success && result.data) {
      setResource(result.data);
      setValues(previous => ({ ...previous, dailyIrradiationKwhM2: result.data!.dailyIrradiationKwhM2 }));
    } else {
      setResourceError(resource ? 'Lookup failed. The last successful location remains in use.' :
        result.error || 'Lookup failed. Your manual irradiation assumption remains in use.');
    }
    setLoading(false);
  }

  if (view === 'hidden') return null;
  return <section className="sol-panel space-y-4" aria-label={view === 'resource' ? 'Solar resource' : view === 'inputs' ? 'Financial assumptions' : 'Financial scenario results'}>
      {view === 'resource' && <>
      <h3 className="font-bold">Solar resource for the financial scenario</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-xs font-semibold">Latitude
          <input className={fieldClass} value={latitude} onChange={event => setLatitude(event.target.value)} inputMode="decimal" disabled={loading} />
        </label>
        <label className="grid gap-1 text-xs font-semibold">Longitude
          <input className={fieldClass} value={longitude} onChange={event => setLongitude(event.target.value)} inputMode="decimal" disabled={loading} />
        </label>
        <button type="button" className="self-end rounded bg-[#0F2D24] px-3 py-2 text-sm text-white disabled:opacity-60"
          disabled={loading || !latitude.trim() || !longitude.trim()} onClick={() => void lookup()}>
          {loading ? 'Loading…' : 'Look up NASA POWER'}
        </button>
      </div>
      <p className="text-xs">NASA POWER estimates sunlight on a flat surface for a broad area. It approximates the solar resource for this scenario. Roof tilt, orientation and shading need a site assessment.</p>
      <p className="text-xs" aria-live="polite">
        {resourceError || (resource ? `NASA POWER horizontal climatology at ${resource.latitude}, ${resource.longitude}. Retrieved ${new Date(resource.fetchedAt).toLocaleDateString('en-IN')}.`
          : 'Irradiation is a manual planning assumption. NASA POWER lookup is optional.')}
      </p>
      <NumberField label="Daily irradiation (kWh/m²/day)" value={values.dailyIrradiationKwhM2} onChange={value => {
        setValues(previous => ({ ...previous, dailyIrradiationKwhM2: value }));
        setResource(null);
        setResourceError('');
      }} />
      {irradiationError && <p className="sol-form-error" role="alert">{irradiationError}</p>}
      </>}
      {view === 'inputs' && <>
      <p className="text-sm">Uses the current roof and load. Starting demand follows the standard assessment until you override it. The financial projection is separate from the saved standard assessment.</p>
      <p className="text-sm">Irradiation source: {resource ? 'NASA POWER at ' + resource.latitude + ', ' + resource.longitude : 'Manual assumption'}.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rooftopFields.map(([key, label]) => <NumberField key={key} label={label} value={currentInputs[key]} onChange={value => {
          setValues(previous => ({ ...previous, [key]: value }));
          if (key === 'dailyIrradiationKwhM2') {
            setResource(null);
            setResourceError('');
          }
        }} />)}
      </div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={eligible}
        onChange={event => setEligible(event.target.checked)} /> Apply subsidy only if eligibility is confirmed</label>
      </>}
      {view !== 'resource' && inputError && <p role="alert" className="sol-form-error">{inputError}</p>}
      {view === 'results' && model && <>
        <h3 className="sol-panel-title">Your configured estimate</h3>
        <p className="text-sm">Irradiation source: {resource ? 'NASA POWER horizontal climatology' : 'Manual assumption'}. Uses your irradiation, performance ratio, tariff, and financing inputs. The subsidy below reflects your eligibility selection.</p>
        <dl className="grid grid-cols-2 gap-3 rounded bg-white p-3 text-sm sm:grid-cols-3">
          {([
            ['Annual demand', `${number(model.annualDemandKwh)} kWh`], ['Recommended capacity', `${number(model.capacityKwp)} kWp`],
            ['Roof required', `${number(model.requiredRoofSqFt)} sq ft`], ['Year-one generation estimate', `${number(model.firstYearGenerationKwh)} kWh`],
            ['Installation cost', money(model.installationInr)], ['Subsidy applied', money(model.subsidyAppliedInr)],
            ['Net investment / upfront', `${money(model.netInvestmentInr)} / ${money(model.upfrontInr)}`],
            ['Loan principal / EMI', `${money(model.loanPrincipalInr)} / ${money(model.emiInr)} per month`],
            ['Simple payback', years(model.simplePaybackYears)], ['Cash-flow break-even', years(model.breakEvenYears)],
            ['Net present value', money(model.npvInr)], ['IRR', model.irrPct === null ? 'Not applicable' : `${number(model.irrPct, 2)}%`]
          ] as const).map(([label, value]) => <div key={label}><dt className="text-xs">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
        </dl>
        <details className="sol-disclosure">
          <summary className="cursor-pointer font-semibold">Understand these estimates</summary>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
            <li>{model.capacityKwp > 0
              ? 'The suggested size is capped by the usable roof, sanctioned load and annual electricity demand.'
              : 'No system fits these inputs. Check the usable roof area, load limit and annual demand.'}</li>
            <li>Simple payback uses first-year bill savings minus maintenance before financing. The cash-flow projection also accounts for any loan payments.</li>
            <li>Generation and savings depend on the irradiance, site conditions and tariff you entered. Confirm subsidy eligibility and installation costs before making a decision.</li>
          </ul>
        </details>
        {isAuthenticated && <div className="space-y-2 text-sm">
          <button type="button" disabled={advisoryLoading} className="font-semibold underline"
            onClick={() => void explain(false)}>Explain this scenario</button>
          {workspaceMode === 'employee' && <button type="button" disabled={advisoryLoading} className="ml-3 font-semibold underline"
            onClick={() => void explain(true)}>Draft staff summary</button>}
          {advisoryLoading && <p role="status">Preparing an explanation…</p>}
          {advisory?.key === advisoryKey && <p role="status" className="whitespace-pre-wrap rounded bg-white p-3">{advisory.reply}</p>}
        </div>}
        <button type="button" className="sol-button sol-button-outline" onClick={exportConfiguredEstimate}>Download configured estimate (CSV)</button>
        <CashFlowChart data={model.projection} />
        <div className="sol-table-scroll" tabIndex={0} role="region" aria-label="Annual cash flow data">
          <table className="w-full whitespace-nowrap text-left text-xs">
            <caption className="pb-2 text-left font-semibold">Estimated annual cash flows</caption>
            <thead><tr>{['Year', 'kWh', 'Savings', 'Maintenance', 'Debt payments', 'Net', 'Cumulative'].map(label =>
              <th scope="col" className="p-2" key={label}>{label}</th>)}</tr></thead>
            <tbody>{model.projection.map(row => <tr key={row.year} className="border-t border-[#CBD2CA]">
              {[row.year, number(row.generationKwh), money(row.savingsInr), money(row.maintenanceInr),
                money(row.debtInr), money(row.netInr), money(row.cumulativeInr)].map((value, index) =>
                <td className="p-2" key={index}>{value}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
      </>}
  </section>;
}

type ScenarioHousehold = { id: string; label: string; monthlyKwh: number; maxInvestmentInr: number };

function CommunityAllocationScenario({ households, roofSqFt, budget, example = false }: {
  households: ScenarioHousehold[]; roofSqFt: number; budget: number; example?: boolean;
}) {
  const [rule, setRule] = useState<'equal' | 'demand'>('demand');
  const [cost, setCost] = useState(50000);
  const [yieldPerKwp, setYield] = useState(1334.8);
  const [tariff, setTariff] = useState(8.2);
  let model: ReturnType<typeof allocateCommunity> | undefined;
  let inputError = '';
  try {
    model = allocateCommunity({
      roofSqFt, roofSqFtPerKwp: 95, projectBudgetInr: budget, costInrPerKwp: cost, tariffInrPerKwh: tariff,
      annualYieldKwhPerKwp: yieldPerKwp, rule,
      households: households.map(({ id, monthlyKwh, maxInvestmentInr }) => ({ id, monthlyKwh, maxInvestmentInr, subscribed: true }))
    });
  } catch (error) {
    inputError = error instanceof Error ? error.message : 'Check the scenario inputs.';
  }
  return <details className="sol-disclosure" open={example || undefined}>
    <summary className="cursor-pointer font-headline font-semibold">{example ? 'Allocation and estimated savings' : 'Subscribed household allocation scenario'}</summary>
    <div className="mt-4 space-y-4">
      <p className="text-sm">{example ? 'This scenario uses fictional households.' : `${households.length} households have signed consent and deposited.`} Capacity depends on the shared roof and budget, 95 sq ft/kWp, and household demand and investment caps. The savings are planning estimates.</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs font-semibold">Allocation rule
          <select className={fieldClass} value={rule} onChange={event => setRule(event.target.value as typeof rule)}>
            <option value="demand">Proportional to demand</option><option value="equal">Equal capacity where feasible</option>
          </select>
        </label>
        <NumberField label="Net cost (₹/kWp)" value={cost} onChange={setCost} />
        <NumberField label="Annual yield (kWh/kWp)" value={yieldPerKwp} onChange={setYield} />
        <NumberField label="Tariff (₹/kWh)" value={tariff} onChange={setTariff} />
      </div>
      {inputError && <p role="status" className="text-sm text-red-800">{inputError}</p>}
      {model && <div className="sol-table-scroll" tabIndex={0} role="region" aria-label="Household allocation estimates">
        <p className="text-sm font-semibold">Capacity allocated: {number(model.capacityKwp, 3)} kWp · {money(model.capacityKwp * cost)} upfront</p>
        {model.allocations.length === 0 ? <p className="mt-2 text-sm">No capacity fits these inputs. Check the shared budget, roof area and household caps.</p> :
          <table className="mt-2 w-full whitespace-nowrap text-left text-xs">
            <thead><tr>{['Household', 'Capacity (kWp)', 'Upfront investment', 'Est. annual gross savings'].map(label =>
              <th scope="col" className="p-2" key={label}>{label}</th>)}</tr></thead>
            <tbody>{model.allocations.map(row => <tr key={row.id} className="border-t border-[#CBD2CA]">
              <td className="p-2">{households.find(household => household.id === row.id)?.label ?? row.id}</td>
              <td className="p-2">{number(row.capacityKwp, 3)}
                <meter className="sol-allocation-meter" aria-hidden="true" min={0} max={model.capacityKwp || 1} value={row.capacityKwp} />
              </td><td className="p-2">{money(row.investmentInr)}</td>
              <td className="p-2">{money(row.annualSavingsInr)}</td>
            </tr>)}</tbody>
          </table>}
      </div>}
    </div>
  </details>;
}

export function CommunityScenario({ members, roofSqFt, budget }: { members: CommunityMember[]; roofSqFt: number; budget: number }) {
  const households = members.filter(member => member.status === 'signed_deposited' && member.consentSigned)
    .map(member => ({
      id: member.id, label: member.flatNumber, monthlyKwh: member.monthlyConsumptionKwh,
      maxInvestmentInr: member.maxUpfrontBudgetInr
    }));
  return <CommunityAllocationScenario households={households} roofSqFt={roofSqFt} budget={budget} />;
}

const exampleHouseholds: ScenarioHousehold[] = [
  { id: 'a', label: 'Household A', monthlyKwh: 320, maxInvestmentInr: 95000 },
  { id: 'b', label: 'Household B', monthlyKwh: 460, maxInvestmentInr: 130000 },
  { id: 'c', label: 'Household C', monthlyKwh: 590, maxInvestmentInr: 170000 }
];

export function CommunitySimulatorPage() {
  const [roofSqFt, setRoof] = useState(770);
  const [budget, setBudget] = useState(250000);
  return <section className="sol-wrap max-w-4xl space-y-4 pb-12" aria-labelledby="community-simulator-title">
    <header className="sol-panel space-y-2">
      <h1 id="community-simulator-title" className="sol-panel-title">Community Solar Simulator</h1>
      <p className="text-sm">Compare how three fictional households could share the capacity of one solar installation. Inputs stay in this tab and reset when you reload.</p>
    </header>
    <div className="sol-panel grid gap-3 sm:grid-cols-2">
      <NumberField label="Shared usable roof (sq ft)" value={roofSqFt} onChange={setRoof} />
      <NumberField label="Shared budget (₹)" value={budget} onChange={setBudget} />
    </div>
    <CommunityAllocationScenario households={exampleHouseholds} roofSqFt={roofSqFt} budget={budget} example />
  </section>;
}
