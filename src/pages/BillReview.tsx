import { useState } from 'react';
import { billFields, confirmBill, extractBill, type BillInputs, type BillReview } from '../utils/billExtraction';

const labels = {
  provider: 'Electricity provider', billingPeriod: 'Billing period', monthlyKwh: 'Monthly consumption (kWh)',
  billInr: 'Total bill (₹)', tariffInr: 'Explicit tariff (₹/kWh)', loadKw: 'Sanctioned load (kW)'
};
const provenance = { detected: 'Detected · verify', ambiguous: 'Conflicting values · enter manually',
  missing: 'Missing', manual: 'Manually entered' };

export function BillReviewPanel({ onConfirm }: { onConfirm: (inputs: BillInputs) => void }) {
  const [review, setReview] = useState<BillReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  async function extract(file: File) {
    setBusy(true);
    setError('');
    setReview(null);
    setConfirmed(false);
    try {
      const { readBill } = await import('../services/billOcr');
      setReview(await readBill(file));
    } catch {
      setError('The bill could not be read. Use a clear PNG or JPEG, a text PDF, or enter the values manually.');
    } finally {
      setBusy(false);
    }
  }

  return <details className="rounded-lg border border-[#CBD2CA] bg-[#F4F5F0] p-4 text-[#0F2D24]">
    <summary className="cursor-pointer font-headline font-semibold">Use an electricity bill</summary>
    <div className="mt-3 space-y-3">
      <p className="text-sm">Bills are processed in this browser and never uploaded. Use a PNG, JPEG or text PDF up to 6 MB. Verify that usage represents one month before applying it.</p>
      <label className="block text-sm font-semibold">Select a bill
        <input className="mt-1 block w-full text-sm" type="file" accept="image/png,image/jpeg,application/pdf" disabled={busy}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void extract(file);
          }} />
      </label>
      <button type="button" disabled={busy} className="text-sm font-semibold underline" onClick={() => {
        setReview(extractBill(''));
        setConfirmed(false);
        setError('');
      }}>Enter bill values manually</button>
      {busy && <p role="status" className="text-sm">Reading the bill locally…</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {review && <>
        <div className="grid gap-3 sm:grid-cols-2">
          {billFields.map(field => <label key={field} className="grid gap-1 text-sm font-semibold">
            {labels[field]}
            <input className="rounded border border-[#CBD2CA] bg-white px-2 py-1" maxLength={60} value={review[field].value}
              onChange={event => {
                const value = event.target.value;
                setReview(previous => previous && { ...previous, [field]: { value, source: 'manual' } });
                setConfirmed(false);
                setError('');
              }} />
            <span className="text-xs font-normal">{provenance[review[field].source]}</span>
          </label>)}
        </div>
        <p className="text-xs">Provider and period are for review only. Solaris applies only the confirmed numbers. Blank optional fields leave the current calculator assumptions in place.</p>
        <button type="button" className="rounded bg-[#0F2D24] px-3 py-2 text-sm font-semibold text-white"
          onClick={() => {
            try {
              onConfirm(confirmBill(review));
              setError('');
              setConfirmed(true);
            } catch (problem) {
              setConfirmed(false);
              setError(problem instanceof Error ? problem.message : 'Correct the values before confirming.');
            }
          }}>Confirm and apply to current assessment</button>
        {confirmed && <p role="status" className="text-sm">Confirmed bill inputs applied to the current assessment.</p>}
      </>}
    </div>
  </details>;
}
