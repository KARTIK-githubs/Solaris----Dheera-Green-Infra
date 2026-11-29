export interface SolarResource {
  latitude: number;
  longitude: number;
  dailyIrradiationKwhM2: number;
  source: 'NASA POWER';
  fetchedAt: string;
}

function validate(value: number, label: string, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} must be between ${min} and ${max}.`);
  }
}

export function monthlyEmi(principal: number, annualRatePct: number, months: number) {
  validate(principal, 'Principal', 0, 1e10);
  validate(annualRatePct, 'Interest', 0, 100);
  validate(months, 'Loan term', 1, 360);
  if (!Number.isInteger(months)) throw new RangeError('Loan term must be in whole months.');
  const rate = annualRatePct / 1200;
  return rate === 0 ? principal / months : principal * rate / -Math.expm1(-months * Math.log1p(rate));
}

export function netPresentValue(cashFlows: number[], discountRate: number) {
  return cashFlows.reduce((total, flow, year) => total + flow / (1 + discountRate) ** year, 0);
}

function internalRateOfReturn(cashFlows: number[]) {
  if (cashFlows[0] >= 0) return null;
  const firstPositive = cashFlows.findIndex(flow => flow > 0);
  if (firstPositive < 0 || cashFlows.slice(firstPositive).some(flow => flow < 0)) return null;
  let low = -0.9999;
  let high = 100;
  if (netPresentValue(cashFlows, low) < 0 || netPresentValue(cashFlows, high) > 0) return null;
  for (let i = 0; i < 80; i++) {
    const middle = (low + high) / 2;
    if (netPresentValue(cashFlows, middle) > 0) low = middle;
    else high = middle;
  }
  return (low + high) * 50;
}

export interface RooftopScenarioInput {
  monthlyKwh: number;
  roofSqFt: number;
  roofSqFtPerKwp: number;
  loadLimitKw: number;
  dailyIrradiationKwhM2: number;
  performanceRatioPct: number;
  tariffInrPerKwh: number;
  costInrPerKwp: number;
  subsidyEligible: boolean;
  subsidyInr: number;
  financedPct: number;
  interestPct: number;
  loanMonths: number;
  annualMaintenancePct: number;
  annualTariffGrowthPct: number;
  annualDegradationPct: number;
  discountPct: number;
  years: number;
}

export function projectRooftop(input: RooftopScenarioInput) {
  const x = input;
  const bounds: [number, string, number, number][] = [
    [x.monthlyKwh, 'Monthly demand', 0, 1e7], [x.roofSqFt, 'Roof area', 0, 1e7],
    [x.roofSqFtPerKwp, 'Area per kWp', 1, 1e4], [x.loadLimitKw, 'Load limit', 0, 1e4],
    [x.dailyIrradiationKwhM2, 'Daily irradiation', 0.01, 15], [x.performanceRatioPct, 'Performance ratio', 1, 100],
    [x.tariffInrPerKwh, 'Electricity tariff', 0, 1000], [x.costInrPerKwp, 'Cost per kWp', 0, 1e6],
    [x.subsidyInr, 'Subsidy', 0, 1e10], [x.financedPct, 'Financed share', 0, 100],
    [x.annualMaintenancePct, 'Maintenance rate', 0, 100], [x.annualTariffGrowthPct, 'Tariff escalation', -20, 50],
    [x.annualDegradationPct, 'Panel degradation', 0, 100], [x.discountPct, 'Discount rate', 0, 100],
    [x.years, 'Projection years', 1, 30]
  ];
  for (const bound of bounds) validate(...bound);
  if (!Number.isInteger(x.years)) throw new RangeError('Projection length must be in whole years.');
  const annualDemandKwh = x.monthlyKwh * 12;
  const specificYield = x.dailyIrradiationKwhM2 * 365 * x.performanceRatioPct / 100;
  const capacityKwp = Math.floor(Math.min(x.roofSqFt / x.roofSqFtPerKwp, x.loadLimitKw, annualDemandKwh / specificYield) * 10) / 10;
  const installationInr = capacityKwp * x.costInrPerKwp;
  const subsidyAppliedInr = x.subsidyEligible ? Math.min(x.subsidyInr, installationInr) : 0;
  const netInvestmentInr = installationInr - subsidyAppliedInr;
  const loanPrincipalInr = netInvestmentInr * x.financedPct / 100;
  const upfrontInr = netInvestmentInr - loanPrincipalInr;
  const emiInr = monthlyEmi(loanPrincipalInr, x.interestPct, x.loanMonths);
  if (loanPrincipalInr > 0 && x.loanMonths > x.years * 12) {
    throw new RangeError('Projection length must cover the full loan term.');
  }
  const annualMaintenanceInr = installationInr * x.annualMaintenancePct / 100;
  const firstYearGenerationKwh = capacityKwp * specificYield;
  const cashFlows = [-upfrontInr];
  let cumulativeInr = -upfrontInr;
  let breakEvenYears: number | null = capacityKwp > 0 && upfrontInr === 0 ? 0 : null;
  if (loanPrincipalInr > 0 && upfrontInr === 0) breakEvenYears = null;
  const projection = Array.from({ length: x.years }, (_, index) => {
    const generationKwh = firstYearGenerationKwh * (1 - x.annualDegradationPct / 100) ** index;
    const savingsInr = Math.min(annualDemandKwh, generationKwh) * x.tariffInrPerKwh * (1 + x.annualTariffGrowthPct / 100) ** index;
    const debtInr = emiInr * Math.min(12, Math.max(0, x.loanMonths - index * 12));
    const netInr = savingsInr - annualMaintenanceInr - debtInr;
    if (breakEvenYears === null && capacityKwp > 0 && cumulativeInr <= 0 && cumulativeInr + netInr >= 0 && netInr > 0) {
      breakEvenYears = index - cumulativeInr / netInr;
    }
    cumulativeInr += netInr;
    cashFlows.push(netInr);
    return { year: index + 1, generationKwh, savingsInr, maintenanceInr: annualMaintenanceInr, debtInr, netInr, cumulativeInr };
  });
  const firstYearNetBeforeDebt = projection[0].savingsInr - annualMaintenanceInr;
  return {
    annualDemandKwh, capacityKwp, requiredRoofSqFt: capacityKwp * x.roofSqFtPerKwp,
    firstYearGenerationKwh, installationInr, subsidyAppliedInr, netInvestmentInr,
    loanPrincipalInr, upfrontInr, emiInr, projection, breakEvenYears,
    simplePaybackYears: capacityKwp > 0 && firstYearNetBeforeDebt > 0
      ? netInvestmentInr / firstYearNetBeforeDebt : null,
    npvInr: netPresentValue(cashFlows, x.discountPct / 100),
    irrPct: internalRateOfReturn(cashFlows)
  };
}

export function allocateCommunity(input: {
  roofSqFt: number;
  roofSqFtPerKwp: number;
  projectBudgetInr: number;
  costInrPerKwp: number;
  annualYieldKwhPerKwp: number;
  tariffInrPerKwh: number;
  rule: 'equal' | 'demand';
  households: { id: string; subscribed: boolean; monthlyKwh: number; maxInvestmentInr: number }[];
}) {
  const x = input;
  validate(x.roofSqFt, 'Shared roof area', 0, 1e7);
  validate(x.roofSqFtPerKwp, 'Area per kWp', 1, 1e4);
  validate(x.projectBudgetInr, 'Project budget', 0, 1e10);
  validate(x.costInrPerKwp, 'Net cost per kWp', 1, 1e6);
  validate(x.annualYieldKwhPerKwp, 'Annual specific yield', 1, 6000);
  validate(x.tariffInrPerKwh, 'Electricity tariff', 0, 1000);
  const candidates = x.households.filter(h => h.subscribed).map(h => {
    validate(h.monthlyKwh, 'Household demand', 0, 1e7);
    validate(h.maxInvestmentInr, 'Household investment cap', 0, 1e10);
    const demandCap = h.monthlyKwh * 12 / x.annualYieldKwhPerKwp;
    return { id: h.id, cap: Math.min(demandCap, h.maxInvestmentInr / x.costInrPerKwp), weight: x.rule === 'equal' ? 1 : demandCap };
  }).filter(h => h.cap > 0);
  const target = Math.min(x.roofSqFt / x.roofSqFtPerKwp, x.projectBudgetInr / x.costInrPerKwp,
    candidates.reduce((total, h) => total + h.cap, 0));
  let low = 0;
  let high = candidates.reduce((maximum, h) => Math.max(maximum, h.cap / h.weight), 0);
  for (let i = 0; i < 60; i++) {
    const scale = (low + high) / 2;
    const total = candidates.reduce((sum, h) => sum + Math.min(h.cap, h.weight * scale), 0);
    if (total <= target) low = scale;
    else high = scale;
  }
  const allocations = candidates.map(h => {
    const capacityKwp = Math.min(h.cap, h.weight * low);
    return { id: h.id, capacityKwp, investmentInr: capacityKwp * x.costInrPerKwp,
      annualSavingsInr: capacityKwp * x.annualYieldKwhPerKwp * x.tariffInrPerKwh };
  }).filter(row => row.capacityKwp > 0);
  return { allocations, capacityKwp: allocations.reduce((total, row) => total + row.capacityKwp, 0) };
}
