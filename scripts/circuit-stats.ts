import { buildCircuit } from '../src/sim/circuit/build.ts';
import { POPULATIONS } from '../src/sim/cells.ts';

const seed = Number(process.argv[2] ?? 7);
const t0 = performance.now();
const c = buildCircuit(seed);
const ms = performance.now() - t0;
let dn = 0;
let an = 0;
let dl = 0;
let al = 0;
for (const q of c.cells) {
  dn += q.dendrites.n;
  an += q.axon.n;
  dl += q.dendrites.length;
  al += q.axon.length;
}
console.log(`built in ${ms.toFixed(0)} ms: ${c.cells.length} cells, ${c.connections.length} connections, ${c.synapses.count} contacts, max delay ${(c.maxDelay * 0.1).toFixed(1)} ms`);
console.log(`dendrite nodes ${dn} (${(dl / 1000).toFixed(1)} mm), axon nodes ${an} (${(al / 1000).toFixed(1)} mm)`);
POPULATIONS.forEach((p, i) => {
  const cs = c.cells.filter((q) => q.pop === i);
  const m = (f: (q: (typeof cs)[0]) => number): string => (cs.reduce((s, q) => s + f(q), 0) / cs.length).toFixed(1);
  console.log(
    p.key.padEnd(7),
    `dend ${m((q) => q.dendrites.length).padStart(7)} um  tips ${m((q) => q.dendrites.tips).padStart(5)}  axon ${m((q) => q.axon.length).padStart(7)} um  in ${m((q) => c.incoming[q.id].length).padStart(5)}  out ${m((q) => c.outgoing[q.id].length).padStart(5)}`,
  );
});
const d = Array.from(c.synapses.delay).sort((a, b) => a - b).map((x) => x * 0.1);
console.log('delay ms  min', d[0].toFixed(1), 'median', d[d.length >> 1].toFixed(1), 'p95', d[Math.floor(d.length * 0.95)].toFixed(1), 'max', d[d.length - 1].toFixed(1));
