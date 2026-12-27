import { describe, expect, it } from 'vitest';
import { buildGeometry, DETAIL, STAGES, transferables, type SceneGeometry } from '../../src/render/geometry/assets.ts';
import { buildAxons, roundCorners, type TubeMesh } from '../../src/render/geometry/neurites.ts';
import { Occlusion } from '../../src/render/geometry/occlusion.ts';
import type { SomaMesh } from '../../src/render/geometry/somata.ts';
import { circuit } from './fixture.ts';

const c = circuit();
const stages: number[] = [];
const g: SceneGeometry = buildGeometry(c, DETAIL.medium, (s) => stages.push(s));
const light = new Occlusion(c);
const axons = Object.entries(DETAIL).map(([tier, detail]) => ({ tier, mesh: buildAxons(c, light, detail) }));

/** Share of sampled triangles whose front face points the way their normals do. */
function outward(m: TubeMesh | SomaMesh): number {
  const base = 'center' in m ? m.center : m.position;
  const at = (i: number): number[] => {
    const r = 'shape' in m ? m.shape[i * 2] : 0;
    return [0, 1, 2].map((a) => base[i * 3 + a] + (r * m.normal[i * 4 + a]) / 127);
  };
  let good = 0;
  let all = 0;
  for (let t = 0; t + 2 < m.index.length; t += 3 * 41) {
    const [p, q, r] = [at(m.index[t]), at(m.index[t + 1]), at(m.index[t + 2])];
    const u = q.map((v, i) => v - p[i]);
    const w = r.map((v, i) => v - p[i]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const n = [0, 1, 2].map((a) => m.normal[m.index[t] * 4 + a]);
    all++;
    if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] > 0) good++;
  }
  return good / all;
}

describe('scene geometry', () => {
  it('reports each stage of the build in order', () => {
    expect(stages).toEqual(STAGES.map((_, i) => i).slice(1));
  });

  it.each(['dendrites', 'axons', 'somata'] as const)('%s form valid, outward-facing surfaces', (part) => {
    const m = g[part];
    expect(m.index.length).toBe(m.triangles * 3);
    let top = 0;
    for (const i of m.index) if (i > top) top = i;
    expect(top).toBeLessThan(m.vertices);
    expect(outward(m)).toBeGreaterThan(0.96);
    const owners = new Set(m.cell);
    expect(owners.size).toBe(c.cells.length);
  });

  it.each(axons)('draws every axon as long as the model says it is, in $tier detail', ({ mesh }) => {
    // The path length stored at each vertex times the travelling light. Taken
    // along the line that is drawn, it must be the length behind the delays.
    const { center, shape, cell, vertices } = mesh;
    const drawn = new Float64Array(c.cells.length);
    const modelled = new Float64Array(c.cells.length);
    for (let i = 1; i < vertices; i++) {
      // A radius of zero closes a tube; the next vertex starts another one.
      if (shape[i * 2] === 0 || shape[i * 2 - 2] === 0) continue;
      const d = Math.hypot(...[0, 1, 2].map((a) => center[i * 3 + a] - center[i * 3 - 3 + a]));
      if (d === 0) continue;
      drawn[cell[i]] += d;
      modelled[cell[i]] += shape[i * 2 + 1] - shape[i * 2 - 1];
    }
    expect(modelled.reduce((s, l) => s + l, 0)).toBeGreaterThan(100_000);
    for (const [i, l] of drawn.entries()) expect(Math.abs(l / modelled[i] - 1), c.cells[i].label).toBeLessThan(0.01);
  });

  it.each(axons)('runs every axon through its contacts, at the path length that sets their delay, in $tier detail', ({ mesh }) => {
    const { synapses: s } = c;
    const { center, shape, cell, vertices } = mesh;
    const own: number[][] = c.cells.map(() => []);
    for (let i = 0; i < vertices; i++) own[cell[i]].push(i);
    for (let k = 0; k < s.count; k += 7) {
      const here = own[s.pre[k]].filter((i) => Math.hypot(center[i * 3] - s.x[k], center[i * 3 + 1] - s.y[k], center[i * 3 + 2] - s.z[k]) < 0.01);
      expect(here.length).toBeGreaterThan(0);
      expect(Math.min(...here.map((i) => Math.abs(shape[i * 2 + 1] - s.path[k])))).toBeLessThan(0.01);
    }
  });

  it('rounds sharp bends without moving a contact or its path length', () => {
    const corner = { x: [0, 6, 12, 12, 12], y: [0, 0, 0, 6, 9], z: [0, 0, 0, 0, 0], r: [1, 1, 1, 0.5, 0.5], path: [0, 6, 12, 18, 21] };
    const b = structuredClone(corner);
    roundCorners(b.x, b.y, b.z, b.r, b.path);
    const n = b.x.length;
    // Every node is still there, with the path length it had.
    corner.path.forEach((s, i) => {
      const k = b.path.indexOf(s);
      expect([b.x[k], b.y[k], b.z[k], b.r[k]]).toEqual([corner.x[i], corner.y[i], corner.z[i], corner.r[i]]);
    });
    // No turn is left that reads as a corner, and the detour is small.
    let longest = 0;
    let length = 0;
    for (let i = 1; i < n; i++) length += Math.hypot(b.x[i] - b.x[i - 1], b.y[i] - b.y[i - 1]);
    for (let i = 1; i + 1 < n; i++) {
      const a = Math.atan2(b.y[i] - b.y[i - 1], b.x[i] - b.x[i - 1]);
      const c = Math.atan2(b.y[i + 1] - b.y[i], b.x[i + 1] - b.x[i]);
      longest = Math.max(longest, Math.abs(c - a));
    }
    expect((longest * 180) / Math.PI).toBeLessThan(30);
    expect(length).toBeLessThan(21 * 1.05);
    // A straight run is left alone.
    const straight = { x: [0, 5, 10], y: [0, 0, 0], z: [0, 0, 0], r: [1, 1, 1], path: [0, 5, 10] };
    const s = structuredClone(straight);
    roundCorners(s.x, s.y, s.z, s.r, s.path);
    expect(s).toEqual(straight);
  });

  it('fits a sensible memory budget', () => {
    const bytes = transferables(g).reduce((s, b) => s + b.byteLength, 0);
    expect(bytes).toBeLessThan(20e6);
  });
});
