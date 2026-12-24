/**
 * Write a set of runs so that another simulator can repeat them.
 *   node scripts/brian2/export.ts <folder> [circuit] [noise seeds]
 *
 * The folder receives the circuit, every background event, the injected
 * currents and the spikes this engine produced. See compare.py.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BACKGROUND, POPULATIONS, SYNAPSE, type Dynamics } from '../../src/sim/cells.ts';
import { buildCircuit, DT, type Circuit } from '../../src/sim/circuit/build.ts';
import { Engine } from '../../src/sim/engine.ts';
import { ms } from '../../src/sim/metrics.ts';
import { mix32 } from '../../src/sim/rng.ts';

const folder = process.argv[2];
if (!folder) throw new Error('usage: node scripts/brian2/export.ts <folder> [circuit] [noise seeds]');
const c = buildCircuit(Number(process.argv[3] ?? 7));
const seeds = Array.from({ length: Number(process.argv[4] ?? 10) }, (_, k) => k + 1);
const n = c.cells.length;
const SETTLE = ms(200);
const T = ms(4000);
const cellsOf = (...keys: string[]): number[] => c.cells.filter((q) => keys.includes(POPULATIONS[q.pop].key)).map((q) => q.id);

interface Current {
  cells: number[];
  amplitude: number;
  from: number;
  to: number;
}

const volley: Current = { cells: cellsOf('L4E'), amplitude: 320, from: ms(1000), to: ms(1015) };
const block: Current = { cells: cellsOf('L23PV', 'L4PV', 'L5PV'), amplitude: -400, from: 0, to: T };
const scenarios: { name: string; wired: boolean; currents: Current[] }[] = [
  { name: 'unconnected', wired: false, currents: [] },
  { name: 'network', wired: true, currents: [volley] },
  { name: 'silenced', wired: true, currents: [volley, block] },
];

const bare: Circuit = { ...c, synapses: { ...c.synapses, g: new Float64Array(c.synapses.count) } };

function run(circuit: Circuit, seed: number | null, currents: Current[], steps: number): number[] {
  const e = new Engine(circuit, seed ?? 0);
  if (seed === null) e.silenceBackground();
  e.settle(SETTLE);
  for (const q of currents) e.apply({ kind: 'stimulus', at: q.from, duration: q.to - q.from, amplitude: q.amplitude, targets: q.cells, arm: 'test' });
  const out: number[] = [];
  while (e.stepIndex < steps) {
    e.step();
    for (let j = 0; j < e.firedCount; j++) out.push(e.fired[j], e.stepIndex - 1);
  }
  return out;
}

mkdirSync(folder, { recursive: true });
const save = (name: string, a: number[]): void => writeFileSync(join(folder, name), Int32Array.from(a));

// Single cells under constant current, without any other input.
const ladder: Record<Dynamics, number[]> = {
  RS: [60, 80, 100, 150, 200, 300, 400],
  IB: [200, 300, 400, 500, 600, 700, 800],
  LTS: [100, 125, 150, 200, 250, 300, 400],
  FS: [80, 100, 125, 150, 200, 300, 400],
};
const single = (Object.keys(ladder) as Dynamics[]).flatMap((dyn) => {
  const cell = c.cells.find((q) => q.dynamics === dyn)!.id;
  return ladder[dyn].map((amplitude) => {
    const spikes = run(bare, null, [{ cells: [cell], amplitude, from: 0, to: ms(1000) }], ms(1000));
    return { dyn, cell, amplitude, spikes: spikes.filter((_, i) => i % 2 === 1 && spikes[i - 1] === cell) };
  });
});

for (const [k, s] of scenarios.entries()) {
  for (const seed of seeds) save(`spikes-${k}-${seed}.i32`, run(s.wired ? c : bare, seed, s.currents, T));
}

// Background events, generated with the same rule as Engine.step.
for (const seed of seeds) {
  const e: number[] = [];
  const i: number[] = [];
  for (let q = 0; q < n; q++) {
    const bg = BACKGROUND[c.cells[q].dynamics];
    const key = mix32((seed | 0) + Math.imul(q + 1, 0x9e3779b9));
    const pE = Math.round(bg.rateE * DT * 1e-3 * 65536);
    const pI = Math.round(bg.rateI * DT * 1e-3 * 65536);
    for (let s = -SETTLE; s < T; s++) {
      const r = mix32((key ^ Math.imul(s + 1, 0x85ebca6b)) + 0x6d2b79f5);
      if ((r & 0xffff) < pE) e.push(q, s);
      if (r >>> 16 < pI) i.push(q, s);
    }
  }
  save(`events-e-${seed}.i32`, e);
  save(`events-i-${seed}.i32`, i);
}

const { neurons, synapses } = c;
writeFileSync(
  join(folder, 'runs.json'),
  JSON.stringify({
    circuit: c.seed, dt: DT, settle: SETTLE, steps: T, seeds, scenarios, single,
    synapse: SYNAPSE,
    populations: POPULATIONS.map((p) => p.key),
    pop: c.cells.map((q) => q.pop),
    types: ['RS', 'IB', 'LTS', 'FS'],
    neurons: Object.fromEntries(Object.entries(neurons).map(([k, a]) => [k, Array.from(a as Float64Array)])),
    background: { gE: c.cells.map((q) => BACKGROUND[q.dynamics].gE), gI: c.cells.map((q) => BACKGROUND[q.dynamics].gI) },
    synapses: { pre: Array.from(synapses.pre), post: Array.from(synapses.post), g: Array.from(synapses.g), sign: Array.from(synapses.sign), delay: Array.from(synapses.delay) },
  }),
);
console.log(`${folder}: circuit ${c.seed}, ${seeds.length} noise seeds, ${scenarios.length} scenarios, ${single.length} single-cell runs`);
