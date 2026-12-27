/** Headless look at the network's behaviour. Usage: node scripts/tune.ts [seed] [noise] [trials] */
import { POP_INDEX, POPULATIONS } from '../src/sim/cells.ts';
import { buildCircuit } from '../src/sim/circuit/build.ts';
import { Engine } from '../src/sim/engine.ts';
import type { Intervention } from '../src/sim/interventions.ts';

const seed = Number(process.argv[2] ?? 7);
const trials = Number(process.argv[3] ?? 12);
const c = buildCircuit(seed);
const NP = POPULATIONS.length;
const popOf = c.cells.map((q) => q.pop);
const L4E = c.cells.filter((q) => q.pop === POP_INDEX.L4E).map((q) => q.id);

function run(noise: number, ms: number, ivs: Intervention[]): { step: number; cell: number }[] {
  const e = new Engine(c, noise);
  const out: { step: number; cell: number }[] = [];
  for (const iv of ivs) e.apply(iv);
  for (let s = 0; s < ms * 10; s++) {
    e.step();
    for (let j = 0; j < e.firedCount; j++) out.push({ step: s, cell: e.fired[j] });
  }
  return out;
}

function perPop(sp: { step: number; cell: number }[], a: number, b: number): number[] {
  const r = new Array(NP).fill(0);
  for (const q of sp) if (q.step >= a * 10 && q.step < b * 10) r[popOf[q.cell]]++;
  return r;
}
const fmt = (a: number[], d = 1): string => a.map((x) => x.toFixed(d).padStart(7)).join('');
console.log('                         ' + POPULATIONS.map((p) => p.key.padStart(7)).join(''));

function report(name: string, ivs: Intervention[], windows: [number, number][], ms: number): void {
  const acc = windows.map(() => new Array(NP).fill(0));
  const lat: number[][] = Array.from({ length: NP }, () => []);
  for (let t = 0; t < trials; t++) {
    const sp = run(1000 + t, ms, ivs);
    windows.forEach((w, i) => perPop(sp, w[0], w[1]).forEach((x, p) => (acc[i][p] += x)));
    const seen = new Set<number>();
    for (const q of sp) if (q.step >= 3000 && q.step < 3600 && !seen.has(q.cell)) { seen.add(q.cell); lat[popOf[q.cell]].push(q.step / 10 - 300); }
  }
  windows.forEach((w, i) => {
    const hz = acc[i].map((x, p) => (x / trials / POPULATIONS[p].count / (w[1] - w[0])) * 1000);
    console.log(`${name.padEnd(11)} ${`${w[0]}-${w[1]} Hz`.padEnd(13)}${fmt(hz)}`);
  });
  const med = lat.map((l) => { l.sort((a, b) => a - b); return l.length ? l[l.length >> 1] : NaN; });
  const frac = lat.map((l, p) => l.length / trials / POPULATIONS[p].count);
  if (ivs.length) console.log(`${''.padEnd(11)} ${'latency ms'.padEnd(13)}${fmt(med)}\n${''.padEnd(11)} ${'recruited'.padEnd(13)}${fmt(frac, 2)}`);
}

const kick: Intervention = { kind: 'stimulus', at: 3000, duration: 150, amplitude: 320, targets: L4E, arm: 'test' };
report('rest', [], [[100, 300], [300, 600]], 600);
report('evoked', [kick], [[200, 300], [300, 325], [325, 360], [360, 460], [460, 560]], 560);
report('cut L4>L23', [kick, { kind: 'pathway', at: 0, pre: POP_INDEX.L4E, post: POP_INDEX.L23E, scale: 0, arm: 'test' }], [[300, 360]], 560);
for (const g of [0.75, 0.5, 0.25, 0]) report(`gI x${g}`, [{ kind: 'inhibition', at: 0, scale: g, arm: 'test' }], [[100, 600]], 600);
report('kick gI .5', [kick, { kind: 'inhibition', at: 0, scale: 0.5, arm: 'test' }], [[300, 360], [360, 460], [460, 560]], 560);
