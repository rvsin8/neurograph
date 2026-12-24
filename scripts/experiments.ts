/** Run the experiments headless at their default settings and print the paired results. */
import { buildCircuit } from '../src/sim/circuit/build.ts';
import { defaults, EXPERIMENT_ORDER, EXPERIMENTS, replicate } from '../src/sim/experiments.ts';

const seed = Number(process.argv[2] ?? 7);
const n = Number(process.argv[3] ?? 20);
const c = buildCircuit(seed);
for (const id of EXPERIMENT_ORDER) {
  const t0 = performance.now();
  const rows = replicate(c, id, defaults(EXPERIMENTS[id]), 1, n);
  console.log(`\n${EXPERIMENTS[id].title}: ${n} paired runs in ${(performance.now() - t0).toFixed(0)} ms`);
  for (const r of rows) {
    const f = (x: number): string => x.toFixed(r.digits).padStart(7);
    console.log(`  ${r.label.padEnd(20)} control ${f(r.control)}  test ${f(r.test)}  difference ${f(r.diff)} ± ${r.ci.toFixed(r.digits)} ${r.unit}`);
  }
}
