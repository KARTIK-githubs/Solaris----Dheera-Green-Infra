export const MAX_BILL_BYTES = 6 * 1024 * 1024;
const MAX_PIXELS = 14_000_000;
export const billFields = ['provider', 'billingPeriod', 'monthlyKwh', 'billInr', 'tariffInr', 'loadKw'] as const;
export type BillField = typeof billFields[number];
export type BillReview = Record<BillField, { value: string; source: 'detected' | 'ambiguous' | 'missing' | 'manual' }>;
export type BillInputs = { monthlyKwh: number; billInr: number; loadKw?: number; tariffInr?: number };
export type BillFormat = 'image/png' | 'image/jpeg' | 'application/pdf';

export function validateBillFile(bytes: Uint8Array, declaredMime: string): BillFormat {
  if (bytes.length > MAX_BILL_BYTES) throw new Error('Select a bill no larger than 6 MB.');
  const start = new TextDecoder().decode(bytes.subarray(0, 8));
  const end = new TextDecoder().decode(bytes.subarray(-1024));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (declaredMime === 'application/pdf' && /^%PDF-[12]\.\d/.test(start) && /%%EOF\s*$/.test(end)) return declaredMime;
  const dimensions = (width: number, height: number) => width > 0 && height > 0 && width <= 6000 && height <= 6000 && width * height <= MAX_PIXELS;
  if (declaredMime === 'image/png' && bytes.length >= 45
      && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a
      && view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452
      && view.getUint32(bytes.length - 8) === 0x49454e44
      && dimensions(view.getUint32(16), view.getUint32(20))) return declaredMime;
  if (declaredMime === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8
      && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9) {
    let permittedDimensions = false;
    for (let pos = 2; pos + 4 < bytes.length;) {
      if (bytes[pos++] !== 0xff) break;
      while (bytes[pos] === 0xff) pos++;
      const marker = bytes[pos++];
      if (marker === 0xda && permittedDimensions) return declaredMime;
      if (pos + 2 > bytes.length) break;
      const length = view.getUint16(pos);
      if (length < 2 || pos + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (length < 8 || !dimensions(view.getUint16(pos + 5), view.getUint16(pos + 3))) break;
        permittedDimensions = true;
      }
      pos += length;
    }
  }
  throw new Error('Use a valid, supported PNG, JPEG or PDF bill within the size and image limits.');
}

const tariff = /(?:energy\s+tariff|tariff\s+rate|rate\s+per\s+(?:unit|kwh))\s*[:=]?\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(?:unit|kwh)\b|per\s+(?:unit|kwh)\b)/i;
const consumption = /(?:(?:units\s+(?:consumed|billed)|consumption|(?:billed\s+)?energy\s+consumed)\s*[:=]?\s*([\d,]+(?:\.\d+)?)\s*(?:kwh|units)\b|(?:units\s+(?:consumed|billed)|consumption|(?:billed\s+)?energy\s+consumed)\s*\(\s*kwh\s*\)\s*[:=]?\s*([\d,]+(?:\.\d+)?)(?![\d,.]))/i;
const billAmount = /(?:total\s+(?:bill\s+)?amount\s+(?:due|payable)|amount\s+payable|total\s+bill\s+amount)\s*[:=]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)(?![\d,.])/i;
const load = /(?:sanctioned|connected)\s+load\s*[:=]?\s*(\d+(?:\.\d+)?)\s*k\s*w\b/i;
const period = /(?:billing|bill)\s+period\s*[:=]?\s*(\d{1,4}[/.\-]\d{1,2}[/.\-]\d{2,4})\s*(?:to|–|—|\s-\s)\s*(\d{1,4}[/.\-]\d{1,2}[/.\-]\d{2,4})/i;
const providers: [RegExp, string][] = [
  [/\b(?:brpl|bses rajdhani(?: power)?)\b/i, 'BSES Rajdhani'],
  [/\b(?:bypl|bses yamuna(?: power)?)\b/i, 'BSES Yamuna'],
  [/\b(?:tpddl|tata power delhi distribution)\b/i, 'Tata Power Delhi Distribution'],
  [/\b(?:ndmc|new delhi municipal council)\b/i, 'NDMC']
];
const maxValues = { monthlyKwh: 100_000_000, billInr: 100_000_000, tariffInr: 1000, loadKw: 100_000 };

function numeric(value: string, max: number): number | undefined {
  if (!/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value.trim())) return undefined;
  const parsed = Number(value.replaceAll(',', ''));
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : undefined;
}

export function extractBill(text: string): BillReview {
  const bounded = text.slice(0, 40_000);
  const candidates: Record<BillField, Set<string>> = {
    provider: new Set(), billingPeriod: new Set(), monthlyKwh: new Set(),
    billInr: new Set(), tariffInr: new Set(), loadKw: new Set()
  };
  for (const [pattern, provider] of providers) if (pattern.test(bounded)) candidates.provider.add(provider);
  for (const line of bounded.split(/\r?\n/)) {
    const range = period.exec(line);
    if (range) candidates.billingPeriod.add(`${range[1]} to ${range[2]}`);
    for (const [key, pattern] of [['monthlyKwh', consumption], ['billInr', billAmount], ['tariffInr', tariff], ['loadKw', load]] as const) {
      for (const match of line.matchAll(new RegExp(pattern.source, 'gi'))) {
        const value = numeric(match[1] ?? match[2], maxValues[key]);
        if (value !== undefined) candidates[key].add(String(value));
      }
    }
  }
  return Object.fromEntries(billFields.map(key => {
    const set = candidates[key];
    return [key, set.size === 1 ? { value: [...set][0], source: 'detected' } :
      { value: '', source: set.size ? 'ambiguous' : 'missing' }];
  })) as BillReview;
}

export function confirmBill(review: BillReview): BillInputs {
  const parse = (field: keyof typeof maxValues) => {
    const value = review[field].value.trim();
    if (!value) return undefined;
    const result = numeric(value, maxValues[field]);
    if (result === undefined || (field === 'loadKw' && result === 0)) throw new Error('Correct the bill inputs before confirming.');
    return result;
  };
  const monthlyKwh = parse('monthlyKwh');
  const billInr = parse('billInr');
  if (monthlyKwh === undefined || monthlyKwh === 0 || billInr === undefined) {
    throw new Error('Enter positive monthly usage in kWh and a valid total bill amount.');
  }
  return { monthlyKwh, billInr, loadKw: parse('loadKw'), tariffInr: parse('tariffInr') };
}
