import type { Circuit } from '../../sim/circuit/build.ts';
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

/** Turning angle covered by one ring where an axon bends, radians */
const RING_TURN = 0.2;

/**
 * Round the corners of a run of nodes, in place.
 *
 * Contacts are fixed points, so an axon can turn sharply where it reaches one.
 * Points are added only beside such turns, on a cubic that passes through every
 * given node. Contacts therefore stay on the line, and each node keeps the path
 * length from which the model computed its delay.
 */
export function roundCorners(px: number[], py: number[], pz: number[], pr: number[], ps: number[]): void {
  const n = px.length;
  if (n < 3) return;
  const at = [px.slice(), py.slice(), pz.slice()];
  const r = pr.slice();
  const path = ps.slice();
  // Unit direction and length of every segment.
  const chord: number[][] = [];
  const length: number[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const d = at.map((q) => q[i + 1] - q[i]);
    const l = Math.hypot(d[0], d[1], d[2]);
    length.push(l);
    chord.push(l > 0 ? d.map((v) => v / l) : (chord[i - 1] ?? [0, 0, 0]));
  }
  // At a node the curve runs along the bisector of the two segments.
  const tangent: number[][] = [chord[0]];
  const turn: number[] = [0];
  for (let i = 1; i + 1 < n; i++) {
    const [a, b] = [chord[i - 1], chord[i]];
    const s = a.map((v, k) => v + b[k]);
    const l = Math.hypot(s[0], s[1], s[2]);
    tangent.push(l > 1e-3 ? s.map((v) => v / l) : b);
    turn.push(Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))));
  }
  tangent.push(chord[n - 2]);
  turn.push(0);

  const out = [px, py, pz];
  for (const q of [...out, pr, ps]) q.length = 1;
  for (let i = 0; i + 1 < n; i++) {
    const pieces = Math.max(1, Math.min(8, Math.round(Math.max(turn[i], turn[i + 1]) / RING_TURN)));
    for (let k = 1; k <= pieces; k++) {
      const t = k / pieces;
      const u = 1 - t;
      const l = length[i];
      for (let a = 0; a < 3; a++) {
        const q = at[a];
        out[a].push(k === pieces ? q[i + 1] : u * u * (1 + 2 * t) * q[i] + t * t * (3 - 2 * t) * q[i + 1] + t * u * l * (u * tangent[i][a] - t * tangent[i + 1][a]));
      }
      pr.push(r[i] * u + r[i + 1] * t);
      ps.push(path[i] * u + path[i + 1] * t);
    }
  }
}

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
  /** Keep every n-th node along a branch, besides contacts and corners */
  stride: number;
}

/** Does a branch turn by more than 45 degrees at node i? Its neighbours lie either side of it. */
function corner(t: Tree, i: number): boolean {
  const [ax, ay, az] = [t.x[i] - t.x[i - 1], t.y[i] - t.y[i - 1], t.z[i] - t.z[i - 1]];
  const [bx, by, bz] = [t.x[i + 1] - t.x[i], t.y[i + 1] - t.y[i], t.z[i + 1] - t.z[i]];
  return ax * bx + ay * by + az * bz < 0.707 * Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
}

function sweepTree(b: TubeBuilder, cell: number, t: Tree, somaRadius: number, d: NeuriteDetail): void {
  // An axon has to touch its contacts at every level of detail.
  const contacts = new Set(t.siteNode);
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
      pr.push(r);
      ps.push(t.path[i]);
    };
    // Side branches start on their parent's centre line, already inside it.
    if (attach > 0) put(attach, Math.min(t.radius[attach], t.radius[first] * 1.1));
    for (let q = 0; q < count; q++) {
      const i = first + q;
      // Start from the last node inside the cell body, which hides the open end.
      if (attach === 0 && q < count - 2 && t.path[i + 1] < somaRadius * 0.9) continue;
      if (q > 1 && q < count - 2 && q % d.stride !== 0 && !contacts.has(i) && !corner(t, i)) continue;
      put(i, t.radius[i]);
    }
    if (contacts.size > 0) roundCorners(px, py, pz, pr, ps);
    b.sweep(cell, px, py, pz, pr, ps, d.sides);
  }
}

export function buildDendrites(c: Circuit, occ: Occlusion, d: NeuriteDetail): TubeMesh {
  const b = new TubeBuilder(occ);
  for (const q of c.cells) sweepTree(b, q.id, q.dendrites, q.radius, d);
  return b.finish();
}

export function buildAxons(c: Circuit, occ: Occlusion, d: NeuriteDetail): TubeMesh {
  const b = new TubeBuilder(occ);
  for (const q of c.cells) sweepTree(b, q.id, q.axon, q.radius, { sides: d.sides * 0.8, stride: d.stride });
  return b.finish();
}
