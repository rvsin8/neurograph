import type { Engine } from './engine.ts';

/** One state frame is kept every 0.5 ms; spikes are kept at full 0.1 ms resolution. */
export const FRAME_STEPS = 5;
const CHUNK = 256;
/** Channels stored per cell and frame */
export const CH = { v: 0, gE: 1, gI: 2, stim: 3 } as const;
const NCH = 4;

/**
 * Append-only history of one simulation arm.
 *
 * The renderer, the plots and the measurements all read from here, live or
 * scrubbed. Nothing shown on screen comes from anywhere else, so a rewound
 * view cannot invent a state that was never computed.
 */
export class Recorder {
  readonly n: number;
  /** Most frames kept before the oldest are dropped */
  readonly maxFrames: number;
  private chunks: Float32Array[] = [];
  /** Absolute index of the first chunk still held */
  private firstChunk = 0;
  /** Absolute index of the next frame to write */
  private next = 0;
  /** Spike log, in order of occurrence */
  spikeStep: number[] = [];
  spikeCell: number[] = [];
  /** Steps at which each cell fired, ascending */
  byCell: number[][];
  /** State after the most recent step, which may fall between frames */
  readonly live: Float32Array;
  /** Number of steps recorded; the recording covers steps [firstStep, head) */
  head = 0;
  private readonly spikedInFrame: Uint8Array;

  constructor(n: number, maxFrames = 8192) {
    this.n = n;
    this.maxFrames = maxFrames;
    this.byCell = Array.from({ length: n }, () => []);
    this.live = new Float32Array(n * NCH);
    this.spikedInFrame = new Uint8Array(n);
  }

  /** Start over from the engine's current state. */
  begin(e: Engine): void {
    this.chunks = [];
    this.firstChunk = 0;
    this.next = 0;
    this.spikeStep = [];
    this.spikeCell = [];
    this.byCell = Array.from({ length: this.n }, () => []);
    this.spikedInFrame.fill(0);
    this.head = 0;
    this.readLive(e);
    this.writeFrame(e);
  }

  /** Call once after every engine step. */
  capture(e: Engine): void {
    const step = e.stepIndex - 1;
    for (let j = 0; j < e.firedCount; j++) {
      const i = e.fired[j];
      this.spikeStep.push(step);
      this.spikeCell.push(i);
      this.byCell[i].push(step);
      this.spikedInFrame[i] = 1;
    }
    this.head = e.stepIndex;
    this.readLive(e);
    if (this.head % FRAME_STEPS === 0) this.writeFrame(e);
  }

  private readLive(e: Engine): void {
    const { live, n } = this;
    for (let i = 0; i < n; i++) {
      const o = i * NCH;
      live[o] = e.v[i];
      live[o + 1] = e.gE[i];
      live[o + 2] = e.gI[i];
      live[o + 3] = e.stim[i];
    }
    for (let j = 0; j < e.firedCount; j++) {
      const i = e.fired[j];
      live[i * NCH] = e.circuit.neurons.vpeak[i];
    }
  }

  private writeFrame(e: Engine): void {
    const c = Math.floor(this.next / CHUNK) - this.firstChunk;
    if (c >= this.chunks.length) {
      this.chunks.push(new Float32Array(CHUNK * this.n * NCH));
      if (this.chunks.length * CHUNK > this.maxFrames + CHUNK) {
        this.chunks.shift();
        this.firstChunk++;
        this.trimSpikes();
      }
    }
    const chunk = this.chunks[Math.floor(this.next / CHUNK) - this.firstChunk];
    const at = (this.next % CHUNK) * this.n * NCH;
    chunk.set(this.live, at);
    // The reset hides the spike peak between frames, so store the peak itself.
    for (let i = 0; i < this.n; i++) {
      if (this.spikedInFrame[i]) chunk[at + i * NCH] = e.circuit.neurons.vpeak[i];
    }
    this.spikedInFrame.fill(0);
    this.next++;
  }

  private trimSpikes(): void {
    const min = this.firstStep;
    let k = 0;
    while (k < this.spikeStep.length && this.spikeStep[k] < min) k++;
    if (k === 0) return;
    this.spikeStep.splice(0, k);
    this.spikeCell.splice(0, k);
    for (const list of this.byCell) {
      let j = 0;
      while (j < list.length && list[j] < min) j++;
      if (j > 0) list.splice(0, j);
    }
  }

  get firstFrame(): number {
    return this.firstChunk * CHUNK;
  }

  /** Oldest step that can still be shown. */
  get firstStep(): number {
    return this.firstFrame * FRAME_STEPS;
  }

  get frameCount(): number {
    return this.next;
  }

  /** Raw recorded sample. `frame` must lie in [firstFrame, frameCount). */
  sample(cell: number, channel: number, frame: number): number {
    const chunk = this.chunks[Math.floor(frame / CHUNK) - this.firstChunk];
    return chunk[(frame % CHUNK) * this.n * NCH + cell * NCH + channel];
  }

  /**
   * Copy the state of every cell at a (possibly fractional) step into `out`,
   * four channels per cell. Between two recorded frames the value is linearly
   * interpolated; on a frame it is the recorded number itself.
   */
  stateAt(step: number, out: Float32Array): void {
    const s = Math.min(Math.max(step, this.firstStep), this.head);
    const f = s / FRAME_STEPS;
    const a = Math.min(Math.floor(f), this.next - 1);
    const ca = this.chunks[Math.floor(a / CHUNK) - this.firstChunk];
    const oa = (a % CHUNK) * this.n * NCH;
    const m = this.n * NCH;
    if (a + 1 < this.next) {
      const t = f - a;
      const cb = this.chunks[Math.floor((a + 1) / CHUNK) - this.firstChunk];
      const ob = ((a + 1) % CHUNK) * this.n * NCH;
      if (t === 0) for (let i = 0; i < m; i++) out[i] = ca[oa + i];
      else for (let i = 0; i < m; i++) out[i] = ca[oa + i] + (cb[ob + i] - ca[oa + i]) * t;
      return;
    }
    const span = this.head - a * FRAME_STEPS;
    const t = span > 0 ? (s - a * FRAME_STEPS) / span : 0;
    for (let i = 0; i < m; i++) out[i] = ca[oa + i] + (this.live[i] - ca[oa + i]) * t;
  }

  /** Index of the first entry in a cell's spike list that is later than `step`. */
  spikesUpTo(cell: number, step: number): number {
    const list = this.byCell[cell];
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] <= step) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Index into the spike log of the first spike at or after `step`. */
  logIndex(step: number): number {
    let lo = 0;
    let hi = this.spikeStep.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.spikeStep[mid] < step) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Forget everything from `step` on. The engine must be at `step`. */
  truncate(step: number, e: Engine): void {
    const k = this.logIndex(step);
    this.spikeStep.length = k;
    this.spikeCell.length = k;
    for (let i = 0; i < this.n; i++) {
      const list = this.byCell[i];
      while (list.length > 0 && list[list.length - 1] >= step) list.pop();
    }
    this.next = Math.floor(step / FRAME_STEPS) + 1;
    this.chunks.length = Math.floor((this.next - 1) / CHUNK) - this.firstChunk + 1;
    this.head = step;
    this.spikedInFrame.fill(0);
    const frameStart = (this.next - 1) * FRAME_STEPS;
    for (let j = this.logIndex(frameStart); j < k; j++) this.spikedInFrame[this.spikeCell[j]] = 1;
    this.readLive(e);
  }
}
