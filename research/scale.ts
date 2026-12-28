import { cpus } from 'node:os';
import { Engine } from '../src/sim/engine.ts';
import { sparse } from '../src/sim/sparse.ts';
import { circuit } from '../tests/unit/fixture.ts';

const n = Number(process.argv[2]);
const c = n === 94 ? circuit() : sparse(n);
const samples = [];
for (const seed of [1, 2, 3]) {
  const e = new Engine(c, seed);
  const steps = n === 94 ? 10000 : 1000;
  e.settle(steps / 5);
  const start = performance.now();
  for (let i = 0; i < steps; i++) e.step();
  const ms = performance.now() - start;
  samples.push({ seed, steps, ms, spikes: e.spikeCount, digest: e.fingerprint, updatesPerSecond: 1000*n*steps/ms });
}
console.log(JSON.stringify({ n, cpu: cpus()[0].model, node: process.version, maxRssKiB: process.resourceUsage().maxRSS, samples }, null, 2));
