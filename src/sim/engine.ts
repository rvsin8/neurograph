import { BACKGROUND, POPULATIONS, SYNAPSE } from './cells.ts';
import { DT, DYN_CODE, type Circuit } from './circuit/build.ts';
import { dexp } from './detmath.ts';
import type { Intervention, Stimulus } from './interventions.ts';
import { mix32 } from './rng.ts';

const NP = POPULATIONS.length;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const { FS, LTS } = DYN_CODE;

/** Recovery target of the fast-spiking model (Izhikevich 2007, fig. 8.27). */
function cubic(v: number): number {
  const q = v + 55;
  return q > 0 ? 0.025 * q * q * q : 0;
}

/** Full dynamical state. Restoring one and stepping again reproduces the run exactly. */
export interface Snapshot {
  step: number;
  v: Float64Array;
  u: Float64Array;
  gE: Float64Array;
  gI: Float64Array;
  queue: { step: number; items: Uint32Array }[];
  pathway: Float64Array;
  connection: Float64Array;
  inhibition: number;
  stimuli: Stimulus[];
  hash: number;
  spikes: number;
}

/** Dynamics-only input. CSR rows hold contacts in stable transmission order.
 * Require 1 <= delay <= maxDelay and valid cell and connection indices.
 */
export interface EngineCircuit extends Pick<Circuit, 'neurons' | 'maxDelay' | 'outStart'> {
  cells: Pick<Circuit['cells'][number], 'pop' | 'dynamics'>[];
  connections: { length: number };
  synapses: Pick<Circuit['synapses'], 'count' | 'g' | 'delay' | 'sign' | 'connection'> & {
    pre: Uint16Array | Uint32Array;
    post: Uint16Array | Uint32Array;
  };
}

/**
 * Fixed-step simulator for the spiking network.
 *
 * The engine knows nothing about wall-clock time, frames or rendering. Its
 * only notion of time is an integer step index, so how many steps are taken
 * per call has no effect on the result.
 *
 * Events (synaptic arrivals, noise, spikes) live on a 0.1 ms grid. Within a
 * step the membrane is integrated with a second-order scheme and the mean of
 * the decaying conductances. scripts/brian2 checks the result against Brian2.
 */
export class Engine<T extends EngineCircuit = Circuit> {
  readonly circuit: T;
  readonly n: number;
  readonly noiseSeed: number;
  private readonly refine: number;

  /** Index of the next step to execute; also the number of steps completed. */
  stepIndex = 0;
  v: Float64Array;
  u: Float64Array;
  /** Total excitatory and inhibitory conductance per cell, nS */
  gE: Float64Array;
  gI: Float64Array;
  /** Injected current during the last step, pA */
  stim: Float64Array;
  /** Cells that fired during the last step */
  readonly fired: Uint32Array;
  firedCount = 0;

  pathway: Float64Array;
  connectionScale: Float64Array;
  inhibition = 1;
  /** Effective conductance per synapse after all scaling, nS */
  effective: Float64Array;

  private stimuli: Stimulus[] = [];
  private stimActive = false;
  private readonly L: number;
  private readonly bucket: Uint32Array[];
  private readonly bucketCount: Int32Array;
  private readonly noiseKey: Int32Array;
  private readonly bgE: Float64Array;
  private readonly bgI: Float64Array;
  private readonly pE: Uint32Array;
  private readonly pI: Uint32Array;
  private readonly decayE: number;
  private readonly decayI: number;
  /** Mean of a decaying conductance over one step, relative to its value at the start */
  private readonly meanE: number;
  private readonly meanI: number;
  private hash = FNV_OFFSET | 0;
  private spikes = 0;

  /**
   * @param refine Multiplies the number of integration sub-steps. Delays and
   *   noise keep their timing. Only used to measure convergence.
   */
  constructor(circuit: T, noiseSeed: number, refine = 1) {
    const n = circuit.cells.length;
    this.circuit = circuit;
    this.n = n;
    this.noiseSeed = noiseSeed;
    this.refine = refine;
    this.v = new Float64Array(n);
    this.u = new Float64Array(n);
    this.gE = new Float64Array(n);
    this.gI = new Float64Array(n);
    this.stim = new Float64Array(n);
    this.fired = new Uint32Array(n);
    this.pathway = new Float64Array(NP * NP).fill(1);
    this.connectionScale = new Float64Array(circuit.connections.length).fill(1);
    this.effective = Float64Array.from(circuit.synapses.g);
    this.L = circuit.maxDelay + 1;
    this.bucket = Array.from({ length: this.L }, () => new Uint32Array(16));
    this.bucketCount = new Int32Array(this.L);
    this.noiseKey = new Int32Array(n);
    this.bgE = new Float64Array(n);
    this.bgI = new Float64Array(n);
    this.pE = new Uint32Array(n);
    this.pI = new Uint32Array(n);
    this.decayE = dexp(-DT / SYNAPSE.tauE);
    this.decayI = dexp(-DT / SYNAPSE.tauI);
    this.meanE = (1 - this.decayE) / (DT / SYNAPSE.tauE);
    this.meanI = (1 - this.decayI) / (DT / SYNAPSE.tauI);
    for (let i = 0; i < n; i++) {
      const bg = BACKGROUND[circuit.cells[i].dynamics];
      this.noiseKey[i] = mix32((noiseSeed | 0) + Math.imul(i + 1, 0x9e3779b9));
      this.bgE[i] = bg.gE;
      this.bgI[i] = bg.gI;
      this.pE[i] = Math.round(bg.rateE * DT * 1e-3 * 65536);
      this.pI[i] = Math.round(bg.rateI * DT * 1e-3 * 65536);
      this.v[i] = circuit.neurons.vr[i];
    }
  }

  /** Remove background input. For isolating single-cell behaviour in tests. */
  silenceBackground(): void {
    this.pE.fill(0);
    this.pI.fill(0);
  }

  /** Scale the inhibitory background of every cell. For testing explanations in scripts/recordings.ts. */
  scaleBackgroundInhibition(factor: ArrayLike<number>): void {
    for (let i = 0; i < this.n; i++) this.bgI[i] *= factor[i];
  }

  /**
   * Let the network forget its artificial start (every cell at rest) before
   * time zero. Steps run at negative indices and leave no trace in the digest.
   */
  settle(steps: number): void {
    this.stepIndex = -steps;
    while (this.stepIndex < 0) this.step();
    this.hash = FNV_OFFSET | 0;
    this.spikes = 0;
  }

  /** Simulated time, ms. */
  get time(): number {
    return this.stepIndex * DT;
  }

  /** Order-sensitive digest of every spike so far. A regression indicator, subject to collisions. */
  get fingerprint(): string {
    return (this.hash >>> 0).toString(16).padStart(8, '0');
  }

  get spikeCount(): number {
    return this.spikes;
  }

  /** Position of a step in the circular delay buffer. */
  private slot(step: number): number {
    const r = step % this.L;
    return r < 0 ? r + this.L : r;
  }

  apply(iv: Intervention): void {
    switch (iv.kind) {
      case 'stimulus':
        this.stimuli.push({ start: iv.at, end: iv.at + iv.duration, amplitude: iv.amplitude, targets: iv.targets });
        return;
      case 'pathway':
        this.pathway[iv.pre * NP + iv.post] = iv.scale;
        break;
      case 'connection':
        this.connectionScale[iv.connection] = iv.scale;
        break;
      case 'inhibition':
        this.inhibition = iv.scale;
        break;
    }
    this.rescale();
  }

  private rescale(): void {
    const { synapses: s, cells } = this.circuit;
    for (let k = 0; k < s.count; k++) {
      const path = this.pathway[cells[s.pre[k]].pop * NP + cells[s.post[k]].pop];
      const inh = s.sign[k] < 0 ? this.inhibition : 1;
      this.effective[k] = s.g[k] * path * inh * this.connectionScale[s.connection[k]];
    }
  }

  /** Multiplier currently applied to a synapse, relative to the intact circuit. */
  synapseScale(k: number): number {
    return this.effective[k] / this.circuit.synapses.g[k];
  }

  /** Advance exactly one step of DT. */
  step(): void {
    const n = this.n;
    const s = this.stepIndex;
    const { gE, gI, stim, fired } = this;
    const { synapses: syn, outStart } = this.circuit;
    this.firedCount = 0;

    // 1. Synaptic events whose conduction delay ends now.
    const slot = this.slot(s);
    const arrivals = this.bucket[slot];
    const m = this.bucketCount[slot];
    for (let q = 0; q < m; q++) {
      const k = arrivals[q];
      const post = syn.post[k];
      if (syn.sign[k] > 0) gE[post] += this.effective[k];
      else gI[post] += this.effective[k];
    }
    this.bucketCount[slot] = 0;

    // 2. Background events: a pure function of seed, cell and step.
    const stepKey = Math.imul(s + 1, 0x85ebca6b);
    const inh = this.inhibition;
    for (let i = 0; i < n; i++) {
      const r = mix32((this.noiseKey[i] ^ stepKey) + 0x6d2b79f5);
      if ((r & 0xffff) < this.pE[i]) gE[i] += this.bgE[i];
      if (r >>> 16 < this.pI[i]) gI[i] += this.bgI[i] * inh;
    }

    // 3. Injected current.
    if (this.stimActive) {
      stim.fill(0);
      this.stimActive = false;
    }
    for (const q of this.stimuli) {
      if (s < q.start || s >= q.end) continue;
      this.stimActive = true;
      for (const i of q.targets) stim[i] += q.amplitude;
    }

    // 4. Integrate with the mean conductance of the step, then decay exactly.
    for (let i = 0; i < n; i++) {
      if (this.integrate(i)) {
        // 5. Spike: hand the event to the axon.
        fired[this.firedCount++] = i;
        this.spikes++;
        this.hash = Math.imul(this.hash ^ (s & 0xffff), FNV_PRIME);
        this.hash = Math.imul(this.hash ^ (s >>> 16), FNV_PRIME);
        this.hash = Math.imul(this.hash ^ i, FNV_PRIME);
        for (let k = outStart[i]; k < outStart[i + 1]; k++) {
          const at = this.slot(s + syn.delay[k]);
          const pos = this.bucketCount[at]++;
          if (pos === this.bucket[at].length) {
            const larger = new Uint32Array(2 * pos);
            larger.set(this.bucket[at]);
            this.bucket[at] = larger;
          }
          this.bucket[at][pos] = k;
        }
      }
      gE[i] *= this.decayE;
      gI[i] *= this.decayI;
    }
    this.stepIndex++;
  }

  /**
   * Advance one cell by DT. Returns true if it fired.
   *
   * Heun's method, second order. Two sub-steps suffice until the cell is well
   * past threshold. During the spike upstroke, where the quadratic term blows
   * up, twenty are taken and the moment of reset is interpolated inside the
   * sub-step. A plain 0.1 ms Euler step would lose about a fifth of the spikes
   * of the fast-spiking cells.
   */
  private integrate(i: number): boolean {
    const P = this.circuit.neurons;
    const { eE, eI } = SYNAPSE;
    const C = P.C[i];
    const k = P.k[i];
    const vr = P.vr[i];
    const vt = P.vt[i];
    const a = P.a[i];
    const b = P.b[i];
    const dyn = P.dyn[i];
    const gE = this.gE[i] * this.meanE;
    const gI = this.gI[i] * this.meanI;
    const g = gE + gI;
    const drive = this.stim[i] + gE * eE + gI * eI;
    let v = this.v[i];
    let u = this.u[i];
    let spiked = false;

    const fs = dyn === FS;

    const m = (v > vt + 8 ? 20 : 2) * this.refine;
    const h = DT / m;
    for (let q = 0; q < m; q++) {
      const dv = (k * (v - vr) * (v - vt) - u + drive - g * v) / C;
      const du = a * ((fs ? cubic(v) : b * (v - vr)) - u);
      const v1 = v + h * dv;
      const u1 = u + h * du;
      const nextV = v + 0.5 * h * (dv + (k * (v1 - vr) * (v1 - vt) - u1 + drive - g * v1) / C);
      const nextU = u + 0.5 * h * (du + a * ((fs ? cubic(v1) : b * (v1 - vr)) - u1));
      const peak = dyn === LTS ? P.vpeak[i] - 0.1 * nextU : P.vpeak[i];
      if (nextV < peak) {
        v = nextV;
        u = nextU;
        continue;
      }
      const f = (peak - v) / (nextV - v);
      u += f * (nextU - u);
      if (dyn === LTS) {
        v = P.c[i] + 0.04 * u;
        u = u + P.d[i] < 670 ? u + P.d[i] : 670;
      } else {
        v = P.c[i];
        u += P.d[i];
      }
      // What is left of the sub-step, a few microseconds, from the reset point.
      const rest = (1 - f) * h;
      const dr = (k * (v - vr) * (v - vt) - u + drive - g * v) / C;
      u += rest * a * ((fs ? cubic(v) : b * (v - vr)) - u);
      v += rest * dr;
      spiked = true;
    }
    this.v[i] = v;
    this.u[i] = u;
    return spiked;
  }

  snapshot(): Snapshot {
    const queue: Snapshot['queue'] = [];
    for (let j = 0; j < this.L; j++) {
      const at = this.stepIndex + j;
      const slot = this.slot(at);
      const m = this.bucketCount[slot];
      if (m > 0) queue.push({ step: at, items: this.bucket[slot].slice(0, m) });
    }
    return {
      step: this.stepIndex,
      v: this.v.slice(),
      u: this.u.slice(),
      gE: this.gE.slice(),
      gI: this.gI.slice(),
      queue,
      pathway: this.pathway.slice(),
      connection: this.connectionScale.slice(),
      inhibition: this.inhibition,
      stimuli: this.stimuli.map((q) => ({ ...q, targets: q.targets.slice() })),
      hash: this.hash,
      spikes: this.spikes,
    };
  }

  restore(s: Snapshot): void {
    this.stepIndex = s.step;
    this.v.set(s.v);
    this.u.set(s.u);
    this.gE.set(s.gE);
    this.gI.set(s.gI);
    this.stim.fill(0);
    this.stimActive = false;
    this.firedCount = 0;
    this.bucketCount.fill(0);
    for (const q of s.queue) {
      const slot = this.slot(q.step);
      if (this.bucket[slot].length < q.items.length) this.bucket[slot] = q.items.slice();
      else this.bucket[slot].set(q.items);
      this.bucketCount[slot] = q.items.length;
    }
    this.pathway.set(s.pathway);
    this.connectionScale.set(s.connection);
    this.inhibition = s.inhibition;
    this.stimuli = s.stimuli.map((q) => ({ ...q, targets: q.targets.slice() }));
    this.hash = s.hash;
    this.spikes = s.spikes;
    this.rescale();
  }
}
