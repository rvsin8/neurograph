import { dcos, dsin, TAU } from '../detmath.ts';
import type { Morphology } from '../cells.ts';
import type { Rng } from '../rng.ts';
import {
  direction,
  extend,
  growSpanningTree,
  node,
  pruneStubs,
  refineTree,
  SWC,
  type Carrier,
  type GrowNode,
  type RefineOptions,
  type Tree,
  type Vec3,
} from './tree.ts';

/**
 * Balance factors fitted by Cuntz et al. (2010) for cortical pyramidal and
 * stellate cells: 0.7 in layer 2/3, 0.6 in layer 4, 0.5 in layer 5.
 * Interneuron values are chosen by eye.
 */
const BALANCE: Record<Morphology, number> = {
  'pyramid-small': 0.7,
  stellate: 0.6,
  'pyramid-tufted': 0.5,
  basket: 0.8,
  martinotti: 0.75,
};

/** Soma radius, micrometres. */
export const SOMA_RADIUS: Record<Morphology, number> = {
  'pyramid-tufted': 10.5,
  'pyramid-small': 8,
  stellate: 7,
  basket: 8,
  martinotti: 7.2,
};

const REFINE: Record<Morphology, Omit<RefineOptions, 'sites'>> = {
  'pyramid-tufted': { step: 5, tipRadius: 0.5, power: 0.56, maxRadius: 3.1, wander: 0.55, sweep: 0.4, rough: 0.08, beads: 0 },
  'pyramid-small': { step: 4.5, tipRadius: 0.46, power: 0.56, maxRadius: 2.3, wander: 0.65, sweep: 0.4, rough: 0.08, beads: 0 },
  stellate: { step: 4.5, tipRadius: 0.44, power: 0.56, maxRadius: 1.8, wander: 0.7, sweep: 0.4, rough: 0.08, beads: 0 },
  basket: { step: 4.5, tipRadius: 0.42, power: 0.6, maxRadius: 1.7, wander: 0.5, sweep: 0.4, rough: 0.07, beads: 0.17 },
  martinotti: { step: 4.5, tipRadius: 0.42, power: 0.6, maxRadius: 1.7, wander: 0.55, sweep: 0.4, rough: 0.07, beads: 0.17 },
};

/** Stems leave the soma in evenly spread directions within a polar band. */
function addStems(nodes: GrowNode[], rng: Rng, soma: Vec3, r: number, count: number, cosMin: number, cosMax: number, kind: number): void {
  const turn = rng.next() * TAU;
  for (let i = 0; i < count; i++) {
    const phi = turn + ((i + rng.range(-0.22, 0.22)) * TAU) / count;
    const c = rng.range(cosMin, cosMax);
    const s = Math.sqrt(1 - c * c);
    const d = { x: s * dcos(phi), y: c, z: s * dsin(phi) };
    const surface = extend(nodes, 0, { x: soma.x + d.x * r, y: soma.y + d.y * r, z: soma.z + d.z * r }, kind, 1);
    const out = r + rng.range(8, 17);
    extend(nodes, surface, { x: soma.x + d.x * out, y: soma.y + d.y * out, z: soma.z + d.z * out }, kind, 2);
  }
}

/** Carrier points in a ball around the soma, limited to a polar band. */
function ball(rng: Rng, soma: Vec3, count: number, rMin: number, rMax: number, cosMin: number, cosMax: number, kind: number, squash = 1): Carrier[] {
  const out: Carrier[] = [];
  for (let i = 0; i < count; i++) {
    const d = direction(rng, cosMin, cosMax);
    // Stratify the radius so every shell is filled.
    const u = (i + rng.next()) / count;
    const r = rMin + (rMax - rMin) * Math.sqrt(u);
    out.push({ x: soma.x + d.x * r, y: soma.y + d.y * r * squash, z: soma.z + d.z * r, kind, site: -1 });
  }
  return out;
}

export function growDendrites(type: Morphology, soma: Vec3, rng: Rng, avoid?: RefineOptions['avoid']): Tree {
  const r = SOMA_RADIUS[type];
  const nodes: GrowNode[] = [node(soma, -1, SWC.soma, 32, 0)];
  const carriers: Carrier[] = [];
  const depth = -soma.y;

  if (type === 'pyramid-tufted' || type === 'pyramid-small') {
    const large = type === 'pyramid-tufted';

    // Apical trunk: a gently leaning path from the soma toward the pia.
    const tuftBase = large ? rng.range(175, 265) : Math.min(depth - 38, Math.max(92, depth * rng.range(0.42, 0.58)));
    const lean = { x: rng.normal() * (large ? 26 : 16), z: rng.normal() * (large ? 18 : 12) };
    let at = extend(nodes, 0, { x: soma.x, y: soma.y + r * 1.25, z: soma.z }, SWC.apical, 1);
    const length = depth - tuftBase - r;
    const steps = Math.max(2, Math.round(length / 34));
    const trunk: number[] = [];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const ease = t * t * (3 - 2 * t);
      at = extend(
        nodes,
        at,
        {
          x: soma.x + lean.x * ease + rng.normal() * 1.3,
          y: soma.y + r + length * t,
          z: soma.z + lean.z * ease + rng.normal() * 1.3,
        },
        SWC.apical,
        2,
      );
      trunk.push(at);
    }

    // Tuft: a cone that opens toward the pia.
    const tip = nodes[at];
    const tuftCount = large ? rng.int(19, 25) : rng.int(11, 15);
    const spread = large ? rng.range(118, 150) : rng.range(74, 104);
    for (let i = 0; i < tuftCount; i++) {
      const u = (i + rng.next()) / tuftCount;
      const y = -tuftBase + (tuftBase - 8) * (0.14 + 0.86 * u);
      const open = spread * (0.24 + 0.76 * u);
      const phi = rng.next() * TAU;
      const rad = open * Math.sqrt(rng.range(0.08, 1));
      carriers.push({ x: tip.x + rad * dcos(phi), y, z: tip.z + rad * dsin(phi) * 0.8, kind: SWC.apical, site: -1 });
    }

    // Obliques leave the lower half of the trunk.
    const obliques = large ? rng.int(13, 18) : rng.int(6, 9);
    for (let i = 0; i < obliques; i++) {
      const t = large ? rng.range(0.06, 0.55) : rng.range(0.1, 0.75);
      const base = nodes[trunk[Math.min(trunk.length - 1, Math.floor(t * trunk.length))]];
      const phi = rng.next() * TAU;
      const rad = (large ? 104 : 72) * Math.sqrt(rng.range(0.1, 1));
      carriers.push({ x: base.x + rad * dcos(phi), y: base.y + rad * rng.range(0.1, 0.62), z: base.z + rad * dsin(phi), kind: SWC.apical, site: -1 });
    }

    // Basal skirt.
    addStems(nodes, rng, soma, r, large ? rng.int(6, 8) : rng.int(5, 6), -0.72, 0.06, SWC.basal);
    carriers.push(...ball(rng, soma, large ? rng.int(46, 56) : rng.int(34, 42), r + 22, large ? 158 : 116, -0.95, 0.2, SWC.basal));
  } else if (type === 'stellate') {
    addStems(nodes, rng, soma, r, rng.int(6, 8), -0.85, 0.85, SWC.basal);
    carriers.push(...ball(rng, soma, rng.int(42, 52), r + 18, 104, -1, 1, SWC.basal));
    // Spiny stellate arbours are lopsided, reaching toward the middle of their barrel.
    const bias = rng.next() * TAU;
    for (const c of carriers) {
      c.x += 20 * dcos(bias);
      c.z += 20 * dsin(bias);
    }
  } else if (type === 'basket') {
    addStems(nodes, rng, soma, r, rng.int(5, 7), -0.92, 0.92, SWC.basal);
    carriers.push(...ball(rng, soma, rng.int(28, 34), r + 26, 118, -1, 1, SWC.basal, 1.22));
  } else {
    // Bitufted: stems at both poles, most of the arbour below.
    addStems(nodes, rng, soma, r, 2, 0.72, 0.96, SWC.basal);
    addStems(nodes, rng, soma, r, 3, -0.96, -0.66, SWC.basal);
    carriers.push(...ball(rng, soma, rng.int(9, 12), r + 26, 104, 0.45, 1, SWC.basal));
    carriers.push(...ball(rng, soma, rng.int(16, 20), r + 26, 142, -1, -0.38, SWC.basal));
  }

  // Keep everything below the pia.
  for (const c of carriers) if (c.y > -6) c.y = -6 - rng.next() * 10;

  growSpanningTree(nodes, carriers, BALANCE[type], 0.9);
  return refineTree(pruneStubs(nodes, 13), rng, { ...REFINE[type], sites: 0, avoid });
}
