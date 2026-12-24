import { dcos, dexp, dpow, dsin, PI, TAU } from '../detmath.ts';
import type { Rng } from '../rng.ts';

/** SWC structure identifiers, the exchange standard for reconstructed neurons. */
export const SWC = { soma: 1, axon: 2, basal: 3, apical: 4 } as const;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** A coarse node of a growing tree, before curves are fitted. */
export interface GrowNode extends Vec3 {
  parent: number;
  kids: number;
  maxKids: number;
  path: number;
  kind: number;
  /** Index of the synaptic contact this node must reach, or -1 */
  site: number;
}

export interface Carrier extends Vec3 {
  kind: number;
  site: number;
}

/**
 * A finished neurite tree, sampled densely enough to draw and to measure.
 *
 * Nodes are stored as contiguous runs ("paths"). Each path follows the
 * straightest continuation through its branch points, so a tube drawn along it
 * never breaks where a side branch leaves.
 */
export interface Tree {
  n: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  parent: Int32Array;
  radius: Float64Array;
  /** Path length from the root, micrometres */
  path: Float64Array;
  kind: Uint8Array;
  /** Triplets: [parent node or -1, first node, node count] */
  paths: Int32Array;
  /** For each contact site handed to the grower, the node that reaches it */
  siteNode: Int32Array;
  length: number;
  tips: number;
}

export function node(p: Vec3, parent: number, kind: number, maxKids: number, path: number, site = -1): GrowNode {
  return { x: p.x, y: p.y, z: p.z, parent, kids: 0, maxKids, path, kind, site };
}

export function dist(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Append a node to an existing seed tree, keeping path length and child counts right. */
export function extend(nodes: GrowNode[], parent: number, p: Vec3, kind: number, maxKids: number): number {
  const q = nodes[parent];
  nodes.push(node(p, parent, kind, maxKids, q.path + dist(q, p)));
  q.kids++;
  return nodes.length - 1;
}

/**
 * Balanced minimum spanning tree (Cuntz, Forstner, Borst & Häusser 2010,
 * "One rule to grow them all", PLoS Comput Biol 6:e1000877).
 *
 * Carrier points join the tree one at a time, each at the node that minimises
 *     wiring added + bf * path length to the soma.
 * bf = 0 minimises cable; larger values favour direct, faster paths.
 *
 * `turn` adds a mild cost for doubling back, which the published rule leaves
 * out. Without it a few terminal branches curl into hooks.
 */
export function growSpanningTree(nodes: GrowNode[], carriers: Carrier[], bf: number, turn = 0): void {
  const m = carriers.length;
  const best = new Float64Array(m).fill(Infinity);
  const from = new Int32Array(m).fill(-1);
  const done = new Uint8Array(m);

  const cost = (c: Carrier, q: GrowNode): number => {
    const d = dist(c, q);
    let bend = 0;
    if (turn > 0 && q.parent >= 0 && d > 0) {
      const p = nodes[q.parent];
      const l = dist(p, q) || 1;
      const cos = ((q.x - p.x) * (c.x - q.x) + (q.y - p.y) * (c.y - q.y) + (q.z - p.z) * (c.z - q.z)) / (l * d);
      if (cos < 0.25) bend = turn * (0.25 - cos) * (d + 12);
    }
    return d + bf * (q.path + d) + bend;
  };
  const consider = (i: number, j: number): void => {
    const q = nodes[j];
    if (q.kids >= q.maxKids) return;
    const c = cost(carriers[i], q);
    if (c < best[i]) {
      best[i] = c;
      from[i] = j;
    }
  };

  for (let i = 0; i < m; i++) for (let j = 0; j < nodes.length; j++) consider(i, j);

  for (let added = 0; added < m; added++) {
    let pick = -1;
    for (let i = 0; i < m; i++) if (!done[i] && from[i] >= 0 && (pick < 0 || best[i] < best[pick])) pick = i;
    if (pick < 0) return;
    done[pick] = 1;
    const c = carriers[pick];
    const j = from[pick];
    const parent = nodes[j];
    const id = nodes.length;
    nodes.push(node(c, j, c.kind, 2, parent.path + dist(c, parent), c.site));
    parent.kids++;
    const saturated = parent.kids >= parent.maxKids;
    for (let i = 0; i < m; i++) {
      if (done[i]) continue;
      if (saturated && from[i] === j) {
        best[i] = Infinity;
        from[i] = -1;
        for (let q = 0; q < nodes.length; q++) consider(i, q);
      } else consider(i, id);
    }
  }
}

/** Drop terminal stubs shorter than `min`. Returns a reindexed tree. */
export function pruneStubs(nodes: GrowNode[], min: number): GrowNode[] {
  const keep = nodes.map((q) => q.kids > 0 || q.parent < 0 || q.site >= 0 || dist(q, nodes[q.parent]) >= min);
  const index = new Int32Array(nodes.length).fill(-1);
  const out: GrowNode[] = [];
  nodes.forEach((q, i) => {
    if (!keep[i]) {
      nodes[q.parent].kids--;
      return;
    }
    index[i] = out.length;
    out.push({ ...q, parent: q.parent < 0 ? -1 : index[q.parent] });
  });
  return out;
}

export interface RefineOptions {
  /** Spacing of the fitted curve, micrometres */
  step: number;
  /** Radius of a terminal branch, micrometres */
  tipRadius: number;
  /** Exponent relating branch radius to the number of tips it feeds (Rall: 2/3) */
  power: number;
  maxRadius: number;
  /** Random-walk length scale of the path, micrometres. Sets tortuosity. */
  wander: number;
  /** How sharply side branches leave their parent, 0 = direct, 1 = tangential */
  sweep: number;
  sites: number;
  /** Relative variation of calibre along a branch */
  rough: number;
  /** Chance per node of a swelling. Interneuron dendrites are characteristically beaded. */
  beads: number;
  /** Pushes a point out of any obstacle it lands in */
  avoid?: (x: number, y: number, z: number) => Vec3 | null;
  /** The tree's own soma: branches that return to it are kept outside */
  self?: Vec3 & { r: number };
}

/**
 * Fit smooth curves through a coarse tree and assign calibre.
 *
 * Edges become cubic Hermite segments that share tangents along the main path.
 * A pinned random walk (Karhunen-Loeve expansion of a Brownian bridge) adds
 * tortuosity without moving branch points or synapses.
 */
export function refineTree(nodes: GrowNode[], rng: Rng, o: RefineOptions): Tree {
  const n = nodes.length;
  const kids: number[][] = Array.from({ length: n }, () => []);
  for (let i = 1; i < n; i++) kids[nodes[i].parent].push(i);

  const tips = new Float64Array(n);
  const reach = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    if (kids[i].length === 0) tips[i] = 1;
    for (const k of kids[i]) {
      tips[i] += tips[k];
      const r = reach[k] + dist(nodes[i], nodes[k]);
      if (r > reach[i]) reach[i] = r;
    }
  }

  // The main child is the one that continues the parent's direction, weighted by size.
  const main = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (nodes[i].parent < 0) continue;
    const p = nodes[nodes[i].parent];
    const q = nodes[i];
    const pl = dist(p, q) || 1;
    let bestScore = -Infinity;
    for (const k of kids[i]) {
      const c = nodes[k];
      const cl = dist(q, c) || 1;
      const align = ((q.x - p.x) * (c.x - q.x) + (q.y - p.y) * (c.y - q.y) + (q.z - p.z) * (c.z - q.z)) / (pl * cl);
      const score = align + 0.5 * (tips[k] / tips[i]);
      if (score > bestScore) {
        bestScore = score;
        main[i] = k;
      }
    }
  }

  // Tangents along main paths.
  const tx = new Float64Array(n);
  const ty = new Float64Array(n);
  const tz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = nodes[i].parent >= 0 ? nodes[nodes[i].parent] : nodes[i];
    const b = main[i] >= 0 ? nodes[main[i]] : nodes[i];
    const la = dist(a, nodes[i]) || 1;
    const lb = dist(b, nodes[i]) || 1;
    // Weight by inverse length so a short neighbour is not dragged off by a long one.
    let dx = (nodes[i].x - a.x) / la + (b.x - nodes[i].x) / lb;
    let dy = (nodes[i].y - a.y) / la + (b.y - nodes[i].y) / lb;
    let dz = (nodes[i].z - a.z) / la + (b.z - nodes[i].z) / lb;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    tx[i] = dx;
    ty[i] = dy;
    tz[i] = dz;
  }

  const X: number[] = [];
  const Y: number[] = [];
  const Z: number[] = [];
  const P: number[] = [];
  const R: number[] = [];
  const S: number[] = [];
  const K: number[] = [];
  const paths: number[] = [];
  const siteNode = new Int32Array(o.sites).fill(-1);
  const fine = new Int32Array(n).fill(-1);

  const calibre = (i: number): number => {
    const r = o.tipRadius * dpow(tips[i], o.power) * (1 + 0.3 * (1 - dexp(-reach[i] / 70)));
    return r > o.maxRadius ? o.maxRadius : r;
  };

  const push = (x: number, y: number, z: number, parent: number, r: number, kind: number): number => {
    const id = X.length;
    X.push(x);
    Y.push(y);
    Z.push(z);
    P.push(parent);
    R.push(r);
    K.push(kind);
    if (parent < 0) S.push(0);
    else {
      const dx = x - X[parent];
      const dy = y - Y[parent];
      const dz = z - Z[parent];
      S.push(S[parent] + Math.sqrt(dx * dx + dy * dy + dz * dz));
    }
    return id;
  };

  const root = nodes[0];
  fine[0] = push(root.x, root.y, root.z, -1, calibre(0), root.kind);
  paths.push(-1, 0, 1);

  const stack: number[] = [];
  for (let k = kids[0].length - 1; k >= 0; k--) stack.push(kids[0][k]);

  while (stack.length > 0) {
    // Follow one path from a branch point to its tip.
    let i = stack.pop() as number;
    const startParent = nodes[i].parent;
    const attach = fine[startParent];
    const first = X.length;
    let isMain = main[startParent] === i;
    let prev = attach;
    let rStart = R[attach];
    while (i >= 0) {
      const p = nodes[nodes[i].parent];
      const c = nodes[i];
      const pi = nodes[i].parent;
      const L = dist(p, c);
      const m = Math.max(2, Math.ceil(L / o.step));
      const ux = (c.x - p.x) / (L || 1);
      const uy = (c.y - p.y) / (L || 1);
      const uz = (c.z - p.z) / (L || 1);
      const w = isMain ? 1 : o.sweep;
      let sx = ux + (tx[pi] - ux) * w;
      let sy = uy + (ty[pi] - uy) * w;
      let sz = uz + (tz[pi] - uz) * w;
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const h = L * 0.85;
      sx *= h / sl;
      sy *= h / sl;
      sz *= h / sl;
      const ex = tx[i] * h;
      const ey = ty[i] * h;
      const ez = tz[i] * h;

      const modes = Math.min(7, Math.max(1, Math.floor(L / 11)));
      const amp = Math.sqrt(2 * L * o.wander) / PI;
      const ax: number[] = [];
      const ay: number[] = [];
      const az: number[] = [];
      for (let k = 1; k <= modes; k++) {
        ax.push((amp * rng.normal()) / k);
        ay.push((amp * rng.normal()) / k);
        az.push((amp * rng.normal()) / k);
      }

      const rEnd = calibre(i);
      for (let s = 1; s <= m; s++) {
        const t = s / m;
        const t2 = t * t;
        const t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;
        let x = h00 * p.x + h10 * sx + h01 * c.x + h11 * ex;
        let y = h00 * p.y + h10 * sy + h01 * c.y + h11 * ey;
        let z = h00 * p.z + h10 * sz + h01 * c.z + h11 * ez;
        if (s < m) {
          // Zero displacement and zero slope at both ends keeps joints smooth.
          const e = 4 * t * (1 - t);
          const win = e * (2 - e);
          for (let k = 0; k < modes; k++) {
            const q = win * dsin(PI * (k + 1) * t);
            x += ax[k] * q;
            y += ay[k] * q;
            z += az[k] * q;
          }
        }
        if (s < m) {
          const out = o.avoid?.(x, y, z);
          if (out) {
            x = out.x;
            y = out.y;
            z = out.z;
          }
          if (o.self && S[prev] > o.self.r * 1.6) {
            const dx = x - o.self.x;
            const dy = y - o.self.y;
            const dz = z - o.self.z;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d < o.self.r && d > 0) {
              const f = o.self.r / d;
              x = o.self.x + dx * f;
              y = o.self.y + dy * f;
              z = o.self.z + dz * f;
            }
          }
        }
        // Blend out of the parent's calibre quickly, then taper toward the far end.
        const along = L * t;
        const flare = dexp(-along / (1.6 * rStart + 0.5));
        const r = rEnd + (rStart - rEnd) * (isMain ? 1 - t : 0.45 * flare);
        prev = push(x, y, z, prev, r, c.kind);
      }
      fine[i] = prev;
      if (c.site >= 0) siteNode[c.site] = prev;
      for (const k of kids[i]) if (k !== main[i]) stack.push(k);
      rStart = R[prev];
      isMain = true;
      i = main[i];
    }
    // Round off the tip.
    const last = X.length - 1;
    R[last] *= 0.55;
    if (last - 1 > first) R[last - 1] *= 0.85;
    paths.push(attach, first, X.length - first);
  }

  relax(X, Y, Z, P, R, S, siteNode, o);
  roughen(R, P, S, rng, o);

  let length = 0;
  for (let i = 1; i < X.length; i++) length += S[i] - S[P[i]];

  return {
    n: X.length,
    x: Float64Array.from(X),
    y: Float64Array.from(Y),
    z: Float64Array.from(Z),
    parent: Int32Array.from(P),
    radius: Float64Array.from(R),
    path: Float64Array.from(S),
    kind: Uint8Array.from(K),
    paths: Int32Array.from(paths),
    siteNode,
    length,
    tips: tips[0],
  };
}

const RELAX_PASSES = 20;

/**
 * Relax the fitted curves so that branches bend like living neurites, not
 * wire. Each node moves toward the average of its neighbours, which rounds off
 * corners and opens T-junctions into Y-shaped forks. Synapses, tips and the
 * exits from the soma stay where they are, and path lengths are measured again
 * afterwards because conduction delays depend on them.
 */
function relax(X: number[], Y: number[], Z: number[], P: number[], R: number[], S: number[], siteNode: Int32Array, o: RefineOptions): void {
  const n = X.length;
  const fixed = new Uint8Array(n).fill(1);
  for (let i = 1; i < n; i++) fixed[P[i]] = 0; // everything that has a child may move
  fixed[0] = 1;
  const collar = o.self ? o.self.r * 1.2 : 9;
  for (let i = 1; i < n; i++) if (S[i] < collar) fixed[i] = 1;
  for (const s of siteNode) if (s >= 0) fixed[s] = 1;

  const weight = new Float64Array(n);
  for (let i = 1; i < n; i++) weight[P[i]] += R[i] * R[i];
  const cx = new Float64Array(n);
  const cy = new Float64Array(n);
  const cz = new Float64Array(n);
  for (let pass = 0; pass < RELAX_PASSES; pass++) {
    cx.fill(0);
    cy.fill(0);
    cz.fill(0);
    for (let i = 1; i < n; i++) {
      const p = P[i];
      const w = (R[i] * R[i]) / weight[p]; // thick daughters steer the fork
      cx[p] += X[i] * w;
      cy[p] += Y[i] * w;
      cz[p] += Z[i] * w;
    }
    for (let i = n - 1; i > 0; i--) {
      if (fixed[i]) continue;
      const p = P[i];
      let x = X[i] * 0.5 + (X[p] + cx[i]) * 0.25;
      let y = Y[i] * 0.5 + (Y[p] + cy[i]) * 0.25;
      let z = Z[i] * 0.5 + (Z[p] + cz[i]) * 0.25;
      const out = o.avoid?.(x, y, z);
      if (out) {
        x = out.x;
        y = out.y;
        z = out.z;
      }
      X[i] = x;
      Y[i] = y;
      Z[i] = z;
    }
  }
  for (let i = 1; i < n; i++) {
    const p = P[i];
    const dx = X[i] - X[p];
    const dy = Y[i] - Y[p];
    const dz = Z[i] - Z[p];
    S[i] = S[p] + Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
}

/** Give calibre the irregularity of real branches: slow variation plus beads. */
function roughen(R: number[], P: number[], S: number[], rng: Rng, o: RefineOptions): void {
  const e = new Float64Array(R.length);
  for (let i = 1; i < R.length; i++) {
    e[i] = 0.62 * e[P[i]] + 0.78 * rng.normal();
    const u = e[i] > 2 ? 2 : e[i] < -2 ? -2 : e[i];
    R[i] *= 1 + o.rough * u;
    if (S[i] > 34 && rng.next() < o.beads) R[i] *= rng.range(1.4, 1.85);
  }
}

/** Uniform direction within a polar band about +y (cosines given). */
export function direction(rng: Rng, cosMin: number, cosMax: number): Vec3 {
  const c = rng.range(cosMin, cosMax);
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  const phi = rng.next() * TAU;
  return { x: s * dcos(phi), y: c, z: s * dsin(phi) };
}
