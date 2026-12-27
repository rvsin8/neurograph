/**
 * Numerical validation, run headless:
 *   node scripts/validate.ts        (V8)
 *   bun  scripts/validate.ts        (JavaScriptCore)
 * Matching digests mean the run is bit-identical on both engines.
 */
import { DYNAMICS, POP_INDEX, type Dynamics } from '../src/sim/cells.ts';
import { buildCircuit, DT } from '../src/sim/circuit/build.ts';
import { Engine } from '../src/sim/engine.ts';
import type { Intervention } from '../src/sim/interventions.ts';

const engineName = 'Bun' in globalThis ? 'JavaScriptCore (Bun)' : 'V8 (Node)';
console.log(`engine: ${engineName}`);

const digest = (a: ArrayLike<number>): string => {
  const f = new Float64Array(1);
  const b = new Uint32Array(f.buffer);
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < a.length; i++) {
    f[0] = a[i];
    h = Math.imul(h ^ b[0], 0x01000193);
    h = Math.imul(h ^ b[1], 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
};

for (const seed of [7, 1, 42]) {
  const c = buildCircuit(seed);
  const l4 = c.cells.filter((q) => q.pop === POP_INDEX.L4E).map((q) => q.id);
  const kick: Intervention = { kind: 'stimulus', at: 1000, duration: 150, amplitude: 320, targets: l4, arm: 'test' };
  const e = new Engine(c, 2024);
  e.apply(kick);
  for (let s = 0; s < 10000; s++) e.step();
  console.log(`circuit ${seed}: paths ${digest(c.synapses.path)}  spikes after 1 s ${e.fingerprint} (${e.spikeCount})  voltages ${digest(e.v)}`);
}

// Convergence: refine the integrator, keep noise and delays identical.
if (process.argv.includes('--convergence')) {
  const c = buildCircuit(7);
  const firstOf = (dyn: Dynamics): number => c.cells.find((q) => q.dynamics === dyn)!.id;
  const amp: Record<Dynamics, number> = { RS: 150, IB: 500, LTS: 250, FS: 200 };
  const trainOf = (dyn: Dynamics, refine: number): number[] => {
    // Cut every synapse and all background so only the injected current acts.
    const bare = { ...c, synapses: { ...c.synapses, g: new Float64Array(c.synapses.count) } };
    const e = new Engine(bare, 1, refine);
    e.silenceBackground();
    const id = firstOf(dyn);
    e.apply({ kind: 'stimulus', at: 0, duration: 5000, amplitude: amp[dyn], targets: [id], arm: 'test' });
    const out: number[] = [];
    for (let s = 0; s < 5000; s++) {
      e.step();
      for (let j = 0; j < e.firedCount; j++) if (e.fired[j] === id) out.push(s * DT);
    }
    return out;
  };
  console.log('\nsingle cells, constant current for 500 ms, engine integrator against 50x refinement');
  for (const dyn of Object.keys(DYNAMICS) as Dynamics[]) {
    const ref = trainOf(dyn, 50);
    const got = trainOf(dyn, 1);
    const m = Math.min(ref.length, got.length);
    console.log(`${dyn.padEnd(4)} ${amp[dyn]} pA: ${got.length} spikes (reference ${ref.length}), last matched spike off by ${(got[m - 1] - ref[m - 1]).toFixed(1)} ms`);
  }
  console.log('\nnetwork, 1 s, mean spikes per second over 6 noise seeds');
  for (const refine of [1, 2, 5]) {
    let total = 0;
    for (let t = 0; t < 6; t++) {
      const e = new Engine(c, 500 + t, refine);
      for (let s = 0; s < 10000; s++) e.step();
      total += e.spikeCount;
    }
    console.log(`sub-steps x${refine}: ${(total / 6).toFixed(1)}`);
  }
}
