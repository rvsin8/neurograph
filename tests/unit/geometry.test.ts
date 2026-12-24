import { describe, expect, it } from 'vitest';
import { buildGeometry, DETAIL, STAGES, transferables, type SceneGeometry } from '../../src/render/geometry/assets.ts';
import type { TubeMesh } from '../../src/render/geometry/neurites.ts';
import type { SomaMesh } from '../../src/render/geometry/somata.ts';
import { circuit } from './fixture.ts';

const c = circuit();
const stages: number[] = [];
const g: SceneGeometry = buildGeometry(c, DETAIL.medium, (s) => stages.push(s));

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

  it('draws axons along the path the model measures', () => {
    const { center, shape, cell, vertices } = g.axons;
    // The path length stored at each vertex drives the travelling light. It
    // must agree with the tree the delays were computed from.
    let checked = 0;
    for (let i = 0; i < vertices; i += 97) {
      const t = c.cells[cell[i]].axon;
      let best = Infinity;
      let path = 0;
      for (let k = 0; k < t.n; k++) {
        const d = Math.hypot(t.x[k] - center[i * 3], t.y[k] - center[i * 3 + 1], t.z[k] - center[i * 3 + 2]);
        if (d < best) {
          best = d;
          path = t.path[k];
        }
      }
      if (best > 6) continue;
      expect(Math.abs(shape[i * 2 + 1] - path)).toBeLessThanOrEqual(best + 0.6);
      checked++;
    }
    expect(checked).toBeGreaterThan(200);
  });

  it('fits a sensible memory budget', () => {
    const bytes = transferables(g).reduce((s, b) => s + b.byteLength, 0);
    expect(bytes).toBeLessThan(20e6);
  });
});
