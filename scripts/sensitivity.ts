/**
 * Which findings depend on the exact values of the parameters?
 *   node scripts/sensitivity.ts [folder] [random sets] [circuit]
 *
 * Every parameter is first changed alone by a fifth, then all of them at once
 * and at random. Each set is put through the same tests. Every set and its
 * outcome go to sensitivity.csv and the counts to sensitivity.json, in
 * docs/validation unless another folder is given.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BACKGROUND, CONDUCTION_VELOCITY, POP_INDEX, POPULATIONS, SYNAPSE, SYNAPTIC_LATENCY } from '../src/sim/cells.ts';
import { buildCircuit, DT, type Circuit } from '../src/sim/circuit/build.ts';
import { Engine } from '../src/sim/engine.ts';
import type { Intervention } from '../src/sim/interventions.ts';
import { ms, paired } from '../src/sim/metrics.ts';
import { Rng } from '../src/sim/rng.ts';

const PARAMETERS = [
  'excitatory to excitatory strength',
  'excitatory to inhibitory strength',
  'inhibitory to excitatory strength',
  'inhibitory to inhibitory strength',
  'background excitation',
  'background inhibition',
  'excitatory decay time',
  'inhibitory decay time',
  'inhibitory driving force',
  'conduction velocity',
  'membrane capacitance',
  'recovery after a spike',
] as const;

/** One factor per parameter; 1 is the model as the application shows it. */
type Factors = number[];

const STEP = 1.2;
const HOMES = structuredClone({ SYNAPSE, BACKGROUND });

/** The circuit with every factor applied. Constants of the engine are changed in place: each worker has its own. */
function vary(c: Circuit, f: Factors): Circuit {
  const { count, pre, post, path } = c.synapses;
  const g = new Float64Array(count);
  const delay = new Uint16Array(count);
  for (let k = 0; k < count; k++) {
    const from = c.cells[pre[k]].sign;
    const to = c.cells[post[k]].sign;
    g[k] = c.synapses.g[k] * f[(from > 0 ? 0 : 2) + (to > 0 ? 0 : 1)];
    delay[k] = Math.max(1, Math.round((path[k] / (CONDUCTION_VELOCITY * f[9]) + SYNAPTIC_LATENCY) / DT));
  }
  for (const [type, bg] of Object.entries(BACKGROUND)) {
    const home = HOMES.BACKGROUND[type as keyof typeof BACKGROUND];
    bg.gE = home.gE * f[4];
    bg.gI = home.gI * f[5];
  }
  SYNAPSE.tauE = HOMES.SYNAPSE.tauE * f[6];
  SYNAPSE.tauI = HOMES.SYNAPSE.tauI * f[7];
  // Distance from threshold (-40 mV) to the reversal potential.
  SYNAPSE.eI = -40 + (HOMES.SYNAPSE.eI + 40) * f[8];
  return {
    ...c,
    synapses: { ...c.synapses, g, delay },
    neurons: { ...c.neurons, C: c.neurons.C.map((x) => x * f[10]), d: c.neurons.d.map((x) => x * f[11]) },
    maxDelay: delay.reduce((m, x) => Math.max(m, x), 0),
  };
}

interface Outcome {
  /** Mean rate at rest of excitatory and inhibitory cells, Hz */
  rateE: number;
  rateI: number;
  /** Time until half of the cells have fired, ms after the volley; null if they never do */
  latency: (number | null)[];
  /** Response of layers 2/3 and 5 without the output of layer 4, relative to the intact response */
  cut: number[];
  /** Excitatory rate with inhibition at a quarter, relative to control */
  disinhibition: number;
  /** Change of layer 2/3 pyramidal firing when all layer 2/3 interneurons are silenced, and its 95% interval */
  silencing: [number, number];
  /** Change in the rate of layer 2/3 interneurons per pA into all inhibitory cells, and its 95% interval */
  drive: [number, number];
}

function assess(c: Circuit): Outcome {
  const cells = (...keys: string[]): number[] => c.cells.filter((q) => keys.includes(POPULATIONS[q.pop].key)).map((q) => q.id);
  const E = c.cells.filter((q) => q.sign > 0).map((q) => q.id);
  const I = c.cells.filter((q) => q.sign < 0).map((q) => q.id);
  const [l4, l23, l5, upper] = [cells('L4E'), cells('L23E'), cells('L5E'), cells('L23PV', 'L23SST')];
  const run = (seed: number, steps: number, plan: Intervention[], first?: Int32Array): Float64Array => {
    const e = new Engine(c, seed);
    e.settle(ms(200));
    for (const iv of plan) e.apply(iv);
    const out = new Float64Array(e.n);
    first?.fill(-1);
    while (e.stepIndex < steps) {
      e.step();
      for (let j = 0; j < e.firedCount; j++) {
        const i = e.fired[j];
        out[i]++;
        if (first && first[i] < 0) first[i] = e.stepIndex - 1;
      }
    }
    return out;
  };
  const sum = (x: Float64Array, ids: number[]): number => ids.reduce((s, i) => s + x[i], 0);
  const inject = (targets: number[], amplitude: number, duration: number): Intervention => ({ kind: 'stimulus', at: 0, duration, amplitude, targets, arm: 'test' });

  // Ongoing activity: 6 noise seeds of 2 s, four conditions.
  const span = ms(2000);
  const seeds = [1, 2, 3, 4, 5, 6];
  const conditions = {
    control: [],
    inhibition: [{ kind: 'inhibition', at: 0, scale: 0.25, arm: 'test' } as Intervention],
    silenced: [inject(upper, -400, span)],
    driven: [inject(I, 20, span)],
  };
  const spikes = Object.fromEntries(Object.entries(conditions).map(([k, plan]) => [k, seeds.map((s) => run(s, span, plan))])) as Record<keyof typeof conditions, Float64Array[]>;
  const rate = (l: Float64Array[], ids: number[]): number[] => l.map((x) => sum(x, ids) / ids.length / 2);
  const mean = (x: number[]): number => x.reduce((s, q) => s + q, 0) / x.length;
  const silenced = paired(rate(spikes.silenced, l23), rate(spikes.control, l23));
  const driven = paired(rate(spikes.driven, upper), rate(spikes.control, upper));

  // The volley: 10 noise seeds of 60 ms, intact and with the output of layer 4 cut.
  const first = new Int32Array(c.cells.length);
  const volley = inject(l4, 320, ms(15));
  const cutting: Intervention[] = POPULATIONS.map((_, post) => ({ kind: 'pathway', at: 0, pre: POP_INDEX.L4E, post, scale: 0, arm: 'test' }));
  const latencies: number[][] = [[], [], []];
  const intact = [0, 0];
  const severed = [0, 0];
  for (let s = 1; s <= 10; s++) {
    const x = run(s, ms(60), [volley], first);
    [l4, l23, l5].forEach((ids, q) => {
      const t = ids.map((i) => (first[i] < 0 ? Infinity : first[i] * DT)).sort((p, r) => p - r);
      latencies[q].push(t[Math.ceil(t.length / 2) - 1]);
    });
    const y = run(s, ms(60), [volley, ...cutting]);
    [l23, l5].forEach((ids, q) => {
      intact[q] += sum(x, ids);
      severed[q] += sum(y, ids);
    });
  }
  const middle = (x: number[]): number | null => {
    const t = [...x].sort((p, q) => p - q);
    const m = (t[4] + t[5]) / 2;
    return Number.isFinite(m) ? m : null;
  };
  // Spikes that background alone would have caused in 60 ms.
  const base = [l23, l5].map((ids) => mean(rate(spikes.control, ids)) * ids.length * 0.06 * 10);
  return {
    rateE: mean(rate(spikes.control, E)),
    rateI: mean(rate(spikes.control, I)),
    latency: latencies.map(middle),
    cut: [0, 1].map((q) => (severed[q] - base[q]) / (intact[q] - base[q])),
    disinhibition: mean(rate(spikes.inhibition, E)) / mean(rate(spikes.control, E)),
    silencing: [silenced.diff / silenced.control, silenced.ci / silenced.control],
    drive: [driven.diff / 20, driven.ci / 20],
  };
}

/** The findings, as statements that are true or false for one set of parameters. */
const FINDINGS: { text: string; holds: (o: Outcome) => boolean }[] = [
  {
    text: 'The volley reaches layer 4, then layer 2/3, then layer 5',
    holds: ({ latency: [a, b, c] }) => a !== null && b !== null && a < b && (c === null || b < c),
  },
  { text: 'It gets as far as half of layer 5', holds: ({ latency }) => latency[2] !== null },
  { text: 'Without the output of layer 4, less than a fifth of the response is left in layers 2/3 and 5', holds: ({ cut }) => cut.every((x) => x < 0.2) },
  { text: 'With inhibition at a quarter, excitatory cells fire more', holds: ({ disinhibition }) => disinhibition > 1 },
  { text: 'Silencing the interneurons of layer 2/3 raises pyramidal firing there', holds: ({ silencing: [d, ci] }) => d > ci },
  { text: 'It does so by less than 73%, the effect recorded with 28% of the PV spikes gone', holds: ({ silencing: [d] }) => d < 0.73 },
  { text: 'Driving all inhibitory cells makes them fire more, not less', holds: ({ drive: [d, ci] }) => d > ci },
];

interface Case {
  label: string;
  factors: Factors;
}

if (!isMainThread) {
  const c = buildCircuit((workerData as { circuit: number }).circuit);
  parentPort!.on('message', (m: Case | null) => {
    if (!m) process.exit(0);
    parentPort!.postMessage(assess(vary(c, m.factors)));
  });
} else {
  const folder = process.argv[2] ?? 'docs/validation';
  const sets = Number(process.argv[3] ?? 200);
  const circuit = Number(process.argv[4] ?? 7);
  const one = PARAMETERS.map(() => 1);
  const rng = new Rng(2024);
  const cases: Case[] = [
    { label: 'the model as shown', factors: one },
    ...PARAMETERS.flatMap((p, i) => [1 / STEP, STEP].map((x) => ({ label: `${p} ${x > 1 ? '+20%' : '−17%'}`, factors: one.map((_, j) => (j === i ? x : 1)) }))),
    ...Array.from({ length: sets }, (_, k) => ({ label: `random ${k + 1}`, factors: one.map(() => STEP ** rng.range(-1, 1)) })),
  ];
  const outcomes = new Array<Outcome>(cases.length);
  const started = Date.now();
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: availableParallelism() }, () =>
      new Promise<void>((finish, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: { circuit } });
        let mine = -1;
        const give = (): void => {
          mine = next++;
          w.postMessage(mine < cases.length ? cases[mine] : null);
        };
        w.on('message', (o: Outcome) => {
          outcomes[mine] = o;
          if (++done % 25 === 0) console.error(`${done} of ${cases.length}, ${((Date.now() - started) / 1000).toFixed(0)} s`);
          give();
        });
        w.on('error', fail);
        w.on('exit', () => finish());
        give();
      }),
    ),
  );

  const pc = (x: number): string => `${x >= 0 ? '+' : '−'}${Math.abs(100 * x).toFixed(0)}%`;
  const line = (k: number): string => {
    const o = outcomes[k];
    const t = o.latency.map((x) => (x === null ? '–' : x.toFixed(1)).padStart(5)).join(' ');
    return `${cases[k].label.padEnd(42)} E ${o.rateE.toFixed(2).padStart(5)} I ${o.rateI.toFixed(2).padStart(5)} Hz | ${t} ms | cut ${o.cut.map(pc).join(' ')} | GABA/4 x${o.disinhibition.toFixed(2)} | silenced ${pc(o.silencing[0])} ± ${(100 * o.silencing[1]).toFixed(0)} | drive ${o.drive[0].toFixed(3)} ± ${o.drive[1].toFixed(3)}`;
  };
  const alone = 1 + 2 * PARAMETERS.length;
  for (let k = 0; k < alone; k++) console.log(line(k));
  const random = outcomes.slice(alone);
  // Activity far outside the recorded range says nothing about a finding.
  const alive = random.filter((o) => o.rateE > 0.1 && o.rateE < 10);
  console.log(`\n${random.length} random sets, all parameters within a factor of ${STEP}. ${alive.length} keep the excitatory rate between 0.1 and 10 Hz.`);
  const summary = FINDINGS.map((f) => ({
    finding: f.text,
    alone: outcomes.slice(1, alone).filter(f.holds).length,
    random: random.filter(f.holds).length,
    plausible: alive.filter(f.holds).length,
    exceptions: cases.slice(1, alone).filter((_, k) => !f.holds(outcomes[k + 1])).map((q) => q.label),
  }));
  for (const s of summary) console.log(`  ${s.finding}: alone ${s.alone}/${alone - 1}, random ${s.random}/${random.length}, plausible ${s.plausible}/${alive.length}${s.exceptions.length ? `  (not with ${s.exceptions.join(', ')})` : ''}`);

  const rounded = (_: string, x: unknown): unknown => (typeof x === 'number' && Number.isFinite(x) ? Number(x.toPrecision(4)) : x);
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/sensitivity.json`, JSON.stringify({ circuit, factor: STEP, parameters: PARAMETERS, alone: alone - 1, random: random.length, plausible: alive.length, findings: summary }, null, 1) + '\n');
  const head = ['set', ...PARAMETERS, 'rate E', 'rate I', 'latency L4', 'latency L2/3', 'latency L5', 'cut L2/3', 'cut L5', 'disinhibition', 'silencing', 'silencing ci', 'drive', 'drive ci'];
  const rows = cases.map((q, k) => {
    const o = outcomes[k];
    return [q.label, ...q.factors, o.rateE, o.rateI, ...o.latency, ...o.cut, o.disinhibition, ...o.silencing, ...o.drive].map((x) => rounded('', x) ?? '').join(',');
  });
  writeFileSync(`${folder}/sensitivity.csv`, [head.join(','), ...rows].join('\n') + '\n');
  console.log(`\nwritten ${folder}/sensitivity.csv and sensitivity.json`);
}
