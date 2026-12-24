import { EXPERIMENTS, type ExperimentId } from '../sim/experiments.ts';
import type { LabState } from './store.ts';

/** Everything needed to repeat a run, as URL parameters. */
export function encodeSetup(s: Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values'>): URLSearchParams {
  const q = new URLSearchParams({ circuit: String(s.circuitSeed), noise: String(s.noiseSeed), experiment: s.experiment ?? 'free' });
  if (s.experiment) for (const [k, v] of Object.entries(s.values[s.experiment])) q.set(k, String(v));
  return q;
}

const seed = (text: string | null, fallback: number): number => {
  const v = Number(text);
  return text && Number.isInteger(v) && v >= 1 && v <= 999999 ? v : fallback;
};

/** Read a set-up back, ignoring anything unknown or out of range. */
export function decodeSetup(q: URLSearchParams, s: Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values'>): Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values'> {
  const name = q.get('experiment');
  const experiment = name === 'free' ? null : name && name in EXPERIMENTS ? (name as ExperimentId) : s.experiment;
  const values = { ...s.values };
  if (experiment) {
    const next = { ...values[experiment] };
    for (const p of EXPERIMENTS[experiment].params) {
      const v = Number(q.get(p.key));
      if (q.has(p.key) && Number.isFinite(v)) next[p.key] = Math.min(p.max, Math.max(p.min, v));
    }
    for (const k of ['pre', 'post']) {
      const v = Number(q.get(k));
      if (k in next && q.has(k) && Number.isInteger(v) && v >= 0 && v < 8) next[k] = v;
    }
    values[experiment] = next;
  }
  return { circuitSeed: seed(q.get('circuit'), s.circuitSeed), noiseSeed: seed(q.get('noise'), s.noiseSeed), experiment, values };
}

export function shareLink(s: LabState): string {
  return `${location.origin}${location.pathname}?${encodeSetup(s)}`;
}
