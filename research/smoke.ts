/** A generous catastrophic regression guard for shared CI hosts. */
import assert from 'node:assert/strict';
import { Engine } from '../src/sim/engine.ts';
import { sparse } from '../src/sim/sparse.ts';

const e = new Engine(sparse(10000), 1);
e.settle(200);
const start = performance.now();
for (let j = 0; j < 1000; j++) e.step();
const ms = performance.now() - start;
console.log({ ms, digest: e.fingerprint, spikes: e.spikeCount });
assert.equal(e.fingerprint, "f4bca25d");
assert(e.spikeCount === 686 && e.v.every(Number.isFinite));
assert(ms < 30000, '10 million updates exceeded 30 s');
