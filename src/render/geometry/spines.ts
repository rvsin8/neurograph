import type { Circuit } from '../../sim/circuit/build.ts';
import { Rng } from '../../sim/rng.ts';
import type { Occlusion } from './occlusion.ts';

/**
 * Dendritic spines, grouped into spatial blocks so only those near the camera
 * are drawn. They are anatomy, not simulated compartments: each one shows the
 * membrane potential of the cell it belongs to.
 */
export interface SpineBlock {
  center: [number, number, number];
  radius: number;
  count: number;
  /** Base position and length, micrometres */
  seat: Float32Array;
  /** Outward direction, normalised bytes, xyz + pad */
  direction: Int8Array;
  cell: Uint16Array;
  /** ambient, key */
  bake: Uint8Array;
}

const BLOCK = 170;
/** No spines this close to the soma, micrometres of path */
const BARE = 26;

/** `density` is spines per micrometre of dendrite. */
export function buildSpines(c: Circuit, occ: Occlusion, density: number): SpineBlock[] {
  if (density <= 0) return [];
  const blocks = new Map<string, number[]>();
  for (const cell of c.cells) {
    if (cell.sign < 0) continue; // cortical interneurons are sparsely spined
    const t = cell.dendrites;
    const rng = new Rng(c.seed, 7000 + cell.id);
    let due = rng.next() / density;
    for (let i = 1; i < t.n; i++) {
      const p = t.parent[i];
      const L = t.path[i] - t.path[p];
      if (L <= 0 || t.path[p] < BARE) continue;
      // Thick proximal trunks carry fewer spines than thin branches.
      const thin = Math.min(1, 1.5 / t.radius[i]);
      due -= L * thin;
      while (due < 0) {
        const u = Math.min(1, Math.max(0, -due / (L * thin)));
        const x = t.x[i] + (t.x[p] - t.x[i]) * u;
        const y = t.y[i] + (t.y[p] - t.y[i]) * u;
        const z = t.z[i] + (t.z[p] - t.z[i]) * u;
        const tx = (t.x[i] - t.x[p]) / L;
        const ty = (t.y[i] - t.y[p]) / L;
        const tz = (t.z[i] - t.z[p]) / L;
        let dx = rng.normal();
        let dy = rng.normal();
        let dz = rng.normal();
        const along = (dx * tx + dy * ty + dz * tz) * 0.8;
        dx -= along * tx;
        dy -= along * ty;
        dz -= along * tz;
        const l = Math.hypot(dx, dy, dz) || 1;
        const r = t.radius[i] * 0.72;
        const key = `${Math.floor(x / BLOCK)},${Math.floor(y / BLOCK)},${Math.floor(z / BLOCK)}`;
        let list = blocks.get(key);
        if (!list) blocks.set(key, (list = []));
        list.push(x + (dx / l) * r, y + (dy / l) * r, z + (dz / l) * r, rng.range(1.5, 2.7), dx / l, dy / l, dz / l, cell.id);
        due += rng.range(0.35, 1.65) / density;
      }
    }
  }
  const out: SpineBlock[] = [];
  for (const list of blocks.values()) {
    const count = list.length / 8;
    const seat = new Float32Array(count * 4);
    const direction = new Int8Array(count * 4);
    const cell = new Uint16Array(count);
    const bake = new Uint8Array(count * 2);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < count; k++) {
      const o = k * 8;
      for (let a = 0; a < 4; a++) seat[k * 4 + a] = list[o + a];
      for (let a = 0; a < 3; a++) {
        direction[k * 4 + a] = Math.round(127 * list[o + 4 + a]);
        lo[a] = Math.min(lo[a], list[o + a]);
        hi[a] = Math.max(hi[a], list[o + a]);
      }
      cell[k] = list[o + 7];
      bake[k * 2] = Math.round(255 * occ.ambient(list[o], list[o + 1], list[o + 2]));
      bake[k * 2 + 1] = Math.round(255 * occ.key(list[o], list[o + 1], list[o + 2]));
    }
    out.push({
      center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
      radius: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 3,
      count,
      seat,
      direction,
      cell,
      bake,
    });
  }
  return out;
}
