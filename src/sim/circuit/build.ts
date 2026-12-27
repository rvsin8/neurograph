import {
  CONDUCTION_VELOCITY,
  DYNAMICS,
  POPULATIONS,
  RULES,
  SLICE,
  SYNAPTIC_LATENCY,
  type Domain,
  type Dynamics,
  type Morphology,
  type Rule,
} from '../cells.ts';
import { dexp } from '../detmath.ts';
import { Rng } from '../rng.ts';
import { growDendrites, SOMA_RADIUS } from './dendrites.ts';
import { buildSomaField, surfacePoint, type SomaField } from './soma.ts';
import {
  direction,
  dist,
  extend,
  growSpanningTree,
  node,
  refineTree,
  SWC,
  type Carrier,
  type GrowNode,
  type Tree,
  type Vec3,
} from './tree.ts';

/** Integration step shared by the whole model, ms. Delays are stored in steps. */
export const DT = 0.1;

/** Bouton radius, micrometres. Drawn about twice life size. */
export const BOUTON_RADIUS = 1.5;

export interface Cell {
  id: number;
  /** Stable label such as "L5E-07" */
  label: string;
  pop: number;
  sign: 1 | -1;
  dynamics: Dynamics;
  morphology: Morphology;
  soma: Vec3;
  radius: number;
  dendrites: Tree;
  axon: Tree;
  field: SomaField;
}

export interface Connection {
  pre: number;
  post: number;
  rule: string;
  /** First synapse index and number of contacts */
  first: number;
  count: number;
}

export interface Synapses {
  count: number;
  pre: Uint16Array;
  post: Uint16Array;
  /** Conductance per contact, nS */
  g: Float64Array;
  sign: Int8Array;
  /** Bouton centre */
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** Axonal path length from the soma, micrometres */
  path: Float64Array;
  /** Total delay in integration steps */
  delay: Uint16Array;
  connection: Int32Array;
}

export interface NeuronTable {
  C: Float64Array;
  k: Float64Array;
  vr: Float64Array;
  vt: Float64Array;
  vpeak: Float64Array;
  a: Float64Array;
  b: Float64Array;
  c: Float64Array;
  d: Float64Array;
  dyn: Uint8Array;
}

export const DYN_CODE: Record<Dynamics, number> = { RS: 0, IB: 1, LTS: 2, FS: 3 };

export interface Circuit {
  seed: number;
  cells: Cell[];
  synapses: Synapses;
  connections: Connection[];
  /** Synapses grouped by presynaptic cell: indices outStart[i] .. outStart[i + 1] */
  outStart: Int32Array;
  /** Connection indices arriving at / leaving each cell */
  incoming: number[][];
  outgoing: number[][];
  neurons: NeuronTable;
  maxDelay: number;
  popStart: Int32Array;
}

interface Seat extends Vec3 {
  pre: number;
  post: number;
  connection: number;
  g: number;
}

function place(rng: Rng): { pop: number; soma: Vec3 }[] {
  // Large cells first: they set the composition, small ones fill in.
  const order = [5, 0, 3, 6, 7, 1, 2, 4];
  const placed: { pop: number; soma: Vec3 }[] = [];
  const hx = SLICE.width / 2 - 24;
  const hz = SLICE.thickness / 2 - 22;
  for (const pop of order) {
    const p = POPULATIONS[pop];
    for (let i = 0; i < p.count; i++) {
      let best: Vec3 | null = null;
      let bestScore = -Infinity;
      for (let c = 0; c < 40; c++) {
        const cand = { x: rng.range(-hx, hx), y: -rng.range(p.depth[0], p.depth[1]), z: rng.range(-hz, hz) };
        let near = 1e9;
        let like = 1e9;
        for (const q of placed) {
          const d = dist(cand, q.soma);
          if (d < near) near = d;
          if (q.pop === pop) {
            // Same-type cells are spread mostly along the slice.
            const dx = cand.x - q.soma.x;
            const dz = (cand.z - q.soma.z) * 0.55;
            const l = Math.sqrt(dx * dx + dz * dz);
            if (l < like) like = l;
          }
        }
        const score = Math.min(like, 260) + (near < 44 ? (near - 44) * 12 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      placed.push({ pop, soma: best as Vec3 });
    }
  }
  // Number cells population by population, left to right, so the raster reads spatially.
  placed.sort((a, b) => a.pop - b.pop || a.soma.x - b.soma.x);
  return placed;
}

/** Straight-ish axon trunks. Collaterals grow off these toward their synapses. */
function axonSeed(type: Morphology, soma: Vec3, r: number, rng: Rng): GrowNode[] {
  const nodes: GrowNode[] = [node(soma, -1, SWC.soma, 1, 0)];
  const run = (dir: 1 | -1, start: Vec3, endY: number, drift: number): void => {
    let at = extend(nodes, 0, start, SWC.axon, 1);
    const L = Math.abs(endY - start.y);
    const steps = Math.max(2, Math.round(L / 30));
    const dx = rng.normal() * drift;
    const dz = rng.normal() * drift * 0.6;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      at = extend(
        nodes,
        at,
        {
          x: start.x + dx * t * t + rng.normal() * 3,
          y: start.y + dir * L * t,
          z: start.z + dz * t * t + rng.normal() * 3,
        },
        SWC.axon,
        2,
      );
    }
  };
  const below = { x: soma.x + rng.normal() * 1.5, y: soma.y - r * 1.02, z: soma.z + rng.normal() * 1.5 };
  const above = { x: soma.x + r * 0.55, y: soma.y + r * 0.95, z: soma.z + rng.normal() * 1.5 };
  if (type === 'pyramid-tufted') run(-1, below, -SLICE.depth - rng.range(20, 70), 22);
  else if (type === 'pyramid-small') run(-1, below, -rng.range(700, 850), 30);
  else if (type === 'stellate') run(-1, below, soma.y - rng.range(70, 120), 16);
  else if (type === 'martinotti') run(1, above, -rng.range(46, 92), 26);
  else {
    const d = direction(rng, -0.6, 0.95);
    const s = extend(nodes, 0, { x: soma.x + d.x * r, y: soma.y + d.y * r, z: soma.z + d.z * r }, SWC.axon, 1);
    extend(nodes, s, { x: soma.x + d.x * (r + 22), y: soma.y + d.y * (r + 22), z: soma.z + d.z * (r + 22) }, SWC.axon, 3);
  }
  return nodes;
}

function inDomain(t: Tree, i: number, domain: Domain, cell: { soma: Vec3 }): boolean {
  if (t.path[i] < 24) return false;
  switch (domain) {
    case 'dendrite':
      return true;
    case 'basal':
      return t.kind[i] === SWC.basal || (t.kind[i] === SWC.apical && t.path[i] < 190);
    case 'apical':
      return t.kind[i] === SWC.apical && t.path[i] < 330;
    case 'tuft':
      return t.kind[i] === SWC.apical ? t.y[i] > -250 && t.y[i] - cell.soma.y > 50 : false;
    case 'soma':
      return t.path[i] < 46;
  }
}

export function buildCircuit(seed: number): Circuit {
  const layout = place(new Rng(seed, 1));
  const n = layout.length;
  const somata = layout.map((l) => ({ ...l.soma, r: SOMA_RADIUS[POPULATIONS[l.pop].morphology] }));

  // Neurites bend around cell bodies instead of passing through them.
  const avoid = (self: number) => (x: number, y: number, z: number): Vec3 | null => {
    for (let j = 0; j < n; j++) {
      if (j === self) continue;
      const s = somata[j];
      const dy = y - s.y;
      if (dy > 24 || dy < -24) continue;
      const dx = x - s.x;
      const dz = z - s.z;
      const R = s.r + 1.6;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= R * R || d2 === 0) continue;
      const f = R / Math.sqrt(d2);
      return { x: s.x + dx * f, y: s.y + dy * f, z: s.z + dz * f };
    }
    return null;
  };

  const counters = new Int32Array(POPULATIONS.length);
  const partial = layout.map((l, id) => {
    const p = POPULATIONS[l.pop];
    counters[l.pop]++;
    const rng = new Rng(seed, 1000 + id);
    const dendrites = growDendrites(p.morphology, l.soma, rng, avoid(id));
    const radius = SOMA_RADIUS[p.morphology];
    return {
      id,
      label: `${p.key}-${String(counters[l.pop]).padStart(2, '0')}`,
      pop: l.pop,
      sign: p.sign,
      dynamics: p.dynamics,
      morphology: p.morphology,
      soma: l.soma,
      radius,
      dendrites,
      body: buildSomaField(p.morphology, l.soma, radius, [dendrites]),
      trunk: axonSeed(p.morphology, l.soma, radius, new Rng(seed, 2000 + id)),
    };
  });

  // ---- Who connects to whom, and where on the target -----------------------
  const wire = new Rng(seed, 3);
  const connections: Connection[] = [];
  const seats: Seat[] = [];
  const taken: Vec3[][] = Array.from({ length: n }, () => []);

  for (let pre = 0; pre < n; pre++) {
    const A = partial[pre];
    for (let post = 0; post < n; post++) {
      // Draw for every pair so one rule's probability never shifts another's outcome.
      const roll = wire.next();
      if (pre === post) continue;
      const B = partial[post];
      const key = `${POPULATIONS[A.pop].key}>${POPULATIONS[B.pop].key}`;
      const rule: Rule | undefined = RULES[key];
      if (!rule) continue;
      const dx = A.soma.x - B.soma.x;
      const dz = A.soma.z - B.soma.z;
      const p = rule.p * dexp(-(dx * dx + dz * dz) / (2 * rule.sigma * rule.sigma));
      if (roll >= p) continue;

      const rng = new Rng(seed, 100000 + pre * 1000 + post);
      const want = rng.int(rule.contacts[0], rule.contacts[1]);
      const c = connections.length;
      const mine: Seat[] = [];
      const t = B.dendrites;
      const pool: number[] = [];
      for (let i = 1; i < t.n; i++) if (inDomain(t, i, rule.domain, B)) pool.push(i);

      const free = (q: Vec3, gap: number): boolean => taken[post].every((o) => dist(o, q) > gap);
      // Contacts favour spots the axon can reach cheaply (Peters' rule).
      const reachCost = (q: Vec3): number => {
        let m = Infinity;
        for (let i = 1; i < A.trunk.length; i++) {
          const d = dist(A.trunk[i], q);
          if (d < m) m = d;
        }
        return m;
      };

      for (let k = 0; k < want; k++) {
        const onSoma = rule.domain === 'soma' && rng.next() < 0.72;
        let best: Vec3 | null = null;
        let bestScore = -Infinity;
        for (let trial = 0; trial < 26; trial++) {
          let q: Vec3;
          if (onSoma) {
            const d = direction(rng, -0.95, 0.72);
            // Skip directions already occupied by a dendrite stem.
            const probe = B.radius * 1.35;
            let blocked = false;
            for (let s = 0; s < B.body.stems.length; s += 8) {
              const ex = B.body.stems[s + 4] - B.soma.x;
              const ey = B.body.stems[s + 5] - B.soma.y;
              const ez = B.body.stems[s + 6] - B.soma.z;
              const el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
              if (el < probe * 2 && (d.x * ex + d.y * ey + d.z * ez) / el > 0.88) blocked = true;
            }
            if (blocked) continue;
            q = surfacePoint(B.body, d, BOUTON_RADIUS * 0.72);
          } else {
            if (pool.length === 0) break;
            const i = pool[Math.floor(rng.next() * pool.length)];
            const par = t.parent[i];
            let ax = t.x[i] - t.x[par];
            let ay = t.y[i] - t.y[par];
            let az = t.z[i] - t.z[par];
            const al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
            ax /= al;
            ay /= al;
            az /= al;
            // Seat the bouton on the side of the dendrite that faces the axon.
            let ox = A.soma.x - t.x[i] + rng.normal() * 40;
            let oy = A.soma.y - t.y[i] + rng.normal() * 40;
            let oz = A.soma.z - t.z[i] + rng.normal() * 40;
            const along = ox * ax + oy * ay + oz * az;
            ox -= along * ax;
            oy -= along * ay;
            oz -= along * az;
            const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
            const lift = (t.radius[i] + BOUTON_RADIUS * 0.8) / ol;
            q = { x: t.x[i] + ox * lift, y: t.y[i] + oy * lift, z: t.z[i] + oz * lift };
          }
          if (!free(q, onSoma ? 4.2 : 7)) continue;
          const score = -reachCost(q) / 62 + rng.next() * 1.6;
          if (score > bestScore) {
            bestScore = score;
            best = q;
          }
        }
        if (!best) continue;
        taken[post].push(best);
        mine.push({ ...best, pre, post, connection: c, g: 0 });
      }
      if (mine.length === 0) continue;
      const jitter = dexp(rng.normal() * 0.22 - 0.0242);
      for (const s of mine) s.g = (rule.g * jitter) / mine.length;
      connections.push({ pre, post, rule: key, first: -1, count: mine.length });
      seats.push(...mine);
    }
  }

  // ---- Grow each axon out to its synapses ----------------------------------
  const S = seats.length;
  const syn: Synapses = {
    count: S,
    pre: new Uint16Array(S),
    post: new Uint16Array(S),
    g: new Float64Array(S),
    sign: new Int8Array(S),
    x: new Float32Array(S),
    y: new Float32Array(S),
    z: new Float32Array(S),
    path: new Float64Array(S),
    delay: new Uint16Array(S),
    connection: new Int32Array(S),
  };
  const outStart = new Int32Array(n + 1);
  const cells: Cell[] = [];
  let maxDelay = 1;

  let at = 0;
  for (let id = 0; id < n; id++) {
    outStart[id] = at;
    const A = partial[id];
    const mine: Seat[] = [];
    while (at + mine.length < S && seats[at + mine.length].pre === id) mine.push(seats[at + mine.length]);
    const carriers: Carrier[] = mine.map((s, i) => ({ x: s.x, y: s.y, z: s.z, kind: SWC.axon, site: i }));
    const nodes = A.trunk;
    growSpanningTree(nodes, carriers, A.sign > 0 ? 0.32 : 0.26);
    const axon = refineTree(nodes, new Rng(seed, 4000 + id), {
      step: 6.5,
      tipRadius: 0.32,
      power: 0.2,
      maxRadius: 0.68,
      wander: A.sign > 0 ? 2.6 : 2,
      sweep: 0.3,
      rough: 0.06,
      beads: 0,
      sites: mine.length,
      avoid: avoid(id),
      self: { ...A.soma, r: A.radius + 2 },
    });
    for (let i = 0; i < mine.length; i++) {
      const s = mine[i];
      const k = at + i;
      const c = connections[s.connection];
      if (c.first < 0) c.first = k;
      syn.pre[k] = s.pre;
      syn.post[k] = s.post;
      syn.g[k] = s.g;
      syn.sign[k] = A.sign;
      syn.x[k] = s.x;
      syn.y[k] = s.y;
      syn.z[k] = s.z;
      syn.path[k] = axon.path[axon.siteNode[i]];
      const d = Math.max(1, Math.round((syn.path[k] / CONDUCTION_VELOCITY + SYNAPTIC_LATENCY) / DT));
      syn.delay[k] = d;
      if (d > maxDelay) maxDelay = d;
      syn.connection[k] = s.connection;
    }
    at += mine.length;
    cells.push({
      id,
      label: A.label,
      pop: A.pop,
      sign: A.sign,
      dynamics: A.dynamics,
      morphology: A.morphology,
      soma: A.soma,
      radius: A.radius,
      dendrites: A.dendrites,
      axon,
      field: buildSomaField(A.morphology, A.soma, A.radius, [A.dendrites, axon]),
    });
  }
  outStart[n] = at;

  const incoming: number[][] = Array.from({ length: n }, () => []);
  const outgoing: number[][] = Array.from({ length: n }, () => []);
  connections.forEach((c, i) => {
    outgoing[c.pre].push(i);
    incoming[c.post].push(i);
  });

  const popStart = new Int32Array(POPULATIONS.length + 1);
  for (let p = 0; p < POPULATIONS.length; p++) popStart[p + 1] = popStart[p] + POPULATIONS[p].count;

  return { seed, cells, synapses: syn, connections, outStart, incoming, outgoing, neurons: neuronTable(seed, cells), maxDelay, popStart };
}

/** Published parameters with small cell-to-cell variation, so no two cells are identical. */
function neuronTable(seed: number, cells: Cell[]): NeuronTable {
  const n = cells.length;
  const f = (): Float64Array => new Float64Array(n);
  const t: NeuronTable = { C: f(), k: f(), vr: f(), vt: f(), vpeak: f(), a: f(), b: f(), c: f(), d: f(), dyn: new Uint8Array(n) };
  for (let i = 0; i < n; i++) {
    const p = DYNAMICS[cells[i].dynamics];
    const rng = new Rng(seed, 5000 + i);
    const vary = (sd: number): number => {
      const z = rng.normal();
      return 1 + sd * (z > 2.5 ? 2.5 : z < -2.5 ? -2.5 : z);
    };
    t.C[i] = p.C * vary(0.05);
    t.k[i] = p.k;
    t.vr[i] = p.vr;
    t.vt[i] = p.vt + (vary(1) - 1) * 0.9;
    t.vpeak[i] = p.vpeak;
    t.a[i] = p.a * vary(0.05);
    t.b[i] = p.b;
    t.c[i] = p.c;
    t.d[i] = p.d * vary(0.06);
    t.dyn[i] = DYN_CODE[cells[i].dynamics];
  }
  return t;
}

