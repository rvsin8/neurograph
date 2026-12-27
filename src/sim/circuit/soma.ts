import type { Morphology } from '../cells.ts';
import type { Tree, Vec3 } from './tree.ts';

/**
 * Soma shape as a signed distance field: a body plus the first stretch of
 * every neurite, blended smoothly. The circuit builder uses it to seat boutons
 * on the membrane; the renderer meshes the same field, so the two agree.
 */
export interface SomaField {
  center: Vec3;
  radius: number;
  pyramid: boolean;
  /** Capsules: ax ay az ra bx by bz rb */
  stems: Float64Array;
  /** Neurite each capsule belongs to. Those of one neurite follow each other. */
  neurite: Uint8Array;
}

/** Widest blend between two surfaces, as a share of the soma radius */
const BLEND = 0.42;

/**
 * Blend width at a given distance from the body. Generous where neurites leave
 * it, slight farther out, where it would only thicken and web them.
 */
function blendAt(f: SomaField, body: number): number {
  const t = body < 1 ? 0 : body > 11 ? 1 : (body - 1) / 10;
  return f.radius * BLEND * (1 - 0.85 * t * t * (3 - 2 * t));
}

/** Smooth minimum (quadratic, Quilez). */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Capsule whose radius varies linearly along its length. */
function taperedCapsule(px: number, py: number, pz: number, s: Float64Array, o: number): number {
  const bax = s[o + 4] - s[o];
  const bay = s[o + 5] - s[o + 1];
  const baz = s[o + 6] - s[o + 2];
  const pax = px - s[o];
  const pay = py - s[o + 1];
  const paz = pz - s[o + 2];
  const l2 = bax * bax + bay * bay + baz * baz || 1;
  let t = (pax * bax + pay * bay + paz * baz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  const dz = paz - baz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (s[o + 3] + (s[o + 7] - s[o + 3]) * t);
}

export function bodyDistance(f: SomaField, x: number, y: number, z: number): number {
  const dx = x - f.center.x;
  const dy = y - f.center.y;
  const dz = z - f.center.z;
  const r = f.radius;
  if (f.pyramid) {
    // Rounded cone: broad base, narrowing into the apical trunk.
    const lo = -0.18 * r;
    const hi = 1.5 * r;
    let t = (dy - lo) / (hi - lo);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cy = lo + (hi - lo) * t;
    const rr = r * (0.94 - 0.6 * t);
    return Math.sqrt(dx * dx + (dy - cy) * (dy - cy) + dz * dz) - rr;
  }
  const ey = dy / 1.14;
  return Math.sqrt(dx * dx + ey * ey + dz * dz) - r * 0.95;
}

export function somaDistance(f: SomaField, x: number, y: number, z: number): number {
  return somaDistanceNear(f, Array.from(f.neurite, (_, i) => i * 8), x, y, z);
}

/**
 * Stems that can influence the field anywhere within `reach` of a point.
 *
 * The smooth minimum has compact support, so a stem whose distance exceeds the
 * nearest primitive by more than the blend width contributes exactly nothing.
 */
export function nearbyStems(f: SomaField, x: number, y: number, z: number, reach: number, scratch: Float64Array): number[] {
  const m = f.stems.length / 8;
  let nearest = bodyDistance(f, x, y, z);
  for (let i = 0; i < m; i++) {
    const d = taperedCapsule(x, y, z, f.stems, i * 8);
    scratch[i] = d;
    if (d < nearest) nearest = d;
  }
  const limit = nearest + 2 * reach + f.radius * BLEND;
  const out: number[] = [];
  for (let i = 0; i < m; i++) if (scratch[i] < limit) out.push(i * 8);
  return out;
}

/** `somaDistance` restricted to a precomputed set of stems, in ascending order. */
export function somaDistanceNear(f: SomaField, stems: number[], x: number, y: number, z: number): number {
  let d = bodyDistance(f, x, y, z);
  const k = blendAt(f, d);
  for (let i = 0; i < stems.length; ) {
    // Capsules of one neurite meet at equal radii. Blending them with each
    // other would raise a knuckle at every joint.
    const id = f.neurite[stems[i] / 8];
    let own = Infinity;
    for (; i < stems.length && f.neurite[stems[i] / 8] === id; i++) own = Math.min(own, taperedCapsule(x, y, z, f.stems, stems[i]));
    d = smin(d, own, k);
  }
  return d;
}

/** How far past the soma surface the blended stems extend, micrometres. */
export const STEM_REACH = 13;

export function buildSomaField(type: Morphology, center: Vec3, radius: number, trees: Tree[]): SomaField {
  const stems: number[] = [];
  const neurite: number[] = [];
  let id = -1;
  for (const t of trees) {
    for (let p = 0; p < t.paths.length; p += 3) {
      if (t.paths[p] !== 0) continue; // only paths that start at the root
      id++;
      const first = t.paths[p + 1];
      const count = t.paths[p + 2];
      let px = center.x;
      let py = center.y;
      let pz = center.z;
      let pr = Math.min(radius * 0.4, t.radius[first] * 2.6);
      let from = 0;
      for (let i = first; i < first + count; i++) {
        const reach = t.path[i];
        const done = reach > radius + STEM_REACH || i === first + count - 1;
        if (!done && reach - from < 6) continue;
        from = reach;
        // Swells toward the body. About 8 um out it slips inside the tube that
        // is drawn along the branch, so the two surfaces meet without a step,
        // and at 12 um it has no surface left.
        const s = Math.min(STEM_REACH, Math.max(0, reach - radius));
        const r = t.radius[i] * (1.95 - s * (0.05 + 0.009 * s));
        stems.push(px, py, pz, pr, t.x[i], t.y[i], t.z[i], r);
        neurite.push(id);
        px = t.x[i];
        py = t.y[i];
        pz = t.z[i];
        pr = r;
        if (done) break;
      }
    }
  }
  return { center, radius, pyramid: type.startsWith('pyramid'), stems: Float64Array.from(stems), neurite: Uint8Array.from(neurite) };
}

/** Walk outward from the soma centre along a direction until the body surface. */
export function surfacePoint(f: SomaField, d: Vec3, lift: number): Vec3 {
  let t = f.radius * 0.6;
  for (let i = 0; i < 24; i++) {
    const s = bodyDistance(f, f.center.x + d.x * t, f.center.y + d.y * t, f.center.z + d.z * t) - lift;
    t -= s * 0.9;
    if (Math.abs(s) < 1e-3) break;
  }
  return { x: f.center.x + d.x * t, y: f.center.y + d.y * t, z: f.center.z + d.z * t };
}
