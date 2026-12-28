import { POPULATIONS } from './cells.ts';
import type { Circuit } from './circuit/build.ts';
import type { Recorder } from './recorder.ts';

export function connectionMatrix(circuit: Circuit) {
  const n = POPULATIONS.length;
  const values = new Uint32Array(n * n);
  for (const { pre, post } of circuit.connections) {
    values[circuit.cells[pre].pop * n + circuit.cells[post].pop]++;
  }
  return values;
}

/** Complete bins only. Negative means unavailable, zero means observed silence. */
export function spikeBins(c: Circuit, rec: Recorder, view: number, bins = 20, width = 100) {
  const end = Math.min(rec.head, Math.floor(view));
  const start = end - bins * width;
  const counts = POPULATIONS.map(() => new Int32Array(bins));
  const first = Math.max(0, Math.ceil((rec.firstStep - start) / width));
  for (const row of counts) row.fill(-1, 0, first);
  for (let k = rec.logIndex(start + first * width); k < rec.spikeStep.length && rec.spikeStep[k] < end; k++) {
    const pop = c.cells[rec.spikeCell[k]].pop;
    counts[pop][Math.floor((rec.spikeStep[k] - start) / width)]++;
  }
  return counts;
}
