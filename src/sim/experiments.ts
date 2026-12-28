import { POP_INDEX, POPULATIONS } from './cells.ts';
import type { Circuit } from './circuit/build.ts';
import type { Intervention } from './interventions.ts';
import { meanConductance, ms, paired, popRates, recruitment, synchrony, type Paired } from './metrics.ts';
import type { Recorder } from './recorder.ts';
import { Session } from './session.ts';

export type ExperimentId = 'evoked' | 'connectivity' | 'inhibition' | 'silencing';

export interface Param {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Values tried when the parameter is swept */
  sweep: number[];
}

export type Values = Record<string, number>;

export interface Table {
  columns: string[];
  rows: { label: string; pop?: number; cells: (number | null)[]; digits: number }[];
}

/** One quantity measured in both arms. Replicates test the paired difference. */
export interface Effect {
  label: string;
  unit: string;
  digits: number;
  test: number;
  control: number;
}

export interface Experiment {
  id: ExperimentId;
  title: string;
  question: string;
  /** Directional teaching prediction for default settings, independent of observed results. */
  hypothesis: string;
  /** What is set up before time zero */
  initial: string;
  /** What the two arms receive */
  protocol: string;
  /** How the numbers in the table are obtained */
  measures: string;
  testLabel: string;
  controlLabel: string;
  /** Length of one run, ms */
  duration: number;
  /** When the test arm first departs from the control, ms */
  onset: number;
  /** Window used for the response measurements, ms after onset */
  window: [number, number];
  params: Param[];
  limits: string;
  plan(circuit: Circuit, v: Values): Intervention[];
  table(s: Session): Table;
  effects(s: Session): Effect[];
  /** What this run showed, in one or two sentences built from its measurements */
  finding(s: Session, v: Values): string;
}

const E_POPS = [POP_INDEX.L4E, POP_INDEX.L23E, POP_INDEX.L5E];
const cellsOf = (c: Circuit, pop: number): number[] => c.cells.filter((q) => q.pop === pop).map((q) => q.id);
const signed = (c: Circuit, sign: 1 | -1): number[] => c.cells.filter((q) => q.sign === sign).map((q) => q.id);

/** Mean rate per cell over all populations of one sign, except `without`. */
function signRate(rec: Recorder, c: Circuit, sign: 1 | -1, a: number, b: number, without = -1): number {
  const r = popRates(rec, c, a, b);
  let n = 0;
  let s = 0;
  POPULATIONS.forEach((p, i) => {
    if (p.sign !== sign || i === without) return;
    n += p.count;
    s += r[i] * p.count;
  });
  return s / n;
}

const stimulusParams: Param[] = [
  { key: 'amplitude', label: 'Current', unit: 'pA', min: 0, max: 600, step: 20, value: 320, sweep: [0, 100, 200, 300, 400, 500, 600] },
  { key: 'duration', label: 'Duration', unit: 'ms', min: 1, max: 60, step: 1, value: 15, sweep: [1, 5, 10, 20, 30, 45, 60] },
];

const SCALES = [0, 25, 50, 75, 100, 125, 150, 175, 200];

export const EXPERIMENTS: Record<ExperimentId, Experiment> = {
  evoked: {
    id: 'evoked',
    title: 'Evoked response',
    hypothesis: 'The pulse increases the average L2/3 pyramidal firing rate over the following 60 ms relative to no pulse.',
    question: 'How does a brief input to layer 4 travel through the circuit?',
    initial: 'Every cell starts at rest. 200 ms of background activity runs and is discarded before time zero.',
    protocol: 'At 100 ms a current step is injected into all 24 layer 4 excitatory cells. The control circuit gets the same background noise and no current.',
    measures: 'Before averages the rate from 20 to 100 ms, After and Control the 60 ms that follow the start of the current. Latency is the time until half of the cells have fired.',
    testLabel: 'Stimulated',
    controlLabel: 'Control',
    duration: 260,
    onset: 100,
    window: [0, 60],
    params: stimulusParams,
    limits: 'Injected current stands in for thalamic input. Real thalamocortical volleys also recruit layer 5 and inhibitory cells directly, so this response is more strictly sequential than one recorded in cortex.',
    plan(circuit, v) {
      return [
        {
          kind: 'stimulus',
          at: ms(this.onset),
          duration: ms(v.duration),
          amplitude: v.amplitude,
          targets: cellsOf(circuit, POP_INDEX.L4E),
          arm: 'test',
        },
      ];
    },
    table(s) {
      const a = ms(this.onset);
      const b = a + ms(this.window[1]);
      const before = popRates(s.rec, s.circuit, ms(20), a);
      const after = popRates(s.rec, s.circuit, a, b);
      const twin = popRates(s.ctl, s.circuit, a, b);
      const lat = recruitment(s.rec, s.circuit, a, b);
      const started = s.head > a;
      return {
        columns: ['Before', 'After', 'Control', 'Latency'],
        rows: E_POPS.map((p) => ({
          label: POPULATIONS[p].name,
          pop: p,
          digits: 1,
          cells: [before[p], started ? after[p] : null, started ? twin[p] : null, started && Number.isFinite(lat[p].latency) ? lat[p].latency : null],
        })),
      };
    },
    effects(s) {
      const a = ms(this.onset);
      const b = a + ms(this.window[1]);
      const t = popRates(s.rec, s.circuit, a, b);
      const c = popRates(s.ctl, s.circuit, a, b);
      return E_POPS.map((p) => ({ label: POPULATIONS[p].name, unit: 'Hz', digits: 1, test: t[p], control: c[p] }));
    },
    finding(s) {
      const a = ms(this.onset);
      const r = recruitment(s.rec, s.circuit, a, a + ms(this.window[1]));
      const [l4, l23, l5] = E_POPS.map((p) => r[p].latency);
      if (!Number.isFinite(l4)) return 'Fewer than half of the layer 4 cells fired, so the input went no further.';
      const start = `Half of layer 4 had fired ${l4.toFixed(1)}\u00a0ms after the current came on.`;
      if (!Number.isFinite(l23)) return `${start} Fewer than half of the layer 2/3 cells followed.`;
      const next = `Layer 2/3 followed ${(l23 - l4).toFixed(1)}\u00a0ms later`;
      if (!Number.isFinite(l5)) return `${start} ${next}, and layer 5 was not recruited.`;
      return `${start} ${next}, and layer 5 another ${(l5 - l23).toFixed(1)}\u00a0ms after that.`;
    },
  },

  connectivity: {
    id: 'connectivity',
    title: 'Connectivity perturbation',
    hypothesis: 'Cutting the L4 excitatory projection to L2/3 pyramidal cells reduces their firing rate in the first 60 ms after the pulse starts.',
    question: 'Which pathway carries the response between layers?',
    initial: 'Every cell starts at rest, followed by 200 ms of discarded background activity. The chosen pathway is rescaled at time zero.',
    protocol: 'Both circuits receive the same layer 4 current step at 100 ms. Only the test circuit has the pathway changed.',
    measures: 'Rates are averages per cell over the 60 ms that follow the start of the current.',
    testLabel: 'Modified',
    controlLabel: 'Intact',
    duration: 260,
    onset: 100,
    window: [0, 60],
    params: [{ key: 'scale', label: 'Pathway strength', unit: '%', min: 0, max: 200, step: 5, value: 0, sweep: SCALES }, ...stimulusParams],
    limits: 'Synapses do not adapt. In real tissue the remaining inputs would rescale over hours to days, so this shows the immediate effect of a lesion only.',
    plan(circuit, v) {
      return [
        { kind: 'pathway', at: 0, pre: v.pre, post: v.post, scale: v.scale / 100, arm: 'test' },
        {
          kind: 'stimulus',
          at: ms(this.onset),
          duration: ms(v.duration),
          amplitude: v.amplitude,
          targets: cellsOf(circuit, POP_INDEX.L4E),
          arm: 'both',
        },
      ];
    },
    table(s) {
      const a = ms(this.onset);
      const b = a + ms(this.window[1]);
      const t = popRates(s.rec, s.circuit, a, b);
      const c = popRates(s.ctl, s.circuit, a, b);
      const started = s.head > a;
      return {
        columns: ['Intact', 'Modified', 'Change'],
        rows: [
          ...E_POPS.map((p) => ({
            label: POPULATIONS[p].name,
            pop: p,
            digits: 1,
            cells: started ? [c[p], t[p], t[p] - c[p]] : [null, null, null],
          })),
          {
            label: 'All inhibitory',
            digits: 1,
            cells: started
              ? ((x: number, y: number) => [y, x, x - y])(signRate(s.rec, s.circuit, -1, a, b), signRate(s.ctl, s.circuit, -1, a, b))
              : [null, null, null],
          },
        ],
      };
    },
    effects(s) {
      const a = ms(this.onset);
      const b = a + ms(this.window[1]);
      const t = popRates(s.rec, s.circuit, a, b);
      const c = popRates(s.ctl, s.circuit, a, b);
      return E_POPS.map((p) => ({ label: POPULATIONS[p].name, unit: 'Hz', digits: 1, test: t[p], control: c[p] }));
    },
    finding(s, v) {
      const a = ms(this.onset);
      const b = a + ms(this.window[1]);
      const t = popRates(s.rec, s.circuit, a, b)[v.post];
      const c = popRates(s.ctl, s.circuit, a, b)[v.post];
      const { pre, post } = { pre: POPULATIONS[v.pre].name, post: POPULATIONS[v.post].name };
      const state = v.scale === 0 ? 'cut' : `at ${v.scale}%`;
      return `With the ${pre} to ${post} connections ${state}, ${post} cells fired at ${t.toFixed(1)}\u00a0Hz instead of ${c.toFixed(1)}\u00a0Hz in the 60\u00a0ms after the input.`;
    },
  },

  inhibition: {
    id: 'inhibition',
    title: 'Excitation and inhibition',
    hypothesis: 'Reducing inhibitory conductance to 25% increases mean excitatory firing over the next 400 ms.',
    question: 'What does inhibition hold in check?',
    initial: 'Every cell starts at rest, followed by 200 ms of discarded background activity. Both circuits run unchanged for the first 100 ms.',
    protocol: 'From 100 ms, incoming inhibitory contacts and inhibitory background events in the test circuit are rescaled. Existing conductance keeps decaying. Nothing is injected.',
    measures: 'Rates cover the 400 ms after the change. Conductance and synchrony omit the first 20 ms. Synchrony compares the membrane potentials of excitatory cells, from 0 (independent) to 1 (locked). gI / gE is their mean inhibitory conductance divided by the excitatory one.',
    testLabel: 'Rescaled',
    controlLabel: 'Unchanged',
    duration: 500,
    onset: 100,
    window: [0, 400],
    params: [{ key: 'scale', label: 'Inhibition', unit: '%', min: 0, max: 200, step: 5, value: 25, sweep: SCALES }],
    limits: 'Only fast GABA-A inhibition is modelled. Without NMDA, GABA-B or potassium accumulation the network cannot show the full course of a seizure, so read this as loss of control over spontaneous firing.',
    plan(_circuit, v) {
      return [{ kind: 'inhibition', at: ms(this.onset), scale: v.scale / 100, arm: 'test' }];
    },
    table(s) {
      const a = ms(this.onset);
      const b = Math.min(s.head, a + ms(this.window[1]));
      const started = b - a >= 100;
      return {
        columns: ['Unchanged', 'Rescaled', 'Change'],
        rows: this.effects(s).map((e) => ({
          label: e.unit ? `${e.label}, ${e.unit}` : e.label,
          digits: e.digits,
          cells: started ? [e.control, e.test, e.test - e.control].map((x) => (Number.isFinite(x) ? x : null)) : [null, null, null],
        })),
      };
    },
    effects(s) {
      const a = ms(this.onset);
      const b = Math.min(s.head, a + ms(this.window[1]));
      const exc = signed(s.circuit, 1);
      const chi = (r: Recorder): number => synchrony(r, exc, a + ms(20), b);
      const ratio = (r: Recorder): number => {
        const g = meanConductance(r, exc, a + ms(20), b);
        return g.gE > 0 ? g.gI / g.gE : NaN;
      };
      return [
        { label: 'Excitatory', unit: 'Hz', digits: 1, test: signRate(s.rec, s.circuit, 1, a, b), control: signRate(s.ctl, s.circuit, 1, a, b) },
        { label: 'Inhibitory', unit: 'Hz', digits: 1, test: signRate(s.rec, s.circuit, -1, a, b), control: signRate(s.ctl, s.circuit, -1, a, b) },
        { label: 'Synchrony', unit: '', digits: 2, test: chi(s.rec), control: chi(s.ctl) },
        { label: 'gI / gE', unit: '', digits: 2, test: ratio(s.rec), control: ratio(s.ctl) },
      ];
    },
    finding(s, v) {
      const [e, i] = this.effects(s);
      return `With inhibition at ${v.scale}%, excitatory cells fired at ${e.test.toFixed(1)}\u00a0Hz instead of ${e.control.toFixed(1)}\u00a0Hz, and inhibitory cells at ${i.test.toFixed(1)}\u00a0Hz instead of ${i.control.toFixed(1)}\u00a0Hz.`;
    },
  },

  silencing: {
    id: 'silencing',
    title: 'Silencing cells',
    hypothesis: 'Negative current reduces the selected population’s mean firing rate over the next 400 ms.',
    question: 'What happens when one type of cell is switched off?',
    initial: 'Every cell starts at rest, followed by 200 ms of discarded background activity. Both circuits run unchanged for the first 100 ms.',
    protocol: 'From 100 ms, the same negative current is applied to every cell of the chosen type in the test circuit. Some cells may still spike. Positive current drives the cells instead.',
    measures: 'Rates are averages per cell over the 400 ms with the current on.',
    testLabel: 'Silenced',
    controlLabel: 'Untouched',
    duration: 500,
    onset: 100,
    window: [0, 400],
    params: [{ key: 'current', label: 'Current', unit: 'pA', min: -200, max: 100, step: 1, value: -100, sweep: [-200, -100, -60, -40, -20, -10, 0, 20, 40, 70, 100] }],
    limits: 'The current reaches every cell of a type equally, while light in tissue reaches some more than others. The recordings come from ongoing activity that thousands of cells sustain together. Here most input is background that no cell in the slice controls, which leaves local inhibition with less to hold back.',
    plan(circuit, v) {
      return [{ kind: 'stimulus', at: ms(this.onset), duration: ms(this.window[1]), amplitude: v.current, targets: cellsOf(circuit, v.cells), arm: 'test' }];
    },
    table(s) {
      const started = s.head - ms(this.onset) >= 100;
      return {
        columns: ['Untouched', 'Silenced', 'Change'],
        rows: this.effects(s).map((e) => ({ label: e.label, digits: e.digits, cells: started ? [e.control, e.test, e.test - e.control] : [null, null, null] })),
      };
    },
    effects(s) {
      const a = ms(this.onset);
      const b = Math.min(s.head, a + ms(this.window[1]));
      const chosen = silencedIn(s);
      const t = popRates(s.rec, s.circuit, a, b);
      const c = popRates(s.ctl, s.circuit, a, b);
      return [
        ...[chosen, ...[POP_INDEX.L23E, POP_INDEX.L4E, POP_INDEX.L5E].filter((p) => p !== chosen)].map((p) => ({ label: POPULATIONS[p].name, unit: 'Hz', digits: 1, test: t[p], control: c[p] })),
        { label: 'Other inhibitory', unit: 'Hz', digits: 1, test: signRate(s.rec, s.circuit, -1, a, b, chosen), control: signRate(s.ctl, s.circuit, -1, a, b, chosen) },
      ];
    },
    finding(s, v) {
      const rows = this.effects(s);
      const chosen = POPULATIONS[v.cells];
      const near = rows.find((r, i) => i > 0 && POPULATIONS.some((p) => p.name === r.label && p.layer === chosen.layer)) ?? rows[1];
      return `${chosen.name} cells fired at ${rows[0].test.toFixed(1)}\u00a0Hz instead of ${rows[0].control.toFixed(1)}\u00a0Hz. ${near.label} cells fired at ${near.test.toFixed(1)}\u00a0Hz instead of ${near.control.toFixed(1)}\u00a0Hz.`;
    },
  },
};

/**
 * Current at which cells of the default circuit lose the share of their spikes
 * that the recorded ones lost, found with this experiment over 60 noise seeds.
 * scripts/recordings.ts finds its own, for longer runs and, where a stimulus
 * was on in the original, at the firing rate reported there.
 */
export const PUBLISHED_DOSE: Record<string, { id: string; current: number }> = {
  L23SST: { id: 'sst-l23-xu', current: -52 },
  L5SST: { id: 'sst-l5-neske', current: -200 },
  L4PV: { id: 'pv-l4-xu', current: -19 },
  L23PV: { id: 'pv-l23-atallah', current: -7 },
};

/** The population that a silencing run acts on. */
function silencedIn(s: Session): number {
  const iv = s.plan.find((q) => q.kind === 'stimulus');
  return iv ? s.circuit.cells[iv.targets[0]].pop : 0;
}

export const EXPERIMENT_ORDER: ExperimentId[] = ['evoked', 'connectivity', 'inhibition', 'silencing'];

export function defaults(e: Experiment): Values {
  const v: Values = Object.fromEntries(e.params.map((p) => [p.key, p.value]));
  if (e.id === 'connectivity') {
    v.pre = POP_INDEX.L4E;
    v.post = POP_INDEX.L23E;
  }
  if (e.id === 'silencing') v.cells = POP_INDEX.L23PV;
  return v;
}

export interface ReplicateRow extends Paired {
  label: string;
  unit: string;
  digits: number;
}

export interface SweepPoint {
  value: number;
  rows: ReplicateRow[];
}

/** Repeat an experiment over consecutive noise seeds on the same circuit. */
export function replicate(
  circuit: Circuit,
  id: ExperimentId,
  values: Values,
  firstSeed: number,
  count: number,
  onProgress?: (done: number) => void,
): ReplicateRow[] {
  const e = EXPERIMENTS[id];
  const plan = e.plan(circuit, values);
  const runs: Effect[][] = [];
  const s = new Session(circuit, firstSeed, plan);
  for (let k = 0; k < count; k++) {
    if (k > 0) s.reset(firstSeed + k, plan);
    s.advance(ms(e.duration));
    runs.push(e.effects(s));
    onProgress?.(k + 1);
  }
  return runs[0].map((r, i) => ({
    label: r.label,
    unit: r.unit,
    digits: r.digits,
    ...paired(
      runs.map((q) => q[i].test),
      runs.map((q) => q[i].control),
    ),
  }));
}

/** Repeat an experiment at several values of one parameter, with the same noise seeds each time. */
export function sweep(
  circuit: Circuit,
  id: ExperimentId,
  values: Values,
  key: string,
  firstSeed: number,
  count: number,
  onProgress?: (done: number, total: number) => void,
): SweepPoint[] {
  const at = EXPERIMENTS[id].params.find((p) => p.key === key)?.sweep ?? [];
  return at.map((value, i) => ({
    value,
    rows: replicate(circuit, id, { ...values, [key]: value }, firstSeed, count, (done) => onProgress?.(i * count + done, at.length * count)),
  }));
}
