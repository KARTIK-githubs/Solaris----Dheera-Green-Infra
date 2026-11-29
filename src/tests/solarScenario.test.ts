import assert from 'node:assert/strict';
import test from 'node:test';
import { allocateCommunity, monthlyEmi, netPresentValue, projectRooftop, type RooftopScenarioInput } from '../utils/solarScenario';
import { createSolarResourceLookup, resourceCoordinates } from '../../server/solarResource';

const scenario: RooftopScenarioInput = {
  monthlyKwh: 400, roofSqFt: 380, roofSqFtPerKwp: 95, loadLimitKw: 3,
  dailyIrradiationKwhM2: 5, performanceRatioPct: 80, tariffInrPerKwh: 8, costInrPerKwp: 50000,
  subsidyEligible: true, subsidyInr: 30000, financedPct: 50, interestPct: 0, loanMonths: 13,
  annualMaintenancePct: 1, annualTariffGrowthPct: 5, annualDegradationPct: 1, discountPct: 8, years: 3
};

function nearly(actual: number, expected: number, tolerance = 1e-7) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
}

test('sizes by load and applies losses, subsidy, and partial-year debt once', () => {
  const result = projectRooftop(scenario);
  assert.equal(result.capacityKwp, 3);
  assert.equal(result.annualDemandKwh, 4800);
  assert.equal(result.requiredRoofSqFt, 285);
  assert.equal(result.firstYearGenerationKwh, 4380);
  assert.equal(result.netInvestmentInr, 120000);
  assert.equal(result.loanPrincipalInr, 60000);
  assert.equal(result.upfrontInr, 60000);
  nearly(result.projection[0].debtInr + result.projection[1].debtInr, 60000);
  assert.equal(result.projection[2].debtInr, 0);
  nearly(result.projection[1].savingsInr, 4380 * 0.99 * 8 * 1.05);
  nearly(result.simplePaybackYears!, 120000 / (4380 * 8 - 1500));
  nearly(result.npvInr, netPresentValue([-60000, ...result.projection.map(y => y.netInr)], 0.08));
  assert.ok(result.irrPct !== null);
});

test('handles roofs, zero demand, invalid bounds and uneconomic scenarios', () => {
  assert.equal(projectRooftop({ ...scenario, roofSqFt: 100 }).capacityKwp, 1);
  assert.equal(projectRooftop({ ...scenario, monthlyKwh: 0 }).capacityKwp, 0);
  const noSavings = projectRooftop({ ...scenario, tariffInrPerKwh: 0, subsidyEligible: false });
  assert.equal(noSavings.subsidyAppliedInr, 0);
  assert.equal(noSavings.simplePaybackYears, null);
  assert.equal(noSavings.breakEvenYears, null);
  assert.equal(noSavings.irrPct, null);
  assert.throws(() => projectRooftop({ ...scenario, performanceRatioPct: NaN }), RangeError);
  assert.throws(() => projectRooftop({ ...scenario, loanMonths: 37 }), /full loan term/);
});

test('computes EMI, NPV and IRR against known values', () => {
  nearly(monthlyEmi(100000, 12, 12), 8884.8788678, 0.00001);
  assert.equal(monthlyEmi(12000, 0, 12), 1000);
  nearly(netPresentValue([-100, 110], 0.1), 0);
  const singleYear = projectRooftop({
    ...scenario, loadLimitKw: 1, costInrPerKwp: 1000, subsidyEligible: false,
    financedPct: 0, annualMaintenancePct: 0, tariffInrPerKwh: 1100 / 1460,
    years: 1, discountPct: 10
  });
  nearly(singleYear.irrPct!, 10);
  nearly(singleYear.npvInr, 0);
});

const households = [
  { id: 'one', subscribed: true, monthlyKwh: 100, maxInvestmentInr: 50000 },
  { id: 'two', subscribed: true, monthlyKwh: 200, maxInvestmentInr: 100000 },
  { id: 'three', subscribed: false, monthlyKwh: 300, maxInvestmentInr: 100000 }
];
const shared = { households, roofSqFt: 190, roofSqFtPerKwp: 95, projectBudgetInr: 75000,
  costInrPerKwp: 50000, annualYieldKwhPerKwp: 1200, tariffInrPerKwh: 8 };
test('community rules respect subscriptions, demand, household budget and shared constraints', () => {
  const demand = allocateCommunity({ ...shared, rule: 'demand' });
  assert.deepEqual(demand.allocations.map(a => a.id), ['one', 'two']);
  nearly(demand.allocations[0].capacityKwp, 0.5);
  nearly(demand.allocations[1].capacityKwp, 1);
  nearly(demand.allocations[1].annualSavingsInr, 9600);
  const equal = allocateCommunity({ ...shared, roofSqFt: 95, rule: 'equal' });
  assert.equal(equal.allocations.length, 2);
  for (const allocation of equal.allocations) nearly(allocation.capacityKwp, 0.5);
  const capped = allocateCommunity({ ...shared, rule: 'equal',
    households: [{ ...households[0], maxInvestmentInr: 5000 }, households[1]] });
  nearly(capped.allocations[0].investmentInr, 5000);
  nearly(capped.allocations[1].capacityKwp, 1.4);
});

const nasaFixture = {
  properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 4.89 } } },
  parameters: { ALLSKY_SFC_SW_DWN: { units: 'kW-hr/m^2/day' } }
};

test('NASA POWER validates coordinates, requests a fixed endpoint and deduplicates/cache hits', async () => {
  assert.equal(resourceCoordinates('', '77'), null);
  assert.equal(resourceCoordinates('91', '77'), null);
  assert.equal(resourceCoordinates(['28'], '77'), null);
  const coords = resourceCoordinates('28.61', '77.20')!;
  assert.deepEqual(coords, { latitude: 28.5, longitude: 77 });
  let calls = 0;
  const lookup = createSolarResourceLookup(async (url, options) => {
    calls++;
    assert.equal(new URL(String(url)).hostname, 'power.larc.nasa.gov');
    assert.equal(new URL(String(url)).searchParams.get('parameters'), 'ALLSKY_SFC_SW_DWN');
    assert.ok(options?.signal);
    return Response.json(nasaFixture);
  }, () => 70_000);
  const [first, same] = await Promise.all([lookup(coords), lookup(coords)]);
  assert.deepEqual(first, same);
  assert.equal(first.dailyIrradiationKwhM2, 4.89);
  assert.equal(first.source, 'NASA POWER');
  await lookup(coords);
  assert.equal(calls, 1);
});

test('NASA errors, timeouts and invalid data are not cached or presented as measurements', async () => {
  let calls = 0;
  const coords = { latitude: 28.5, longitude: 77 };
  const lookup = createSolarResourceLookup(async () => {
    calls++;
    if (calls === 1) return Response.json({}, { status: 503 });
    if (calls === 2) throw new DOMException('Timeout', 'TimeoutError');
    if (calls === 3) return Response.json({ ...nasaFixture, parameters: {} });
    return Response.json(nasaFixture);
  });
  await assert.rejects(lookup(coords), /NASA POWER request failed/);
  await assert.rejects(lookup(coords), { name: 'TimeoutError' });
  await assert.rejects(lookup(coords), /invalid solar value or unit/);
  assert.equal((await lookup(coords)).dailyIrradiationKwhM2, 4.89);
  assert.equal(calls, 4);
});

test('NASA lookup bounds upstream calls within a minute per instance', async () => {
  let now = 70_000;
  const lookup = createSolarResourceLookup(async () => Response.json(nasaFixture), () => now);
  for (let lon = 0; lon < 20; lon++) await lookup({ latitude: 0, longitude: lon });
  await assert.rejects(lookup({ latitude: 0, longitude: 20 }), /lookup limit/);
  now += 60_000;
  assert.equal((await lookup({ latitude: 0, longitude: 20 })).source, 'NASA POWER');
});

test('zero capacity produces no investment, savings, debt, payback or return', () => {
  for (const constraint of [{ roofSqFt: 0 }, { monthlyKwh: 0 }, { loadLimitKw: 0 }]) {
    const result = projectRooftop({ ...scenario, ...constraint, financedPct: 100 });
    assert.equal(result.capacityKwp, 0);
    assert.equal(result.firstYearGenerationKwh, 0);
    assert.equal(result.installationInr, 0);
    assert.equal(result.subsidyAppliedInr, 0);
    assert.equal(result.loanPrincipalInr, 0);
    assert.equal(result.emiInr, 0);
    assert.equal(result.npvInr, 0);
    assert.equal(result.simplePaybackYears, null);
    assert.equal(result.breakEvenYears, null);
    assert.equal(result.irrPct, null);
    assert.ok(result.projection.every(row => row.netInr === 0 && row.cumulativeInr === 0));
  }
});

test('fully financed projects have zero initial equity and no equity IRR', () => {
  const result = projectRooftop({ ...scenario, financedPct: 100, interestPct: 12 });
  assert.equal(result.upfrontInr, 0);
  assert.equal(result.loanPrincipalInr, 120000);
  nearly(result.emiInr, monthlyEmi(120000, 12, 13));
  nearly(result.projection[1].debtInr, result.emiInr);
  assert.ok(result.projection[0].netInr < 0);
  assert.equal(result.irrPct, null);
  assert.equal(result.breakEvenYears, null);
  nearly(monthlyEmi(12000, 1e-9, 12), 1000, 1e-6);
  assert.throws(() => monthlyEmi(1000, 5, 0), RangeError);
  assert.throws(() => monthlyEmi(1000, 5, 12.5), /whole months/);
});

test('a fully subsidised system cannot break even in year zero if operating cash flow starts negative', () => {
  const result = projectRooftop({ ...scenario, subsidyInr: 150000, tariffInrPerKwh: 0 });
  assert.equal(result.upfrontInr, 0);
  assert.equal(result.loanPrincipalInr, 0);
  assert.equal(result.projection[0].netInr, -1500);
  assert.equal(result.breakEvenYears, null);
  const recovering = projectRooftop({
    ...scenario, subsidyInr: 150000, tariffInrPerKwh: 1400 / 4380, annualTariffGrowthPct: 20
  });
  assert.ok(recovering.projection[0].netInr < 0);
  assert.ok(recovering.projection[1].netInr > 0);
  nearly(recovering.breakEvenYears!, 1 - recovering.projection[0].netInr / recovering.projection[1].netInr);
});

test('discounting and IRR handle negative returns and non-conventional cash flows', () => {
  const negativeReturn = projectRooftop({
    ...scenario, loadLimitKw: 1, costInrPerKwp: 1000, subsidyEligible: false,
    financedPct: 0, annualMaintenancePct: 0, tariffInrPerKwh: 800 / 1460, years: 1, discountPct: 0
  });
  nearly(negativeReturn.npvInr, -200);
  nearly(negativeReturn.irrPct!, -20);
  const nonConventional = projectRooftop({
    ...scenario, subsidyEligible: false, financedPct: 0, annualMaintenancePct: 5,
    tariffInrPerKwh: 2, annualDegradationPct: 50, annualTariffGrowthPct: 0
  });
  assert.ok(nonConventional.projection[0].netInr > 0);
  assert.ok(nonConventional.projection[1].netInr < 0);
  assert.equal(nonConventional.irrPct, null);
});

test('both allocation rules conserve uneven household, roof and budget limits', () => {
  const group = [
    { id: 'a', subscribed: true, monthlyKwh: 15, maxInvestmentInr: 10000 },
    { id: 'b', subscribed: true, monthlyKwh: 220, maxInvestmentInr: 600 },
    { id: 'c', subscribed: true, monthlyKwh: 1000, maxInvestmentInr: 70000 },
    { id: 'd', subscribed: true, monthlyKwh: 80, maxInvestmentInr: 2000 },
    { id: 'e', subscribed: true, monthlyKwh: 0, maxInvestmentInr: 1000 },
    { id: 'f', subscribed: false, monthlyKwh: 500, maxInvestmentInr: 1000 }
  ];
  for (const rule of ['equal', 'demand'] as const) {
    for (const [roofSqFt, projectBudgetInr] of [[380, 0], [0, 40000], [380, 1], [9.5, 50000], [380, 40000]]) {
      const result = allocateCommunity({ ...shared, rule, households: group, roofSqFt, projectBudgetInr });
      const total = result.allocations.reduce((sum, row) => sum + row.investmentInr, 0);
      const tolerance = 1e-7;
      assert.ok(total <= projectBudgetInr + tolerance);
      assert.ok(result.capacityKwp * shared.roofSqFtPerKwp <= roofSqFt + tolerance);
      nearly(result.capacityKwp, Math.min(roofSqFt / 95, projectBudgetInr / 50000, 1.602));
      for (const row of result.allocations) {
        const household = group.find(member => member.id === row.id)!;
        assert.ok(household.subscribed && household.monthlyKwh > 0);
        assert.ok(row.capacityKwp > 0);
        assert.ok(row.capacityKwp * shared.annualYieldKwhPerKwp <= household.monthlyKwh * 12 + tolerance);
        assert.ok(row.investmentInr <= household.maxInvestmentInr + tolerance);
      }
    }
  }
});
