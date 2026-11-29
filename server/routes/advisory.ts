import type { AccountRole } from '../auth/models.js';
import { projectRooftop, type RooftopScenarioInput } from '../../src/utils/solarScenario.js';
import { onlyKeys } from '../validation.js';

const qualitativeAdvice = {
  survey: 'Confirm roof area, shading and orientation with a site assessment before relying on the generation estimate.',
  finance: 'Compare cash flows under lower savings and higher maintenance costs before committing to financing. Verify tariff and subsidy assumptions independently.',
  alternatives: 'Compare a smaller rooftop design or community participation if the roof, load limit or upfront investment constrains the project.',
  community: 'Compare the allocation rules against household demand and caps. Participation, roof space and available budget can change the feasible allocation.',
  grid: 'Confirm the applicable interconnection and billing rules with the local provider. The planning scenario does not establish eligibility or credit terms.'
};
type Focus = keyof typeof qualitativeAdvice;
const owns = (value: string): value is Focus => Object.hasOwn(qualitativeAdvice, value);

export function topicFor(prompt: string): Focus {
  if (/vnm|derc|discom|grid|regulat/i.test(prompt)) return 'grid';
  if (/communit|allocation|solver|optimis/i.test(prompt)) return 'community';
  if (/finance|payback|emi|savings|loan|irr|npv|tariff|subsid/i.test(prompt)) return 'finance';
  if (/alternative|compare/i.test(prompt)) return 'alternatives';
  return 'survey';
}

export function adviceFor(focus: Focus) {
  return qualitativeAdvice[focus];
}

export async function selectAdviceFocus(apiKey: string, role: AccountRole, topic: Focus): Promise<Focus> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5500),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b', max_completion_tokens: 192,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `The authenticated audience is a Solaris ${role}. Return JSON with only the key "focus", whose value is one of survey, finance, alternatives, community or grid. Pick an advisory emphasis for the fixed topic. Do not include any other content.` },
          { role: 'user', content: `Solaris advisory topic: ${topic}` }
        ]
      })
    });
    if (attempt === 0 && [502, 503, 504].includes(response.status)) {
      await response.body?.cancel();
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Provider unavailable.');
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.length > 256) break;
    const choice: unknown = JSON.parse(content);
    if (onlyKeys(choice, ['focus']) && typeof choice.focus === 'string' && owns(choice.focus)) {
      return choice.focus;
    }
    break;
  }
  throw new Error('Provider returned no valid advisory focus.');
}

const fields: (keyof RooftopScenarioInput)[] = [
  'monthlyKwh', 'roofSqFt', 'roofSqFtPerKwp', 'loadLimitKw', 'dailyIrradiationKwhM2',
  'performanceRatioPct', 'tariffInrPerKwh', 'costInrPerKwp', 'subsidyEligible', 'subsidyInr',
  'financedPct', 'interestPct', 'loanMonths', 'annualMaintenancePct', 'annualTariffGrowthPct',
  'annualDegradationPct', 'discountPct', 'years'
];

export function describeRooftop(value: unknown, staff: boolean) {
  if (!onlyKeys(value, fields) || typeof value.subsidyEligible !== 'boolean') throw new Error('Invalid scenario.');
  const model = projectRooftop(value as unknown as RooftopScenarioInput);
  const format = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const money = (value: number) => `₹${format(value)}`;
  const rows = [
    `Capacity: ${format(model.capacityKwp)} kWp under the entered demand, roof and load constraints.`,
    `First-year generation: ${format(model.firstYearGenerationKwh)} kWh. Required roof: ${format(model.requiredRoofSqFt)} sq ft.`,
    `First-year modeled gross savings: ${money(model.projection[0].savingsInr)}. Net investment: ${money(model.netInvestmentInr)}. Applied subsidy assumption: ${money(model.subsidyAppliedInr)}.`,
    `Monthly EMI: ${money(model.emiInr)}. Net present value: ${money(model.npvInr)}. IRR: ${model.irrPct === null ? 'not applicable' : format(model.irrPct) + '%'}.`,
    `Simple payback: ${model.simplePaybackYears === null ? 'not available' : format(model.simplePaybackYears) + ' years'}, using first-year savings minus maintenance before financing.`,
    'These are planning estimates based on entered assumptions. Confirm site irradiation, tilt, shading, tariff, financing and documented subsidy eligibility before relying on them.'
  ];
  if (staff) rows.unshift('Staff draft for review. Verify the bill period, actual roof measurements, load limit, tariff and financing assumptions before sharing.');
  return rows.join('\n\n');
}
