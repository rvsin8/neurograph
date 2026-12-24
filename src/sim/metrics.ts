import { POPULATIONS } from './cells.ts';
import { DT, type Circuit } from './circuit/build.ts';
import { CH, FRAME_STEPS, type Recorder } from './recorder.ts';

export const ms = (t: number): number => Math.round(t / DT);

/** Spikes per population in [a, b), steps. */
export function popCounts(rec: Recorder, circuit: Circuit, a: number, b: number): number[] {
  const out = new Array<number>(POPULATIONS.length).fill(0);
  for (let k = rec.logIndex(a); k < rec.spikeStep.length && rec.spikeStep[k] < b; k++) {
    out[circuit.cells[rec.spikeCell[k]].pop]++;
  }
  return out;
}

/** Mean firing rate per cell in Hz for each population over [a, b), steps. */
export function popRates(rec: Recorder, circuit: Circuit, a: number, b: number): number[] {
  const span = Math.max(1, Math.min(b, rec.head) - a) * DT * 1e-3;
  return popCounts(rec, circuit, a, b).map((c, p) => c / POPULATIONS[p].count / span);
}

/** Time constant of the kernel behind every plotted firing rate, ms */
export const RATE_TAU = 4;

/**
 * Firing rate per cell in Hz at each recorded frame in [f0, f1].
 *
 * Spikes are smoothed with the alpha kernel t exp(-t / tau) / tau^2, which
 * looks only backward: the value at a moment never depends on later spikes.
 */
export function rateTrace(rec: Recorder, cells: number[], f0: number, f1: number): Float64Array {
  const warm = Math.ceil((RATE_TAU * 9) / (FRAME_STEPS * DT));
  const a = Math.max(rec.firstFrame, f0 - warm);
  const n = f1 - a + 1;
  const out = new Float64Array(Math.max(0, f1 - f0 + 1));
  if (n <= 0 || cells.length === 0) return out;
  const spikes = new Float64Array(n);
  for (const c of cells) {
    const list = rec.byCell[c];
    for (let k = rec.spikesUpTo(c, a * FRAME_STEPS - 1); k < list.length; k++) {
      const f = Math.floor(list[k] / FRAME_STEPS) + 1 - a;
      if (f >= n) break;
      if (f >= 0) spikes[f]++;
    }
  }
  const dt = FRAME_STEPS * DT;
  const keep = Math.exp(-dt / RATE_TAU);
  const perSpike = 1000 / (cells.length * RATE_TAU);
  let x = 0;
  let y = 0;
  for (let f = 0; f < n; f++) {
    // Exact update of a two-stage exponential filter over one frame.
    y = (y + (x * dt) / RATE_TAU) * keep;
    x = x * keep + spikes[f] * perSpike;
    if (f + a >= f0) out[f + a - f0] = y;
  }
  return out;
}

export interface Recruitment {
  /** Fraction of the population that fired at least once in the window */
  fraction: number;
  /** Median time to first spike after `a`, ms. NaN if fewer than half fired. */
  latency: number;
}

export function recruitment(rec: Recorder, circuit: Circuit, a: number, b: number): Recruitment[] {
  const first: number[][] = POPULATIONS.map(() => []);
  for (const c of circuit.cells) {
    const list = rec.byCell[c.id];
    const k = rec.spikesUpTo(c.id, a - 1);
    if (k < list.length && list[k] < b) first[c.pop].push((list[k] - a) * DT);
  }
  return first.map((l, p) => {
    const N = POPULATIONS[p].count;
    l.sort((x, y) => x - y);
    // Median over the whole population, counting silent cells as "later than the window".
    const mid = Math.ceil(N / 2) - 1;
    return { fraction: l.length / N, latency: mid < l.length ? l[mid] : NaN };
  });
}

/**
 * Synchrony of membrane potential, 0 (independent) to 1 (locked), after Golomb
 * and Rinzel (1994): the square root of the variance of the population mean over
 * the mean of the single-cell variances.
 */
export function synchrony(rec: Recorder, cells: number[], a: number, b: number): number {
  const f0 = Math.max(rec.firstFrame, Math.ceil(a / FRAME_STEPS));
  const f1 = Math.min(rec.frameCount, Math.floor(b / FRAME_STEPS));
  const T = f1 - f0;
  if (T < 40) return NaN;
  let popSum = 0;
  let popSq = 0;
  const sum = new Float64Array(cells.length);
  const sq = new Float64Array(cells.length);
  for (let f = f0; f < f1; f++) {
    let m = 0;
    for (let i = 0; i < cells.length; i++) {
      const v = rec.sample(cells[i], CH.v, f);
      sum[i] += v;
      sq[i] += v * v;
      m += v;
    }
    m /= cells.length;
    popSum += m;
    popSq += m * m;
  }
  const varPop = popSq / T - (popSum / T) ** 2;
  let varCells = 0;
  for (let i = 0; i < cells.length; i++) varCells += sq[i] / T - (sum[i] / T) ** 2;
  varCells /= cells.length;
  return varCells > 0 ? Math.sqrt(Math.max(0, varPop / varCells)) : 0;
}

/** Mean excitatory and inhibitory conductance onto a set of cells over [a, b), nS. */
export function meanConductance(rec: Recorder, cells: number[], a: number, b: number): { gE: number; gI: number } {
  const f0 = Math.max(rec.firstFrame, Math.ceil(a / FRAME_STEPS));
  const f1 = Math.min(rec.frameCount, Math.floor(b / FRAME_STEPS));
  let e = 0;
  let i = 0;
  for (let f = f0; f < f1; f++) {
    for (const c of cells) {
      e += rec.sample(c, CH.gE, f);
      i += rec.sample(c, CH.gI, f);
    }
  }
  const m = Math.max(1, (f1 - f0) * cells.length);
  return { gE: e / m, gI: i / m };
}

export interface Paired {
  n: number;
  test: number;
  control: number;
  diff: number;
  /** Half-width of the 95% confidence interval of the paired difference */
  ci: number;
}

/** Two-sided 95% Student t quantiles for n - 1 degrees of freedom, n = 2..31. */
const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11,
  2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];

export function paired(test: number[], control: number[]): Paired {
  const keep = test.map((t, i) => [t, control[i]]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  const n = keep.length;
  if (n === 0) return { n, test: NaN, control: NaN, diff: NaN, ci: NaN };
  const mt = keep.reduce((s, q) => s + q[0], 0) / n;
  const mc = keep.reduce((s, q) => s + q[1], 0) / n;
  const d = keep.map((q) => q[0] - q[1]);
  const md = mt - mc;
  const sd = Math.sqrt(d.reduce((s, x) => s + (x - md) ** 2, 0) / Math.max(1, n - 1));
  const t = n > 1 ? (T95[n - 2] ?? 1.96) : NaN;
  return { n, test: mt, control: mc, diff: md, ci: (t * sd) / Math.sqrt(n) };
}
