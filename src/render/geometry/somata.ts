import type { Circuit } from '../../sim/circuit/build.ts';
import { nearbyStems, somaDistanceNear, STEM_REACH, type SomaField } from '../../sim/circuit/soma.ts';
import type { Occlusion } from './occlusion.ts';

export interface SomaMesh {
  position: Float32Array;
  normal: Int8Array;
  cell: Uint16Array;
  /** ambient, key light, distance from soma centre / 40 um, pad */
  bake: Uint8Array;
  index: Uint32Array;
  vertices: number;
  triangles: number;
}

/**
 * Mesh every cell body with naive surface nets over its distance field.
 *
 * Because soma, dendrite stems and axon hillock are one smooth-blended field,
 * the surface flows from the body into each branch. A few micrometres out it
 * slips inside the tube drawn along that branch, which takes over from there.
 */
export function buildSomata(c: Circuit, occ: Occlusion, voxel: number): SomaMesh {
  const position: number[] = [];
  const normal: number[] = [];
  const cell: number[] = [];
  const bake: number[] = [];
  const index: number[] = [];

  for (const q of c.cells) {
    const f = q.field;
    const R = q.radius + STEM_REACH + 4;
    const N = Math.ceil((2 * R) / voxel) + 1;
    const ox = f.center.x - R;
    const oy = f.center.y - R;
    const oz = f.center.z - R;
    const field = sampleField(f, ox, oy, oz, N, voxel);
    const vert = new Int32Array(N * N * N).fill(-1);
    const id = (i: number, j: number, k: number): number => i + N * (j + N * k);

    for (let k = 0; k < N - 1; k++) {
      for (let j = 0; j < N - 1; j++) {
        for (let i = 0; i < N - 1; i++) {
          let mask = 0;
          for (let v = 0; v < 8; v++) if (field[id(i + (v & 1), j + ((v >> 1) & 1), k + (v >> 2))] < 0) mask |= 1 << v;
          if (mask === 0 || mask === 255) continue;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let m = 0;
          for (let e = 0; e < 12; e++) {
            const a = EDGES[e * 2];
            const b = EDGES[e * 2 + 1];
            if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
            const da = field[id(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))];
            const db = field[id(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))];
            const t = da / (da - db);
            sx += (a & 1) + ((b & 1) - (a & 1)) * t;
            sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
            sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
            m++;
          }
          const x = ox + (i + sx / m) * voxel;
          const y = oy + (j + sy / m) * voxel;
          const z = oz + (k + sz / m) * voxel;
          const g = gridGradient(field, N, i, j, k, sx / m, sy / m, sz / m);
          vert[id(i, j, k)] = cell.length;
          position.push(x, y, z);
          normal.push(Math.round(127 * g[0]), Math.round(127 * g[1]), Math.round(127 * g[2]), 0);
          cell.push(q.id);
          // Crevice darkening from the field itself, on top of tissue occlusion.
          let open = 0;
          for (const h of [2, 4.5, 8]) {
            const a = Math.round((x + g[0] * h - ox) / voxel);
            const b = Math.round((y + g[1] * h - oy) / voxel);
            const c2 = Math.round((z + g[2] * h - oz) / voxel);
            const inside = a >= 0 && b >= 0 && c2 >= 0 && a < N && b < N && c2 < N;
            open += inside ? Math.min(1, Math.max(0, field[id(a, b, c2)] / h)) : 1;
          }
          const far = Math.hypot(x - f.center.x, y - f.center.y, z - f.center.z) / 40;
          bake.push(
            Math.round(255 * occ.ambient(x, y, z) * (0.3 + 0.7 * Math.min(1, open / 2.7))),
            Math.round(255 * occ.key(x, y, z)),
            Math.round(255 * Math.min(1, far)),
            0,
          );
        }
      }
    }

    for (let k = 1; k < N - 1; k++) {
      for (let j = 1; j < N - 1; j++) {
        for (let i = 1; i < N - 1; i++) {
          const a = field[id(i, j, k)] < 0;
          const quad = (v0: number, v1: number, v2: number, v3: number, flip: boolean): void => {
            if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
            if (flip) index.push(v0, v2, v1, v0, v3, v2);
            else index.push(v0, v1, v2, v0, v2, v3);
          };
          if (i < N - 2 && a !== field[id(i + 1, j, k)] < 0) {
            quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !a);
          }
          if (j < N - 2 && a !== field[id(i, j + 1, k)] < 0) {
            quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !a);
          }
          if (k < N - 2 && a !== field[id(i, j, k + 1)] < 0) {
            quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !a);
          }
        }
      }
    }
  }

  return {
    position: Float32Array.from(position),
    normal: Int8Array.from(normal),
    cell: Uint16Array.from(cell),
    bake: Uint8Array.from(bake),
    index: Uint32Array.from(index),
    vertices: cell.length,
    triangles: index.length / 3,
  };
}

const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

const BLOCK = 4;

/**
 * Sample the field block by block. Blocks well away from the surface are
 * filled with their centre value; the rest visit only the stems near them.
 */
function sampleField(f: SomaField, ox: number, oy: number, oz: number, N: number, h: number): Float32Array {
  const values = new Float32Array(N * N * N);
  const scratch = new Float64Array(f.stems.length / 8);
  const half = ((BLOCK - 1) / 2) * h * 1.7321;
  for (let k0 = 0; k0 < N; k0 += BLOCK) {
    for (let j0 = 0; j0 < N; j0 += BLOCK) {
      for (let i0 = 0; i0 < N; i0 += BLOCK) {
        const cx = ox + (i0 + (BLOCK - 1) / 2) * h;
        const cy = oy + (j0 + (BLOCK - 1) / 2) * h;
        const cz = oz + (k0 + (BLOCK - 1) / 2) * h;
        const near = nearbyStems(f, cx, cy, cz, half, scratch);
        const mid = somaDistanceNear(f, near, cx, cy, cz);
        // Leave a margin so normals never difference across a filled block.
        const skip = Math.abs(mid) > half + 3.2 * h;
        for (let k = k0; k < Math.min(N, k0 + BLOCK); k++) {
          for (let j = j0; j < Math.min(N, j0 + BLOCK); j++) {
            for (let i = i0; i < Math.min(N, i0 + BLOCK); i++) {
              values[i + N * (j + N * k)] = skip ? mid : somaDistanceNear(f, near, ox + i * h, oy + j * h, oz + k * h);
            }
          }
        }
      }
    }
  }
  return values;
}

/** Trilinearly interpolated central differences of the sampled field. */
function gridGradient(f: Float32Array, N: number, i: number, j: number, k: number, u: number, v: number, w: number): [number, number, number] {
  let gx = 0;
  let gy = 0;
  let gz = 0;
  const top = N - 1;
  for (let c = 0; c < 8; c++) {
    const a = i + (c & 1);
    const b = j + ((c >> 1) & 1);
    const d = k + (c >> 2);
    const weight = (c & 1 ? u : 1 - u) * ((c >> 1) & 1 ? v : 1 - v) * (c >> 2 ? w : 1 - w);
    const at = (x: number, y: number, z: number): number =>
      f[Math.min(top, Math.max(0, x)) + N * (Math.min(top, Math.max(0, y)) + N * Math.min(top, Math.max(0, z)))];
    gx += weight * (at(a + 1, b, d) - at(a - 1, b, d));
    gy += weight * (at(a, b + 1, d) - at(a, b - 1, d));
    gz += weight * (at(a, b, d + 1) - at(a, b, d - 1));
  }
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}
