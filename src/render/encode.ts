import { CONDUCTION_VELOCITY } from '../sim/cells.ts';
import { DT, type Circuit } from '../sim/circuit/build.ts';
import type { Recorder } from '../sim/recorder.ts';

/** Recent spikes per cell made available to the shaders. */
export const SPIKE_SLOTS = 8;
/** Age given to an empty slot, ms. Far beyond any delay or decay constant. */
export const NO_SPIKE = 1e4;
/** Time constant of the firing-rate field, ms */
export const FIELD_TAU = 20;

/**
 * What the GPU receives each frame. Every value is read or derived directly
 * from the recorder at one simulated moment; there is no render-side state.
 */
export interface FrameData {
  /** v (mV), gE (nS), gI (nS), injected current (pA) per cell */
  state: Float32Array;
  /**
   * Milliseconds since each of the last eight spikes, newest first. Laid out
   * as an N x 2 RGBA texture: the first row holds spikes 1-4, the second 5-8.
   */
  ages: Float32Array;
  /** Exponentially filtered spike count per cell (tau = 20 ms) */
  rate: Float32Array;
}

/** Offset of a cell's k-th most recent spike in `FrameData.ages`. */
export function ageIndex(cells: number, cell: number, k: number): number {
  return ((k >> 2) * cells + cell) * 4 + (k & 3);
}

export function createFrame(cells: number): FrameData {
  return {
    state: new Float32Array(cells * 4),
    ages: new Float32Array(cells * SPIKE_SLOTS).fill(NO_SPIKE),
    rate: new Float32Array(cells),
  };
}

export function encodeFrame(rec: Recorder, step: number, out: FrameData): void {
  rec.stateAt(step, out.state);
  for (let i = 0; i < rec.n; i++) {
    const list = rec.byCell[i];
    const end = rec.spikesUpTo(i, step);
    let sum = 0;
    for (let k = 0; k < SPIKE_SLOTS; k++) {
      const j = end - 1 - k;
      const age = j >= 0 ? (step - list[j]) * DT : NO_SPIKE;
      out.ages[ageIndex(rec.n, i, k)] = age;
      sum += Math.exp(-age / FIELD_TAU);
    }
    out.rate[i] = sum;
  }
}

/** Distance a spike front has covered along the axon after `age` ms, micrometres. */
export function frontPosition(age: number): number {
  return age * CONDUCTION_VELOCITY;
}

/** Static per-cell parameters the shaders need to normalise voltage. */
export function cellParams(c: Circuit): Float32Array {
  const out = new Float32Array(c.cells.length * 4);
  c.cells.forEach((q, i) => {
    out[i * 4] = c.neurons.vr[i];
    out[i * 4 + 1] = c.neurons.vt[i];
    out[i * 4 + 2] = c.neurons.vpeak[i];
    out[i * 4 + 3] = q.sign;
  });
  return out;
}
