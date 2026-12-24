import type { Circuit } from '../../sim/circuit/build.ts';
import { STEM_REACH } from '../../sim/circuit/soma.ts';
import type { Tree } from '../../sim/circuit/tree.ts';
import type { Occlusion } from './occlusion.ts';

/**
 * Tube mesh in "centre + normal * radius" form. The vertex shader applies the
 * radius, which lets it widen sub-pixel branches to a stable minimum and swell
 * an axon where a spike is passing.
 */
export interface TubeMesh {
  /** Centre line position, xyz */
  center: Float32Array;
  /** Radial direction, xyz + pad, normalised bytes */
  normal: Int8Array;
  /** Tangent, xyz + pad, normalised bytes */
  tangent: Int8Array;
  /** radius, path length from soma */
  shape: Float32Array;
  /** Owning cell */
  cell: Uint16Array;
  /** ambient, key light, pad, pad */
  bake: Uint8Array;
  index: Uint32Array;
  vertices: number;
  triangles: number;
}

/** Append-only typed buffer. Far cheaper than number[] at millions of elements. */
class Grow<T extends Float32Array | Int8Array | Uint8Array | Uint16Array | Uint32Array> {
  data: T;
  length = 0;
  private readonly make: (n: number) => T;

  constructor(make: (n: number) => T, capacity: number) {
    this.make = make;
    this.data = make(capacity);
  }

  reserve(extra: number): void {
    if (this.length + extra <= this.data.length) return;
    const next = this.make(Math.max(this.data.length * 2, this.length + extra));
    next.set(this.data as never);
    this.data = next;
  }

  finish(): T {
    return this.data.slice(0, this.length) as T;
  }
}

const sidesFor = (r: number, detail: number): number => {
  const s = r > 2 ? 12 : r > 1.15 ? 9 : r > 0.65 ? 7 : 5;
  return Math.max(3, Math.round(s * detail));
};

export class TubeBuilder {
  private readonly center = new Grow((n) => new Float32Array(n), 1 << 20);
  private readonly normal = new Grow((n) => new Int8Array(n), 1 << 20);
  private readonly tangent = new Grow((n) => new Int8Array(n), 1 << 20);
  private readonly shape = new Grow((n) => new Float32Array(n), 1 << 19);
  private readonly cell = new Grow((n) => new Uint16Array(n), 1 << 18);
  private readonly bake = new Grow((n) => new Uint8Array(n), 1 << 20);
  private readonly index = new Grow((n) => new Uint32Array(n), 1 << 21);
  private readonly occ: Occlusion;

  constructor(occ: Occlusion) {
    this.occ = occ;
  }

  private vertex(px: number, py: number, pz: number, nx: number, ny: number, nz: number, tx: number, ty: number, tz: number, r: number, path: number, cell: number, ao: number, key: number): void {
    const { center: c, normal: n, tangent: t, shape: s, cell: id, bake: b } = this;
    c.data[c.length++] = px;
    c.data[c.length++] = py;
    c.data[c.length++] = pz;
    n.data[n.length] = Math.round(127 * nx);
    n.data[n.length + 1] = Math.round(127 * ny);
    n.data[n.length + 2] = Math.round(127 * nz);
    n.length += 4;
    t.data[t.length] = Math.round(127 * tx);
    t.data[t.length + 1] = Math.round(127 * ty);
    t.data[t.length + 2] = Math.round(127 * tz);
    t.length += 4;
    s.data[s.length++] = r;
    s.data[s.length++] = path;
    id.data[id.length++] = cell;
    b.data[b.length] = ao;
    b.data[b.length + 1] = key;
    b.length += 4;
  }

  private triangle(a: number, b: number, c: number): void {
    const i = this.index;
    i.data[i.length++] = a;
    i.data[i.length++] = b;
    i.data[i.length++] = c;
  }

  /** Join two rings that may differ in side count, without cracks. */
  private stitch(a: number, m: number, b: number, n: number): void {
    let i = 0;
    let j = 0;
    while (i < m || j < n) {
      // Advance along whichever ring is behind in angle.
      if (j >= n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        this.triangle(a + (i % m), a + ((i + 1) % m), b + (j % n));
        i++;
      } else {
        this.triangle(a + (i % m), b + ((j + 1) % n), b + (j % n));
        j++;
      }
    }
  }

  /** Sweep a run of nodes. Side count drops along the way as the branch thins. */
  sweep(cell: number, px: number[], py: number[], pz: number[], pr: number[], ps: number[], detail: number): void {
    const n = px.length;
    if (n < 2) return;
    const most = n * 13 + 1;
    for (const g of [this.center, this.normal, this.tangent, this.shape, this.cell, this.bake] as const) g.reserve(most * 4);
    this.index.reserve(most * 6);
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let prevBase = -1;
    let prevSides = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      let tx = px[b] - px[a];
      let ty = py[b] - py[a];
      let tz = pz[b] - pz[a];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      if (i === 0) {
        // Any vector not parallel to the tangent starts the frame.
        const ax = Math.abs(tx) < 0.8 ? 1 : 0;
        const ay = ax ? 0 : 1;
        nx = ay * tz;
        ny = -ax * tz;
        nz = ax * ty - ay * tx;
      }
      // Parallel transport: remove the tangential part of the previous normal.
      const d = nx * tx + ny * ty + nz * tz;
      nx -= d * tx;
      ny -= d * ty;
      nz -= d * tz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const bx = ty * nz - tz * ny;
      const by = tz * nx - tx * nz;
      const bz = tx * ny - ty * nx;

      const sides = sidesFor(pr[i], detail);
      const ao = Math.round(255 * this.occ.ambient(px[i], py[i], pz[i]));
      const key = Math.round(255 * this.occ.key(px[i], py[i], pz[i]));
      const ring = (count: number): number => {
        const base = this.cell.length;
        for (let s = 0; s < count; s++) {
          const a2 = (s / count) * Math.PI * 2;
          const c = Math.cos(a2);
          const q = Math.sin(a2);
          this.vertex(px[i], py[i], pz[i], nx * c + bx * q, ny * c + by * q, nz * c + bz * q, tx, ty, tz, pr[i], ps[i], cell, ao, key);
        }
        return base;
      };
      const base = ring(sides);
      if (prevBase >= 0) this.stitch(prevBase, prevSides, base, sides);
      prevBase = base;
      prevSides = sides;
    }
    // Close the tip.
    const tip = this.cell.length;
    const e = n - 1;
    const tl = Math.hypot(px[e] - px[e - 1], py[e] - py[e - 1], pz[e] - pz[e - 1]) || 1;
    const tx = (px[e] - px[e - 1]) / tl;
    const ty = (py[e] - py[e - 1]) / tl;
    const tz = (pz[e] - pz[e - 1]) / tl;
    const ao = Math.round(255 * this.occ.ambient(px[e], py[e], pz[e]));
    const key = Math.round(255 * this.occ.key(px[e], py[e], pz[e]));
    this.vertex(px[e] + tx * pr[e], py[e] + ty * pr[e], pz[e] + tz * pr[e], tx, ty, tz, tx, ty, tz, 0, ps[e], cell, ao, key);
    for (let s = 0; s < prevSides; s++) this.triangle(prevBase + s, prevBase + ((s + 1) % prevSides), tip);
  }

  finish(): TubeMesh {
    return {
      center: this.center.finish(),
      normal: this.normal.finish(),
      tangent: this.tangent.finish(),
      shape: this.shape.finish(),
      cell: this.cell.finish(),
      bake: this.bake.finish(),
      index: this.index.finish(),
      vertices: this.cell.length,
      triangles: this.index.length / 3,
    };
  }
}

export interface NeuriteDetail {
  /** Multiplies the number of sides per tube */
  sides: number;
  /** Keep every n-th node along a branch */
  stride: number;
}

function sweepTree(b: TubeBuilder, cell: number, t: Tree, somaRadius: number, scale: number, d: NeuriteDetail): void {
  const px: number[] = [];
  const py: number[] = [];
  const pz: number[] = [];
  const pr: number[] = [];
  const ps: number[] = [];
  for (let p = 0; p < t.paths.length; p += 3) {
    const attach = t.paths[p];
    const first = t.paths[p + 1];
    const count = t.paths[p + 2];
    if (attach < 0) continue;
    px.length = py.length = pz.length = pr.length = ps.length = 0;
    const put = (i: number, r: number): void => {
      px.push(t.x[i]);
      py.push(t.y[i]);
      pz.push(t.z[i]);
      pr.push(r * scale);
      ps.push(t.path[i]);
    };
    // Side branches start on their parent's centre line, already inside it.
    if (attach > 0) put(attach, Math.min(t.radius[attach], t.radius[first] * 1.1));
    for (let q = 0; q < count; q++) {
      const i = first + q;
      // The soma mesh covers the first stretch; the tube emerges from inside it.
      if (attach === 0 && t.path[i] < somaRadius + STEM_REACH - 7 && q < count - 2) continue;
      if (q > 1 && q < count - 2 && q % d.stride !== 0) continue;
      put(i, t.radius[i]);
    }
    b.sweep(cell, px, py, pz, pr, ps, d.sides);
  }
}

export function buildDendrites(c: Circuit, occ: Occlusion, d: NeuriteDetail): TubeMesh {
  const b = new TubeBuilder(occ);
  for (const q of c.cells) sweepTree(b, q.id, q.dendrites, q.radius, 1, d);
  return b.finish();
}

export function buildAxons(c: Circuit, occ: Occlusion, d: NeuriteDetail): TubeMesh {
  const b = new TubeBuilder(occ);
  for (const q of c.cells) sweepTree(b, q.id, q.axon, q.radius, 1, { sides: d.sides * 0.8, stride: d.stride });
  return b.finish();
}
