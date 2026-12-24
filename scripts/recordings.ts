/**
 * Compare the model with published recordings.
 *   node scripts/recordings.ts [folder] [circuit] [noise seeds] [share]
 *   node scripts/recordings.ts [folder] 1-12 [noise seeds]
 *
 * The second form repeats the comparison in a range of circuits and writes
 * only circuits.json. With a share from 0 to 1, that part of the inhibitory background is handed
 * over to the interneurons of the slice first (see `handOver`). This tests an
 * explanation and is not the model that the application shows.
 *
 * The protocol and the rules are described in docs/VALIDATION.md, the numbers
 * and the verdict functions are in src/sim/published.ts. The table is printed
 * and written to recordings.csv and recordings.json, which the application
 * reads, and everything measured to measurements.json. All go to
 * docs/validation unless another folder is given.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BACKGROUND, POP_INDEX, POPULATIONS, SYNAPSE } from '../src/sim/cells.ts';
import { buildCircuit, DT, type Circuit } from '../src/sim/circuit/build.ts';
import { Engine } from '../src/sim/engine.ts';
import { ms, paired } from '../src/sim/metrics.ts';
import {
  CHARGE, judgeChange, judgeRange, MOORE, PAIRS, PERTURBATIONS, RECORDED, STUDIES, UNITARY, wilson, type Comparison, type Perturbation, type StudyId, type Verdict,
} from '../src/sim/published.ts';

const SETTLE = ms(200);
const E_KEYS = ['L23E', 'L4E', 'L5E'];
const cellsOf = (c: Circuit, ...keys: string[]): number[] => c.cells.filter((q) => keys.includes(POPULATIONS[q.pop].key)).map((q) => q.id);
const mean = (x: number[]): number => x.reduce((s, q) => s + q, 0) / x.length;
const sum = (counts: Float64Array, cells: number[]): number => cells.reduce((s, i) => s + counts[i], 0);

interface Current {
  cells: number[];
  amplitude: number;
  /** Steps from the end of the settling period */
  from: number;
  to: number;
}

/** Spikes per cell in [a, b) of one run. */
function count(c: Circuit, seed: number, currents: Current[], a: number, b: number, onStep?: (e: Engine) => void, cut?: string): Float64Array {
  const e = new Engine(c, seed);
  if (keepBackground) e.scaleBackgroundInhibition(keepBackground);
  e.settle(SETTLE);
  if (cut) POPULATIONS.forEach((_, post) => e.apply({ kind: 'pathway', at: 0, pre: POP_INDEX[cut], post, scale: 0, arm: 'test' }));
  for (const q of currents) {
    if (q.amplitude !== 0) e.apply({ kind: 'stimulus', at: q.from, duration: q.to - q.from, amplitude: q.amplitude, targets: q.cells, arm: 'test' });
  }
  const out = new Float64Array(e.n);
  while (e.stepIndex < b) {
    e.step();
    if (e.stepIndex <= a) continue;
    for (let j = 0; j < e.firedCount; j++) out[e.fired[j]]++;
    onStep?.(e);
  }
  return out;
}

/**
 * The current at which `response` comes within half a percent of `goal`.
 * The response must rise with the current. False position, Illinois variant.
 */
function calibrate(goal: number, lo: number, hi: number, response: (amplitude: number) => number): number {
  let [a, b] = [lo, hi];
  let [fa, fb] = [response(a) - goal, response(b) - goal];
  let last = 0;
  for (let k = 0; k < 14; k++) {
    // The ends are far apart at first, where the curve is flat: halve before interpolating.
    const x = k < 2 ? (a + b) / 2 : (a * fb - b * fa) / (fb - fa);
    const f = response(x) - goal;
    if (Math.abs(f) <= 0.005 * goal) return x;
    if (f < 0) {
      [a, fa] = [x, f];
      if (last < 0) fb /= 2;
    } else {
      [b, fb] = [x, f];
      if (last > 0) fa /= 2;
    }
    last = f;
  }
  return Math.abs(fa) < Math.abs(fb) ? a : b;
}

const LONG = { from: 0, a: ms(100), b: ms(4100) };

/** Light on one interneuron type: match the published change in its own firing, read out the others. */
function perturb(c: Circuit, p: Perturbation, seeds: number) {
  const target = cellsOf(c, p.target);
  const readout = cellsOf(c, p.readout);
  const l4 = cellsOf(c, 'L4E');
  const seconds = (LONG.b - LONG.a) * DT * 1e-3;
  const total = (n: number, currents: Current[], cells: number[]): number => {
    let s = 0;
    for (let k = 1; k <= n; k++) s += sum(count(c, k, currents, LONG.a, LONG.b), cells);
    return s;
  };
  const into = (cells: number[], amplitude: number): Current => ({ cells, amplitude, from: LONG.from, to: LONG.b });
  const rate = (spikes: number, n: number, cells: number[]): number => spikes / n / cells.length / seconds;

  // Responses to a stimulus: a steady current into layer 4 sets the published rate of the target cells.
  const drive = p.targetRate === undefined ? 0 : calibrate(p.targetRate, -100, 100, (x) => rate(total(seeds, [into(l4, x)], target), seeds, target));
  const base = [into(l4, drive)];
  const before = total(seeds, base, target);
  const goal = before * (1 + p.dose);
  // A full block needs only "no spikes left", for which any strong current will do.
  const current = p.dose <= -1 ? -1000 : calibrate(goal, p.dose < 0 ? -200 : 0, p.dose < 0 ? 0 : 200, (x) => total(seeds, [...base, into(target, x)], target));

  const test: Float64Array[] = [];
  const control: Float64Array[] = [];
  for (let k = 1; k <= seeds; k++) {
    control.push(count(c, k, base, LONG.a, LONG.b));
    test.push(count(c, k, [...base, into(target, current)], LONG.a, LONG.b));
  }
  const change = (cells: number[]) => {
    const r = paired(test.map((x) => sum(x, cells) / cells.length / seconds), control.map((x) => sum(x, cells) / cells.length / seconds));
    return { control: r.control, test: r.test, change: r.diff / r.control, ci: r.ci / r.control };
  };
  return {
    id: p.id,
    drive,
    current,
    target: change(target),
    readout: change(readout),
    all: Object.fromEntries(POPULATIONS.map((q) => [q.key, change(cellsOf(c, q.key))])),
  };
}

/** Undisturbed activity: rates, their spread, irregularity, balance onto layer 5. */
function rest(c: Circuit, seeds: number) {
  const n = c.cells.length;
  const seconds = (LONG.b - LONG.a) * DT * 1e-3;
  const total = new Float64Array(n);
  const intervals: number[][] = Array.from({ length: n }, () => []);
  const l5 = cellsOf(c, 'L5E');
  let gE = 0;
  let gI = 0;
  for (let k = 1; k <= seeds; k++) {
    const last = new Float64Array(n).fill(-1);
    const x = count(c, k, [], LONG.a, LONG.b, (e) => {
      for (let j = 0; j < e.firedCount; j++) {
        const i = e.fired[j];
        if (last[i] >= 0) intervals[i].push(e.stepIndex - last[i]);
        last[i] = e.stepIndex;
      }
      if (e.stepIndex % 10 === 0) {
        for (const i of l5) {
          gE += e.gE[i];
          gI += e.gI[i];
        }
      }
    });
    for (let i = 0; i < n; i++) total[i] += x[i];
  }
  const rates = Array.from(total, (x) => x / seeds / seconds);
  const cv = intervals.map((l) => {
    if (l.length < 20) return NaN;
    const m = mean(l);
    return Math.sqrt(mean(l.map((x) => (x - m) ** 2))) / m;
  });
  return {
    rates: Object.fromEntries(POPULATIONS.map((p) => [p.key, cellsOf(c, p.key).map((i) => rates[i])])),
    cv: Object.fromEntries(POPULATIONS.map((p) => [p.key, cellsOf(c, p.key).map((i) => cv[i]).filter(Number.isFinite)])),
    balance: gI / gE,
  };
}

const VOLLEY = { on: ms(50), width: ms(15), amplitude: 320 };
const volley = (c: Circuit): Current => ({ cells: cellsOf(c, 'L4E'), amplitude: VOLLEY.amplitude, from: VOLLEY.on, to: VOLLEY.on + VOLLEY.width });

/** The default volley, many times: when each cell responds, and how strongly. */
function evoked(c: Circuit, trials: number) {
  const n = c.cells.length;
  const span = 110;
  const bins = Array.from({ length: n }, () => new Float64Array(span));
  for (let k = 1; k <= trials; k++) {
    count(c, k, [volley(c)], 0, ms(span), (e) => {
      const b = Math.floor(((e.stepIndex - 1) * DT));
      for (let j = 0; j < e.firedCount; j++) bins[e.fired[j]][b]++;
    });
  }
  const latency = (x: Float64Array): number => {
    const smooth = Array.from(x, (_, i) => (x[Math.max(0, i - 1)] + x[i] + x[Math.min(span - 1, i + 1)]) / 3 / trials);
    const base = mean(smooth.slice(5, 48));
    const noise = Math.sqrt(mean(smooth.slice(5, 48).map((q) => (q - base) ** 2)));
    const peak = Math.max(...smooth.slice(50, 110));
    if (peak - base < Math.max(4 * noise, 0.01)) return NaN;
    const half = base + (peak - base) / 2;
    const i = smooth.findIndex((q, t) => t >= 50 && q >= half);
    // Interpolate between the centres of neighbouring bins.
    return i - 1 + (half - smooth[i - 1]) / (smooth[i] - smooth[i - 1]) + 0.5 - 50;
  };
  // Extra spikes in 50 ms, after subtracting the rate of the 50 ms before.
  const extra = (x: Float64Array): number => (x.slice(50, 100).reduce((s, q) => s + q, 0) - x.slice(0, 50).reduce((s, q) => s + q, 0)) / trials;
  return Object.fromEntries(
    POPULATIONS.map((p) => {
      const cells = cellsOf(c, p.key);
      return [p.key, { latency: cells.map((i) => latency(bins[i])).filter(Number.isFinite), extra: cells.map((i) => extra(bins[i])), cells: cells.length }];
    }),
  );
}

/** One current into all PV cells around the volley. */
function allPV(c: Circuit, trials: number) {
  const pv = cellsOf(c, 'L23PV', 'L4PV', 'L5PV');
  const [a, b] = [VOLLEY.on, VOLLEY.on + ms(100)];
  const run = (n: number, x: number): Float64Array[] => Array.from({ length: n }, (_, k) => count(c, k + 1, [volley(c), { cells: pv, amplitude: x, from: 0, to: b }], a, b));
  const spikes = (l: Float64Array[], ...keys: string[]): number[] => l.map((x) => sum(x, cellsOf(c, ...keys)));
  const control = run(trials, 0);
  const goal = mean(spikes(control, 'L4PV')) * (1 + MOORE.dose);
  const current = calibrate(goal, -400, 0, (x) => mean(spikes(run(trials, x), 'L4PV')));
  const test = run(trials, current);
  const change = (...keys: string[]) => {
    const r = paired(spikes(test, ...keys), spikes(control, ...keys));
    return { change: r.diff / r.control, ci: r.ci / r.control };
  };
  return { current, target: change('L4PV'), excitatory: change(...E_KEYS), upperPV: change('L23PV'), all: Object.fromEntries(POPULATIONS.map((q) => [q.key, change(q.key)])) };
}

/** Weak drive to every inhibitory cell. */
function allInhibitory(c: Circuit, seeds: number) {
  const inh = c.cells.filter((q) => q.sign < 0).map((q) => q.id);
  const upper = cellsOf(c, 'L23PV', 'L23SST');
  const seconds = (LONG.b - LONG.a) * DT * 1e-3;
  const currents = [0, 10, 20, 40, 80];
  const rates = currents.map((x) =>
    Array.from({ length: seeds }, (_, k) => {
      const r = count(c, k + 1, [{ cells: inh, amplitude: x, from: 0, to: LONG.b }], LONG.a, LONG.b);
      return { upper: sum(r, upper) / upper.length / seconds, e: sum(r, cellsOf(c, 'L23E')) / 28 / seconds };
    }),
  );
  // Least-squares slope through 0, 10 and 20 pA, seed by seed.
  const slope = Array.from({ length: seeds }, (_, k) => (rates[2][k].upper - rates[0][k].upper) / 20);
  const r = paired(slope, slope.map(() => 0));
  return { currents, upper: rates.map((l) => mean(l.map((q) => q.upper))), upperE: rates.map((l) => mean(l.map((q) => q.e))), slope: r.diff, ci: r.ci };
}

/** The volley with every output of layer 4 excitatory cells cut. */
function withoutL4(c: Circuit, trials: number) {
  const [a, b] = [VOLLEY.on, VOLLEY.on + ms(60)];
  const pre = a - ms(50);
  const extra = (key: string, cut?: string): number[] =>
    Array.from({ length: trials }, (_, k) => {
      const cells = cellsOf(c, key);
      const after = sum(count(c, k + 1, [volley(c)], a, b, undefined, cut), cells);
      const before = sum(count(c, k + 1, [volley(c)], pre, a, undefined, cut), cells);
      return (after - (before * 60) / 50) / cells.length;
    });
  const change = (key: string) => {
    const r = paired(extra(key, 'L4E'), extra(key));
    return { control: r.control, test: r.test, change: r.diff / r.control, ci: r.ci / r.control };
  };
  return { L23E: change('L23E'), L5E: change('L5E') };
}

/** Potential that one connection causes in its target, which rests at its resting potential without background. */
function unitary(c: Circuit) {
  const { C, k, vr, vt, a, b, dyn } = c.neurons;
  const out: Record<string, number[]> = {};
  for (const q of c.connections) {
    const key = `${POPULATIONS[c.cells[q.pre].pop].key}>${POPULATIONS[c.cells[q.post].pop].key}`;
    let g = 0;
    for (let s = q.first; s < q.first + q.count; s++) g += c.synapses.g[s];
    const i = q.post;
    const sign = c.cells[q.pre].sign;
    const E = sign > 0 ? SYNAPSE.eE : SYNAPSE.eI;
    const tau = sign > 0 ? SYNAPSE.tauE : SYNAPSE.tauI;
    let v = vr[i];
    let u = 0;
    let peak = 0;
    const h = 0.01;
    for (let t = 0; t < 60; t += h) {
      const U = dyn[i] === 3 ? (v > -55 ? 0.025 * (v + 55) ** 3 : 0) : b[i] * (v - vr[i]);
      v += (h / C[i]) * (k[i] * (v - vr[i]) * (v - vt[i]) - u + g * Math.exp(-t / tau) * (E - v));
      u += h * a[i] * (U - u);
      if (Math.abs(v - vr[i]) > Math.abs(peak)) peak = v - vr[i];
      if (v > vt[i] + 20) break;
    }
    (out[key] ??= []).push(peak);
  }
  return out;
}

/** Share of connected pairs among pairs less than 100 um apart, measured along the layers, in 12 circuits. */
function probability(): Record<string, { connected: number; tested: number }> {
  const out: Record<string, { connected: number; tested: number }> = {};
  for (let seed = 1; seed <= 12; seed++) {
    const c = buildCircuit(seed);
    const wired = new Set(c.connections.map((q) => q.pre * 1000 + q.post));
    for (const p of PAIRS) {
      const o = (out[`${p.pre}>${p.post}`] ??= { connected: 0, tested: 0 });
      for (const i of cellsOf(c, p.pre)) {
        for (const j of cellsOf(c, p.post)) {
          if (i === j || Math.hypot(c.cells[i].soma.x - c.cells[j].soma.x, c.cells[i].soma.z - c.cells[j].soma.z) >= 100) continue;
          o.tested++;
          if (wired.has(i * 1000 + j)) o.connected++;
        }
      }
    }
  }
  return out;
}

/** Mean inhibitory conductance of each cell at rest that comes from other cells of the slice, nS. */
function localInhibition(c: Circuit): Float64Array {
  const spikes = new Float64Array(c.cells.length);
  const runs = 4;
  for (let k = 1; k <= runs; k++) count(c, k, [], LONG.a, LONG.b).forEach((x, i) => (spikes[i] += x));
  const out = new Float64Array(c.cells.length);
  const { pre, post, g, sign } = c.synapses;
  for (let k = 0; k < c.synapses.count; k++) if (sign[k] < 0) out[post[k]] += (g[k] * SYNAPSE.tauI * spikes[pre[k]]) / runs / ((LONG.b - LONG.a) * DT);
  return out;
}

/** Mean inhibitory conductance that the background gives a cell of this population, nS. */
const backgroundInhibition = (pop: number): number => {
  const bg = BACKGROUND[POPULATIONS[pop].dynamics];
  return (bg.rateI * bg.gI * SYNAPSE.tauI) / 1000;
};

/** Share of the inhibitory conductance at rest that comes from cells of the slice, for each population. */
function ownInhibition(c: Circuit): Record<string, number> {
  const local = localInhibition(c);
  return Object.fromEntries(
    POPULATIONS.map((p, pop) => {
      const own = mean(cellsOf(c, p.key).map((i) => local[i]));
      return [p.key, own / (own + backgroundInhibition(pop))];
    }),
  );
}

/**
 * The same circuit with a share of the inhibitory background removed, and the
 * inhibitory connections strengthened to replace it: on average over each
 * population, the inhibitory conductance at rest stays what it was. Cells
 * without any inhibitory input keep their background.
 */
function handOver(c: Circuit, share: number): Circuit {
  const local = localInhibition(c);
  const factor = POPULATIONS.map((_, pop) => {
    const reached = c.cells.filter((q) => q.pop === pop && local[q.id] > 0).map((q) => local[q.id]);
    return reached.length === 0 ? 1 : 1 + (share * backgroundInhibition(pop)) / mean(reached);
  });
  const g = c.synapses.g.map((x, k) => (c.synapses.sign[k] < 0 ? x * factor[c.cells[c.synapses.post[k]].pop] : x));
  keepBackground = Float64Array.from(c.cells, (_, i) => (local[i] > 0 ? 1 - share : 1));
  return { ...c, synapses: { ...c.synapses, g } };
}

/** Share of the inhibitory background that each cell receives. */
let keepBackground: Float64Array | null = null;

const TASKS = { rest, evoked, allPV, allInhibitory, withoutL4 };

interface Results extends Record<string, unknown> {
  rest: ReturnType<typeof rest>;
  evoked: ReturnType<typeof evoked>;
  allPV: ReturnType<typeof allPV>;
  allInhibitory: ReturnType<typeof allInhibitory>;
  withoutL4: ReturnType<typeof withoutL4>;
  unitary: Record<string, number[]>;
  probability: ReturnType<typeof probability>;
}

const median = (x: number[]): number => {
  const s = [...x].sort((p, q) => p - q);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const deviation = (x: number[]): number => {
  const m = mean(x);
  return Math.sqrt(x.reduce((s, q) => s + (q - m) ** 2, 0) / (x.length - 1));
};

/** Apply the rules of docs/VALIDATION.md. */
function judge(r: Results): Comparison[] {
  const rows: Comparison[] = [];
  const add = (group: string, test: string, unit: string, published: Comparison['published'], range: Comparison['range'], model: Comparison['model'], ci: number | null, verdict: Verdict, study: StudyId | string, blind = false): void => {
    const s = study in STUDIES ? STUDIES[study as StudyId] : null;
    rows.push({ group, test, unit, published, range, model, ci, verdict, blind, source: s ? s.cite : study, link: s ? s.link : '' });
  };
  const name = (key: string): string => POPULATIONS[POP_INDEX[key]].name;

  for (const [key, q] of Object.entries(RECORDED)) add('Rate at rest', name(key), 'Hz', q.rest.median, q.rest.quartiles, mean(r.rest.rates[key]), null, judgeRange(q.rest.quartiles, mean(r.rest.rates[key])), 'yu');
  for (const [key, q] of Object.entries(RECORDED)) {
    const published = q.rest.sd / q.rest.mean;
    const model = deviation(r.rest.rates[key]) / mean(r.rest.rates[key]);
    add('Spread between cells', name(key), 'SD/mean', published, null, model, null, model >= published / 2 ? 'agrees' : 'differs', 'yu');
  }
  const cv = mean(Object.values(r.rest.cv).flat());
  add('Irregular firing', 'all cells', 'CV of intervals', '> 0.8', [0.8, Infinity], cv, null, cv > 0.8 ? 'agrees' : 'differs', 'potjans');
  const ratio = CHARGE.inhibitory / CHARGE.excitatory;
  add('Balance onto layer 5', 'inhibitory / excitatory', 'ratio', ratio, [ratio / 2, ratio * 1.5], r.rest.balance, null, judgeRange([ratio / 2, ratio * 1.5], r.rest.balance), 'pluta');

  const lag = (key: string): number => median(r.evoked[key].latency) - median(r.evoked.L4E.latency);
  for (const key of ['L23E', 'L5E']) {
    const published = RECORDED[key].latency.median - RECORDED.L4E.latency.median;
    add('Delay behind layer 4', name(key), 'ms', published, [published - 5, published + 5], lag(key), null, judgeRange([published - 5, published + 5], lag(key)), 'yu');
  }
  for (const [layer, keys] of Object.entries({ 'layer 2/3': ['L23PV', 'L23E', 'L23SST'], 'layer 4': ['L4PV', 'L4E'], 'layer 5': ['L5PV', 'L5E', 'L5SST'] })) {
    const order = (get: (key: string) => number): string => [...keys].sort((p, q) => get(p) - get(q)).map((k) => k.replace(/^L\d+/, '')).join(', ');
    const published = order((k) => RECORDED[k].latency.median);
    const model = order((k) => median(r.evoked[k].latency));
    add('Order of cell types', layer, '', published, null, model, null, published === model ? 'agrees' : 'differs', 'yu');
  }
  for (const [key, q] of Object.entries(RECORDED)) add('Size of the response', name(key), 'spikes in 50 ms', q.touch.median, q.touch.quartiles, mean(r.evoked[key].extra), null, judgeRange(q.touch.quartiles, mean(r.evoked[key].extra)), 'yu');

  const perturbed = (p: Perturbation): void => {
    const m = r[p.id] as ReturnType<typeof perturb>;
    const dose = `${p.dose < 0 ? '−' : '+'}${Math.abs(100 * p.dose).toFixed(0)}%`;
    add(p.dose < 0 ? 'Silencing' : 'Driving', `${name(p.target)} ${dose}: ${name(p.readout)}`, 'change', p.change, p.interval, m.readout.change, m.readout.ci, judgeChange(p, m.readout), p.study, true);
  };
  PERTURBATIONS.filter((p) => p.dose < 0).forEach(perturbed);
  add('Silencing', 'all PV cells: pyramidal cells', 'change', MOORE.excitatory.change, MOORE.excitatory.interval, r.allPV.excitatory.change, r.allPV.excitatory.ci, judgeChange(MOORE.excitatory, r.allPV.excitatory), 'moore', true);
  const up = r.allPV.upperPV;
  add('Silencing', 'all PV cells: L2/3 basket', 'change', MOORE.upperPV.change, [0, Infinity], up.change, up.ci, up.change > up.ci ? 'agrees' : 'differs', 'moore', true);
  PERTURBATIONS.filter((p) => p.dose > 0).forEach(perturbed);
  const inh = r.allInhibitory;
  add('Driving', 'all inhibitory cells: their own rate in L2/3', 'Hz per pA', '< 0', [-Infinity, 0], inh.slope, inh.ci, -inh.slope > inh.ci ? 'agrees' : 'differs', 'sanzeni', true);
  const cut = r.withoutL4;
  add('Switching off layer 4', name('L23E'), 'change', -1, null, cut.L23E.change, cut.L23E.ci, cut.L23E.change - cut.L23E.ci <= -1 ? 'agrees' : 'differs', 'constantinople');
  add('Switching off layer 4', name('L5E'), 'change', 0, [-0.5, 0.5], cut.L5E.change, cut.L5E.ci, judgeRange([-0.5, 0.5], cut.L5E.change), 'constantinople');

  for (const p of PAIRS) {
    const m = r.probability[`${p.pre}>${p.post}`];
    const range = wilson(p.connected, p.tested);
    add('Connection probability', `${name(p.pre)} to ${name(p.post)}`, 'share', p.connected / p.tested, range, m.connected / m.tested, null, judgeRange(range, m.connected / m.tested), p.source);
  }
  for (const u of UNITARY) {
    const range: [number, number] = u.quartiles ?? [u.median / 2, u.median * 2];
    const m = median(r.unitary[`${u.pre}>${u.post}`]);
    add('Size of one connection', `${name(u.pre)} to ${name(u.post)}`, 'mV', u.median, range, m, null, judgeRange(range, m), u.study);
  }
  return rows;
}

const show = (x: number | string, unit: string): string => {
  if (typeof x === 'string') return x;
  if (unit === 'change' || unit === 'share') return `${(100 * x).toFixed(0)}%`;
  return Math.abs(x) >= 10 ? x.toFixed(1) : Math.abs(x) < 0.1 && x !== 0 ? x.toFixed(3) : x.toFixed(2);
};

/** Four significant digits, so that the files stay small and readable. */
const rounded = (_: string, x: unknown): unknown => (typeof x === 'number' && Number.isFinite(x) ? Number(x.toPrecision(4)) : x);

const tally = (l: Comparison[]): string => `${l.filter((r) => r.verdict === 'agrees').length} of ${l.length} agree, ${l.filter((r) => r.verdict === 'right direction').length} more in direction`;

type Task = { name: string; seeds: number };

/** Measure everything in one circuit, on all cores, and judge it. */
async function compare(circuit: number, seeds: number, share: number): Promise<{ rows: Comparison[]; results: Results }> {
  // Longest first, so that no lane is left waiting for one task at the end.
  const tasks: Task[] = [
    ...PERTURBATIONS.filter((p) => p.targetRate !== undefined).map((p) => ({ name: p.id, seeds })),
    { name: 'allPV', seeds: seeds * 4 },
    ...PERTURBATIONS.filter((p) => p.targetRate === undefined).map((p) => ({ name: p.id, seeds })),
    { name: 'allInhibitory', seeds },
    { name: 'evoked', seeds: seeds * 10 },
    { name: 'withoutL4', seeds: seeds * 2 },
    { name: 'rest', seeds },
  ];
  const started = Date.now();
  // Workers finish in any order. The files must not depend on it.
  const results: Record<string, unknown> = Object.fromEntries(tasks.map((t) => [t.name, null]));
  await Promise.all(
    Array.from({ length: Math.min(availableParallelism(), tasks.length) }, async () => {
      for (let t = tasks.shift(); t; t = tasks.shift()) {
        const task = t;
        await new Promise<void>((done, fail) => {
          const w = new Worker(new URL(import.meta.url), { workerData: { circuit, tasks: [task], share } });
          w.on('message', (m: { name: string; result: unknown }) => {
            results[m.name] = m.result;
            console.error(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)} s  ${m.name}`);
          });
          w.on('error', fail);
          w.on('exit', () => done());
        });
      }
    }),
  );
  const c = buildCircuit(circuit);
  results.unitary = unitary(share > 0 ? handOver(c, share) : c);
  results.probability = probability();
  if (share === 0) results.ownInhibition = ownInhibition(c);
  return { rows: judge(results as Results), results: results as Results };
}

if (!isMainThread) {
  const { circuit, tasks, share } = workerData as { circuit: number; tasks: Task[]; share: number };
  const c = share > 0 ? handOver(buildCircuit(circuit), share) : buildCircuit(circuit);
  for (const t of tasks) {
    const p = PERTURBATIONS.find((q) => q.id === t.name);
    parentPort!.postMessage({ name: t.name, result: p ? perturb(c, p, t.seeds) : TASKS[t.name as keyof typeof TASKS](c, t.seeds) });
  }
} else {
  const folder = process.argv[2] ?? 'docs/validation';
  const [circuit, last] = (process.argv[3] ?? '7').split('-').map(Number);
  const seeds = Number(process.argv[4] ?? 20);
  const share = Number(process.argv[5] ?? 0);
  mkdirSync(folder, { recursive: true });
  const json = (x: unknown, space?: number): string => JSON.stringify(x, rounded, space);

  if (last) {
    const all: { circuit: number; rows: Comparison[] }[] = [];
    for (let seed = circuit; seed <= last; seed++) {
      all.push({ circuit: seed, rows: (await compare(seed, seeds, 0)).rows });
      console.log(`circuit ${String(seed).padStart(3)}: ${tally(all.at(-1)!.rows)}; blind: ${tally(all.at(-1)!.rows.filter((r) => r.blind))}`);
    }
    const lines = all[0].rows.map(({ group, test, blind }, k) => json({ group, test, blind, model: all.map((q) => q.rows[k].model), verdict: all.map((q) => q.rows[k].verdict) }));
    writeFileSync(`${folder}/circuits.json`, `{"circuits":${json(all.map((q) => q.circuit))},"seeds":${seeds},"rows":[\n${lines.join(',\n')}\n]}\n`);
    console.log(`written ${folder}/circuits.json`);
  } else {
    const { rows, results } = await compare(circuit, seeds, share);
    let group = '';
    for (const r of rows) {
      if (r.group !== group) console.log(`\n${(group = r.group)}`);
      const range = r.range ? ` [${r.range.map((x) => (x !== null && Number.isFinite(x) ? show(x, r.unit) : '')).join(', ')}]` : '';
      console.log(`  ${r.test.padEnd(48)} ${(show(r.published, r.unit) + range).padEnd(24)} ${(show(r.model, r.unit) + (r.ci === null ? '' : ` ± ${show(r.ci, r.unit)}`)).padEnd(18)} ${r.verdict}`);
    }
    console.log(`\nall: ${tally(rows)}\nblind: ${tally(rows.filter((r) => r.blind))}`);

    const quote = (x: unknown): string => (/[",]/.test(String(x)) ? `"${String(x).replaceAll('"', '""')}"` : String(x ?? ''));
    const columns = ['group', 'test', 'unit', 'published', 'low', 'high', 'model', 'ci', 'verdict', 'blind', 'source', 'link'];
    const lines = rows.map((r) => {
      const cells: Record<string, unknown> = { ...r, low: r.range?.[0], high: r.range?.[1] };
      return columns.map((k) => quote(rounded('', cells[k]))).join(',');
    });
    writeFileSync(`${folder}/recordings.csv`, [columns.join(','), ...lines].join('\n') + '\n');
    // One comparison per line, so that a change of the model shows up as a readable difference.
    writeFileSync(`${folder}/recordings.json`, `{"circuit":${circuit},"seeds":${seeds},"handedOver":${share},"rows":[\n${rows.map((r) => json(r)).join(',\n')}\n]}\n`);
    writeFileSync(`${folder}/measurements.json`, json({ circuit, seeds, handedOver: share, ...results }, 1) + '\n');
    console.log(`\nwritten ${folder}/recordings.csv, recordings.json and measurements.json`);
  }
}
