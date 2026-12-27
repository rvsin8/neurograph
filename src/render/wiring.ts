import type { BufferGeometry } from 'three';
import type { Circuit } from '../sim/circuit/build.ts';
import type { Occlusion } from './geometry/occlusion.ts';
import { roundCorners, TubeBuilder } from './geometry/neurites.ts';
import { tubeGeometry } from './meshes.ts';

/**
 * The axon paths that link one cell to its partners: from every presynaptic
 * soma to the contact on this cell, plus this cell's own axon to each target.
 * Shared stretches are emitted once.
 */
export function wiringGeometry(c: Circuit, cell: number, light: Occlusion, only: number | null): BufferGeometry {
  const b = new TubeBuilder(light);
  const connections = only === null ? [...c.incoming[cell], ...c.outgoing[cell]] : [only];
  const byPre = new Map<number, number[]>();
  for (const id of connections) {
    const k = c.connections[id];
    const list = byPre.get(k.pre) ?? [];
    for (let s = k.first; s < k.first + k.count; s++) list.push(s);
    byPre.set(k.pre, list);
  }
  const px: number[] = [];
  const py: number[] = [];
  const pz: number[] = [];
  const pr: number[] = [];
  const ps: number[] = [];
  for (const [pre, synapses] of byPre) {
    const t = c.cells[pre].axon;
    const done = new Set<number>([0]);
    for (const s of synapses) {
      const chain: number[] = [];
      let i = t.siteNode[s - c.outStart[pre]];
      while (i >= 0 && !done.has(i)) {
        chain.push(i);
        done.add(i);
        i = t.parent[i];
      }
      if (i > 0) chain.push(i);
      px.length = py.length = pz.length = pr.length = ps.length = 0;
      for (let q = chain.length - 1; q >= 0; q--) {
        const m = chain[q];
        if (t.path[m] < c.cells[pre].radius * 0.7) continue;
        px.push(t.x[m]);
        py.push(t.y[m]);
        pz.push(t.z[m]);
        // A little wider than the axon it covers, so the two never flicker.
        pr.push(t.radius[m] * 1.15 + 0.05);
        ps.push(t.path[m]);
      }
      roundCorners(px, py, pz, pr, ps);
      b.sweep(pre, px, py, pz, pr, ps, 1);
    }
  }
  return tubeGeometry(b.finish());
}
