import { SLICE } from '../sim/cells.ts';
import type { Tree } from '../sim/circuit/tree.ts';

/** Intersect the centreline with a closed z interval, even if both endpoints
 * lie outside. Return the two parameters in the original direction. */
export function clipDepth(z0: number, z1: number, lo: number, hi: number): [number, number] | null {
  if (Math.max(z0, z1) < lo || Math.min(z0, z1) > hi) return null;
  if (z0 === z1) return [0, 1];
  const a = (lo - z0) / (z1 - z0);
  const b = (hi - z0) / (z1 - z0);
  return [Math.max(0, Math.min(a, b)), Math.min(1, Math.max(a, b))];
}

/** SVG coordinates are micrometres, origin at the upper left of the tissue. */
export function sectionPath(t: Tree, lo: number, hi: number) {
  const parts = [];
  for (let i = 1; i < t.n; i++) {
    const p = t.parent[i];
    const span = clipDepth(t.z[p], t.z[i], lo, hi);
    if (!span || span[0] === span[1]) continue;
    const point = (u: number) => {
      const x = t.x[p] + u * (t.x[i] - t.x[p]) + SLICE.width / 2;
      const y = -t.y[p] - u * (t.y[i] - t.y[p]);
      return x.toFixed(2) + ' ' + y.toFixed(2);
    };
    parts.push('M' + point(span[0]) + 'L' + point(span[1]));
  }
  return parts.join('');
}
