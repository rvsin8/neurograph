import { EXPERIMENTS, type ExperimentId, type SweepPoint } from '../sim/experiments.ts';
import { POPULATIONS } from '../sim/cells.ts';
import { DT } from '../sim/circuit/build.ts';
import type { Recorder } from '../sim/recorder.ts';
import { SETTLE_STEPS } from '../sim/session.ts';
import type { LabState } from './store.ts';

const revision = process.env.NEXT_PUBLIC_REVISION ?? 'unknown';
const release = process.env.NEXT_PUBLIC_RELEASE ?? 'unknown';

/** Everything needed to repeat a run, as URL parameters. */
export function encodeSetup(s: Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values'>): URLSearchParams {
  const q = new URLSearchParams({ circuit: String(s.circuitSeed), noise: String(s.noiseSeed), experiment: s.experiment ?? 'free' });
  if (s.experiment) for (const [k, v] of Object.entries(s.values[s.experiment])) q.set(k, String(v));
  return q;
}

/** Values that name a population, stored as its index */
const POPULATION_VALUES = ['pre', 'post', 'cells'];

const seed = (text: string | null, fallback: number): number => {
  const v = Number(text);
  return text && Number.isInteger(v) && v >= 1 && v <= 999999 ? v : fallback;
};

/** Read a set-up back, ignoring anything unknown or out of range. */
export function decodeSetup(q: URLSearchParams, s: Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values'>): Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values'> {
  const name = q.get('experiment');
  const experiment = name === 'free' ? null : name && Object.hasOwn(EXPERIMENTS, name) ? (name as ExperimentId) : s.experiment;
  const values = { ...s.values };
  if (experiment) {
    const next = { ...values[experiment] };
    for (const p of EXPERIMENTS[experiment].params) {
      const v = Number(q.get(p.key));
      if (q.has(p.key) && Number.isFinite(v)) next[p.key] = Math.min(p.max, Math.max(p.min, v));
    }
    for (const k of POPULATION_VALUES) {
      const v = Number(q.get(k));
      if (k in next && q.has(k) && Number.isInteger(v) && v >= 0 && v < POPULATIONS.length) next[k] = v;
    }
    values[experiment] = next;
  }
  return { circuitSeed: seed(q.get('circuit'), s.circuitSeed), noiseSeed: seed(q.get('noise'), s.noiseSeed), experiment, values };
}

export function shareLink(s: LabState): string {
  return `${location.origin}${location.pathname}?${encodeSetup(s)}`;
}

const toMs = (step: number): number => Math.round(step * DT * 10) / 10;

/** Everything that went into a run and every spike that came out of it. */
export function runRecord(s: Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values' | 'session'>) {
  const { session } = s;
  if (!session) return null;
  const spikes = (r: Recorder) => ({ cell: [...r.spikeCell], ms: r.spikeStep.map(toMs) });
  return {
    format: 'neurograph-run-1',
    revision, release,
    circuitSeed: s.circuitSeed,
    noiseSeed: s.noiseSeed,
    stepMs: DT,
    settledMs: toMs(SETTLE_STEPS),
    experiment: s.experiment,
    defaultPrediction: s.experiment ? EXPERIMENTS[s.experiment].hypothesis : null,
    values: s.experiment ? s.values[s.experiment] : null,
    simulatedMs: toMs(session.head),
    recordedFromMs: toMs(session.rec.firstStep),
    interventions: session.log.map(({ at, ...iv }) => ({ atMs: toMs(at), ...iv, ...('duration' in iv ? { duration: toMs(iv.duration) } : {}) })),
    fingerprint: { test: session.test.fingerprint, control: session.control.fingerprint },
    cells: session.circuit.cells.map((c) => c.label),
    spikes: { test: spikes(session.rec), control: spikes(session.ctl) },
  };
}

/** Repeated runs as a spreadsheet: one line per measure and per value tried. */
export function batchCSV(s: Pick<LabState, 'circuitSeed' | 'noiseSeed' | 'experiment' | 'values'>, points: SweepPoint[]): string {
  if (!s.experiment) return '';
  const values = s.values[s.experiment];
  const swept = EXPERIMENTS[s.experiment].params[0].key;
  const keys = Object.keys(values);
  const quote = (x: string | number): string => (/[",]/.test(String(x)) ? `"${x}"` : String(x));
  const round = (x: number): string => (Number.isFinite(x) ? String(Number(x.toPrecision(6))) : '');
  const lines = points.flatMap(({ value, rows }) =>
    rows.map((r) => [
      s.experiment!,
      s.circuitSeed,
      s.noiseSeed,
      r.n,
      ...keys.map((k) => (k === swept ? value : POPULATION_VALUES.includes(k) ? POPULATIONS[values[k]].key : values[k])),
      r.label,
      r.unit,
      round(r.control),
      round(r.test),
      round(r.diff),
      round(r.ci),
      revision, release,
    ]),
  );
  const head = ['experiment', 'circuit_seed', 'first_noise_seed', 'runs', ...keys, 'measure', 'unit', 'control', 'test', 'difference', 'ci95_half_width', 'revision', 'release'];
  return [head, ...lines].map((l) => l.map(quote).join(',')).join('\n') + '\n';
}
