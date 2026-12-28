import { DYNAMICS, POPULATIONS } from './cells.ts';
import { DYN_CODE } from './circuit/build.ts';
import type { EngineCircuit } from './engine.ts';
import { Rng } from './rng.ts';

/** Fixed out-degree stress fixture. Synthetic, without anatomical interpretation. */
export function sparse(n: number, degree = 16, seed = 7): EngineCircuit {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(degree) ||
      degree < 1 || degree >= n || n * degree > 0x7fffffff) throw new RangeError('Invalid graph size');
  const rng = new Rng(seed, 401);
  const e = POPULATIONS.findIndex(p => p.dynamics === 'RS');
  const i = POPULATIONS.findIndex(p => p.dynamics === 'FS');
  const cells = Array.from({ length: n }, (_, id) => {
    const pop = id % 5 === 4 ? i : e;
    return { pop, dynamics: POPULATIONS[pop].dynamics };
  });
  const field = (k: 'C' | 'k' | 'vr' | 'vt' | 'vpeak' | 'a' | 'b' | 'c' | 'd') =>
    Float64Array.from(cells, cell => DYNAMICS[cell.dynamics][k]);
  const neurons = {
    C: field('C'), k: field('k'), vr: field('vr'), vt: field('vt'), vpeak: field('vpeak'),
    a: field('a'), b: field('b'), c: field('c'), d: field('d'),
    dyn: Uint8Array.from(cells, cell => DYN_CODE[cell.dynamics]),
  };
  const count = n * degree;
  const pre = new Uint32Array(count);
  const post = new Uint32Array(count);
  const g = new Float64Array(count);
  const sign = new Int8Array(count);
  const delay = new Uint16Array(count);
  const connection = new Int32Array(count);
  const outStart = new Int32Array(n + 1);
  const maxDelay = 40;
  for (let id = 0; id < n; id++) {
    const used = new Set([id]);
    outStart[id] = id * degree;
    for (let k = id * degree; k < (id + 1) * degree; k++) {
      let target = Math.floor(rng.next() * n);
      while (used.has(target)) target = Math.floor(rng.next() * n);
      used.add(target);
      pre[k] = id;
      post[k] = target;
      connection[k] = k;
      sign[k] = POPULATIONS[cells[id].pop].sign;
      g[k] = sign[k] > 0 ? 0.5 : 1;
      delay[k] = 1 + Math.floor(maxDelay * rng.next());
    }
  }
  outStart[n] = count;
  return { cells, neurons, connections: { length: count }, outStart, maxDelay,
    synapses: { count, pre, post, connection, sign, g, delay } };
}
