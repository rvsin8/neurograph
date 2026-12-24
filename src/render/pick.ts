import { Vector3, type PerspectiveCamera } from 'three';
import type { Circuit } from '../sim/circuit/build.ts';

/**
 * Finds the cell under a pointer.
 *
 * Cell bodies win if the pointer is on them. Otherwise the nearest dendrite
 * within a few pixels is taken, so a cell can be picked by any of its branches.
 */
export class Picker {
  private readonly circuit: Circuit;
  /** Decimated dendrite nodes: x, y, z, cell */
  private readonly nodes: Float32Array;
  private readonly v = new Vector3();

  constructor(circuit: Circuit) {
    this.circuit = circuit;
    const out: number[] = [];
    for (const c of circuit.cells) {
      const t = c.dendrites;
      for (let i = 2; i < t.n; i += 3) out.push(t.x[i], t.y[i], t.z[i], c.id);
    }
    this.nodes = Float32Array.from(out);
  }

  /** Pointer and size in CSS pixels. `visible` filters out hidden cells. */
  at(px: number, py: number, width: number, height: number, camera: PerspectiveCamera, visible: (id: number) => boolean, slop = 6): number | null {
    const { v } = this;
    const m = camera.matrixWorldInverse;
    const p = camera.projectionMatrix;
    const scale = (p.elements[5] * height) / 2;
    let best: number | null = null;
    let bestDepth = Infinity;
    for (const c of this.circuit.cells) {
      if (!visible(c.id)) continue;
      v.set(c.soma.x, c.soma.y, c.soma.z).applyMatrix4(m);
      const depth = -v.z;
      if (depth <= 1) continue;
      v.applyMatrix4(p);
      const d = Math.hypot((v.x * 0.5 + 0.5) * width - px, (0.5 - v.y * 0.5) * height - py);
      if (d < Math.max(c.radius * 1.05 * (scale / depth), slop + 2) && depth < bestDepth) {
        best = c.id;
        bestDepth = depth;
      }
    }
    if (best !== null) return best;

    const e = m.elements;
    const q = p.elements;
    let bestScore = slop;
    const { nodes } = this;
    for (let o = 0; o < nodes.length; o += 4) {
      const x = nodes[o];
      const y = nodes[o + 1];
      const z = nodes[o + 2];
      const w = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
      if (w <= 1) continue;
      const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const sx = ((q[0] * vx - q[8] * w) / w) * 0.5 + 0.5;
      const sy = 0.5 - ((q[5] * vy - q[9] * w) / w) * 0.5;
      const dx = sx * width - px;
      const dy = sy * height - py;
      if (dx > bestScore || dx < -bestScore || dy > bestScore || dy < -bestScore) continue;
      // Prefer nearer branches when several are equally close on screen.
      const score = Math.hypot(dx, dy) + w * 0.0012;
      if (score < bestScore && visible(nodes[o + 3])) {
        bestScore = score;
        best = nodes[o + 3];
      }
    }
    return best;
  }
}
