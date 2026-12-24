import { DT, type Circuit } from './circuit/build.ts';
import { Engine, type Snapshot } from './engine.ts';
import type { Intervention } from './interventions.ts';
import { Recorder } from './recorder.ts';

/** Simulated and discarded before time zero, in steps (200 ms). */
export const SETTLE_STEPS = 2000;
const CHECKPOINT_STEPS = 250;

interface Checkpoint {
  step: number;
  test: Snapshot;
  control: Snapshot;
}

/** Synaptic scaling in force from `step` onward. */
export interface WeightEpoch {
  step: number;
  scale: Float32Array;
}

/**
 * A paired experiment: two copies of one circuit, one noise stream.
 *
 * `test` receives every intervention. `control` receives only those marked for
 * both arms. Because the background noise is a pure function of seed, cell and
 * step, the two stay identical until something is done to one of them, and
 * every later difference is an effect of what was done.
 */
export class Session {
  readonly circuit: Circuit;
  noiseSeed: number;
  test: Engine;
  control: Engine;
  readonly rec: Recorder;
  readonly ctl: Recorder;
  /** Interventions already applied, in order */
  log: Intervention[] = [];
  /** Interventions scheduled for a later step */
  pending: Intervention[] = [];
  epochs: WeightEpoch[] = [];
  /** The protocol this run was started with */
  plan: Intervention[] = [];
  private checkpoints: Checkpoint[] = [];
  private settled: Snapshot | null = null;

  constructor(circuit: Circuit, noiseSeed: number, plan: Intervention[] = []) {
    this.circuit = circuit;
    this.noiseSeed = noiseSeed;
    this.test = new Engine(circuit, noiseSeed);
    this.control = new Engine(circuit, noiseSeed);
    this.rec = new Recorder(circuit.cells.length);
    this.ctl = new Recorder(circuit.cells.length);
    this.start(plan);
  }

  /** Steps completed since time zero. */
  get head(): number {
    return this.test.stepIndex;
  }

  /** Oldest step still in the recording. */
  get tail(): number {
    return this.rec.firstStep;
  }

  get time(): number {
    return this.head * DT;
  }

  /** Return to the initial conditions, optionally with a new noise seed and plan. */
  reset(noiseSeed = this.noiseSeed, plan: Intervention[] = []): void {
    if (noiseSeed !== this.noiseSeed) {
      this.noiseSeed = noiseSeed;
      this.test = new Engine(this.circuit, noiseSeed);
      this.control = new Engine(this.circuit, noiseSeed);
      this.settled = null;
    }
    this.start(plan);
  }

  private start(plan: Intervention[]): void {
    if (!this.settled) {
      this.test.settle(SETTLE_STEPS);
      this.settled = this.test.snapshot();
    }
    this.test.restore(this.settled);
    this.control.restore(this.settled);
    this.rec.begin(this.test);
    this.ctl.begin(this.control);
    this.log = [];
    this.plan = plan.slice().sort((a, b) => a.at - b.at);
    this.pending = this.plan.slice();
    this.checkpoints = [];
    this.epochs = [];
    this.noteWeights();
  }

  /**
   * Schedule an intervention. Times in the past are moved to the present, and
   * whatever is due now takes effect at once, before the next step is computed.
   */
  apply(iv: Intervention): void {
    const at = Math.max(iv.at, this.head);
    const entry = { ...iv, at };
    let i = this.pending.length;
    while (i > 0 && this.pending[i - 1].at > at) i--;
    this.pending.splice(i, 0, entry);
    if (at > this.head) return;
    // The checkpoint must hold the state before the intervention, because
    // `branch` applies everything logged at or after it again.
    if (this.head % CHECKPOINT_STEPS === 0) this.checkpoint(this.head);
    this.applyDue();
  }

  /** Advance both arms by a whole number of steps. */
  advance(steps: number): void {
    for (let k = 0; k < steps; k++) {
      const s = this.head;
      if (s % CHECKPOINT_STEPS === 0) this.checkpoint(s);
      this.applyDue();
      this.test.step();
      this.control.step();
      this.rec.capture(this.test);
      this.ctl.capture(this.control);
    }
  }

  private applyDue(): void {
    let reweighted = false;
    while (this.pending.length > 0 && this.pending[0].at <= this.head) {
      const iv = this.pending.shift() as Intervention;
      this.test.apply(iv);
      if (iv.arm === 'both') this.control.apply(iv);
      this.log.push(iv);
      if (iv.kind !== 'stimulus') reweighted = true;
    }
    if (reweighted) this.noteWeights();
  }

  private checkpoint(step: number): void {
    const last = this.checkpoints[this.checkpoints.length - 1];
    if (last && last.step >= step) return;
    this.checkpoints.push({ step, test: this.test.snapshot(), control: this.control.snapshot() });
    // Keep one checkpoint at or before the oldest recorded state.
    while (this.checkpoints.length > 1 && this.checkpoints[1].step <= this.tail) this.checkpoints.shift();
  }

  private noteWeights(): void {
    const scale = new Float32Array(this.circuit.synapses.count);
    for (let k = 0; k < scale.length; k++) scale[k] = this.test.synapseScale(k);
    const last = this.epochs[this.epochs.length - 1];
    if (last && last.step === this.head) last.scale = scale;
    else this.epochs.push({ step: this.head, scale });
  }

  /** Synaptic scaling that was in force at a given step. */
  weightsAt(step: number): WeightEpoch {
    let e = this.epochs[0];
    for (const q of this.epochs) if (q.step <= step) e = q;
    return e;
  }

  /**
   * Discard everything after `step` and continue from exactly that state.
   *
   * The state is recovered by restoring the nearest checkpoint and stepping
   * forward again, which reproduces the original trajectory bit for bit. The
   * protocol stays in force; interventions made by hand after `step` are gone.
   */
  branch(step: number): void {
    const target = Math.max(this.tail, Math.min(Math.round(step), this.head));
    if (target === this.head) return;
    let c = this.checkpoints[0];
    for (const q of this.checkpoints) if (q.step <= target) c = q;
    this.checkpoints = this.checkpoints.filter((q) => q.step <= c.step);
    const replay = this.log.filter((iv) => iv.at >= c.step && iv.at < target);
    this.log = this.log.filter((iv) => iv.at < target);
    this.pending = this.plan.filter((iv) => iv.at >= target);
    this.epochs = this.epochs.filter((e, i) => i === 0 || e.step < target);
    this.test.restore(c.test);
    this.control.restore(c.control);
    let r = 0;
    while (this.head < target) {
      while (r < replay.length && replay[r].at <= this.head) {
        this.test.apply(replay[r]);
        if (replay[r].arm === 'both') this.control.apply(replay[r]);
        r++;
      }
      this.test.step();
      this.control.step();
    }
    this.rec.truncate(target, this.test);
    this.ctl.truncate(target, this.control);
  }

  /** Every current step of this run, applied or still to come. */
  stimuli(): Extract<Intervention, { kind: 'stimulus' }>[] {
    return [...this.log, ...this.pending].filter((iv) => iv.kind === 'stimulus');
  }
}
