/** View-only projections of the frozen NG-Allen-1 report; no simulation or fit. */
export const MODEL_KEYS = ['nominal', 'constrained', 'wide', 'lif'] as const;
export type ModelKey = typeof MODEL_KEYS[number];
export const MODEL_LABELS: Record<ModelKey, string> = {
  nominal: 'Original LTS', constrained: 'Constrained LTS', wide: 'Wide LTS', lif: 'Fitted LIF',
};
export const METRICS = {
  loss: { label: 'Combined loss', unit: 'mV-equivalent', direction: 'lower', help: 'Voltage RMSE + 0.10 × spike count error (mV/Hz).' },
  rmse: { label: 'Voltage error', unit: 'mV', direction: 'lower', help: 'Root mean square error in paired 1 ms voltage bins.' },
  rateMAE: { label: 'Spike count error', unit: 'Hz', direction: 'lower', help: 'Absolute event count difference per one-second command.' },
  f1Active: { label: 'Active-event F1', unit: 'F1', direction: 'higher', help: 'Timing agreement within ±5 ms on commands with recorded events; silent recordings are excluded.' },
} as const;
export type EvidenceMetric = keyof typeof METRICS;
type Estimate = { mean: number | null; ci: (number | null)[]; n: number };
type Summary = Record<ModelKey, Record<EvidenceMetric, Estimate>>;
type Donor = { donor: number; arms: Record<ModelKey, Record<EvidenceMetric, number | null>> };
type Primary = { summaries: Summary; donors: Donor[] };
export function evidenceRows(primary: Primary, metric: EvidenceMetric, donor: number | null) {
  const selected = donor === null ? undefined : primary.donors.find(row => row.donor === donor);
  if (donor !== null && !selected) return [];
  return MODEL_KEYS.map(key => {
    const estimate = primary.summaries[key][metric];
    return {
      key, label: MODEL_LABELS[key],
      value: selected ? selected.arms[key][metric] : estimate.mean,
      interval: selected ? null : estimate.ci,
      n: selected ? null : estimate.n,
    };
  });
}
export function lossParts(primary: Primary) {
  return MODEL_KEYS.map(key => ({
    key, label: MODEL_LABELS[key], voltage: primary.summaries[key].rmse.mean!,
    weightedCount: .1 * primary.summaries[key].rateMAE.mean!,
    combined: primary.summaries[key].loss.mean!,
  }));
}
export function evidenceScale(values: (number | null)[], metric: EvidenceMetric) {
  if (metric === 'f1Active') return 1;
  return Math.max(1, ...values.filter((value): value is number => value !== null && Number.isFinite(value))) * 1.1;
}
