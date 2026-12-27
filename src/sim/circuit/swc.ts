import type { Cell } from './build.ts';
import { SWC, type Tree } from './tree.ts';

/**
 * Morphology in SWC, the plain-text format read by NEURON, Vaa3D and
 * NeuroMorpho.Org. Units are micrometres. The soma is a single point.
 */
export function toSWC(cell: Cell): string {
  const f = (v: number): string => v.toFixed(3);
  const lines = [
    `# NeuroGraph ${cell.label}`,
    '# Synthetic morphology grown with the balanced spanning-tree rule of Cuntz et al. (2010)',
    '# id type x y z radius parent',
    `1 ${SWC.soma} ${f(cell.soma.x)} ${f(cell.soma.y)} ${f(cell.soma.z)} ${f(cell.radius)} -1`,
  ];
  let next = 2;
  const add = (t: Tree): void => {
    const id = new Int32Array(t.n);
    id[0] = 1;
    for (let i = 1; i < t.n; i++) {
      id[i] = next++;
      lines.push(`${id[i]} ${t.kind[i]} ${f(t.x[i])} ${f(t.y[i])} ${f(t.z[i])} ${f(t.radius[i])} ${id[t.parent[i]]}`);
    }
  };
  add(cell.dendrites);
  add(cell.axon);
  return `${lines.join('\n')}\n`;
}
