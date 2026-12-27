/**
 * Do the findings hold in other circuits, or only in the one on show?
 * Runs every experiment in a range of circuits, the first three at their default
 * settings, and silences three types of interneuron in turn.
 *   node scripts/robustness.ts [first circuit] [last circuit] [noise seeds]
 */
import { POP_INDEX, POPULATIONS } from '../src/sim/cells.ts';
import { buildCircuit } from '../src/sim/circuit/build.ts';
import { defaults, EXPERIMENTS, replicate } from '../src/sim/experiments.ts';
import { ms, recruitment } from '../src/sim/metrics.ts';
import { Session } from '../src/sim/session.ts';

const first = Number(process.argv[2] ?? 1);
const last = Number(process.argv[3] ?? 12);
const n = Number(process.argv[4] ?? 10);
const { evoked, connectivity, inhibition } = EXPERIMENTS;

let inOrder = 0;
const all: Record<string, number[]> = {};
const note = (name: string, value: number, digits = 1): string => {
  (all[name] ??= []).push(value);
  return value.toFixed(digits);
};

console.log(`${n} noise seeds per circuit. Latencies in ms, rates in Hz, control > test.`);
for (let seed = first; seed <= last; seed++) {
  const c = buildCircuit(seed);
  const plan = evoked.plan(c, defaults(evoked));
  const s = new Session(c, 1, plan);
  const latency: number[][] = [[], [], []];
  let ok = 0;
  for (let k = 1; k <= n; k++) {
    if (k > 1) s.reset(k, plan);
    s.advance(ms(evoked.duration));
    const r = recruitment(s.rec, c, ms(evoked.onset), ms(evoked.onset + evoked.window[1]));
    const [l4, l23, l5] = [POP_INDEX.L4E, POP_INDEX.L23E, POP_INDEX.L5E].map((p) => r[p].latency);
    [l4, l23, l5].forEach((x, i) => latency[i].push(x));
    if (l4 < l23 && l23 < l5) ok++;
  }
  inOrder += ok;
  const median = (l: number[]): number => {
    const seen = l.filter(Number.isFinite).sort((a, b) => a - b);
    return seen.length ? seen[seen.length >> 1] : NaN;
  };
  const [, l23, l5] = replicate(c, 'connectivity', defaults(connectivity), 1, n);
  const [e, i, chi] = replicate(c, 'inhibition', defaults(inhibition), 1, n);
  // Change of the pyramidal cells of the layer when one interneuron type there is held silent, percent.
  const without = (key: string, readout: string): number => {
    const rows = replicate(c, 'silencing', { cells: POP_INDEX[key], current: -100 }, 1, n);
    const r = rows.find((q) => q.label === POPULATIONS[POP_INDEX[readout]].name)!;
    return (100 * r.diff) / r.control;
  };
  console.log(
    [
      `circuit ${String(seed).padStart(3)}`,
      `L4, L2/3, L5 in order ${ok}/${n}, after ${note('latency L4', median(latency[0]))} ${note('latency L2/3', median(latency[1]))} ${note('latency L5', median(latency[2]))}`,
      `pathway cut: L2/3 ${note('L2/3 intact', l23.control)} > ${note('L2/3 cut', l23.test)}, L5 ${note('L5 intact', l5.control)} > ${note('L5 cut', l5.test)}`,
      `inhibition 25%: E ${note('E unchanged', e.control)} > ${note('E rescaled', e.test)}, I ${note('I unchanged', i.control)} > ${note('I rescaled', i.test)}, synchrony ${note('synchrony unchanged', chi.control, 2)} > ${note('synchrony rescaled', chi.test, 2)}`,
      `silencing: L2/3 E ${note('% L2/3 E without L2/3 SST', without('L23SST', 'L23E'))}% without L2/3 SST, L4 E ${note('% L4 E without L4 PV', without('L4PV', 'L4E'))}% without L4 PV, L5 E ${note('% L5 E without L5 SST', without('L5SST', 'L5E'))}% without L5 SST`,
    ].join(' | '),
  );
}
console.log(`\nIn order in ${inOrder} of ${(last - first + 1) * n} runs. Smallest and largest circuit mean:`);
for (const [name, v] of Object.entries(all)) {
  const d = name.startsWith('synchrony') ? 2 : 1;
  console.log(`  ${name.padEnd(28)} ${Math.min(...v).toFixed(d)} to ${Math.max(...v).toFixed(d)}`);
}
