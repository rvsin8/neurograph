import { POP_INDEX } from '../../src/sim/cells.ts';
import { buildCircuit, type Circuit } from '../../src/sim/circuit/build.ts';
import type { Intervention } from '../../src/sim/interventions.ts';

const built = new Map<number, Circuit>();

/** Circuits are pure data and slow to grow, so each test file builds a seed once. */
export function circuit(seed = 7): Circuit {
  let c = built.get(seed);
  if (!c) {
    c = buildCircuit(seed);
    built.set(seed, c);
  }
  return c;
}

export const cellsOf = (c: Circuit, key: string): number[] => c.cells.filter((q) => q.pop === POP_INDEX[key]).map((q) => q.id);

/** The layer 4 volley used by the evoked-response experiment. */
export function volley(c: Circuit, at = 1000, arm: 'test' | 'both' = 'test'): Intervention {
  return { kind: 'stimulus', at, duration: 150, amplitude: 320, targets: cellsOf(c, 'L4E'), arm };
}

/** Same circuit with every synapse silenced except those kept. */
export function silenced(c: Circuit, keep: number[] = []): Circuit {
  const g = new Float64Array(c.synapses.count);
  for (const k of keep) g[k] = c.synapses.g[k];
  return { ...c, synapses: { ...c.synapses, g } };
}
