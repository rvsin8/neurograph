/** Population models for NG-Allen-1. Inputs are command pA, without response metadata. */
import { DYNAMICS } from '../../src/sim/cells.ts';
import { DT, DYN_CODE } from '../../src/sim/circuit/build.ts';
import { Engine } from '../../src/sim/engine.ts';
import { lifStep } from '../../src/sim/lif.ts';

export type LTS = { kind: 'LTS'; C: number; G: number; f: number; a: number; d: number };
export type LIF = { kind: 'LIF'; C: number; G: number; theta: number; reset: number; hold: number };
export type Model = LTS | LIF;
export type Prediction =
  | { voltage: number[]; events: number[] }
  | { failed: 'voltage' | 'recovery' | 'spikes' };

const { vr, vt, c, vpeak } = DYNAMICS.LTS;

export function isolated(model: LTS) {
  const { C, G, a, d, f } = model;
  const scalar = (x: number) => Float64Array.of(x);
  const engine = new Engine({
    neurons: {
      C: scalar(C), k: scalar((1 - f) * G / (vt - vr)), b: scalar(f * G),
      a: scalar(a), d: scalar(d), c: scalar(c), vr: scalar(vr), vt: scalar(vt),
      vpeak: scalar(vpeak), dyn: Uint8Array.of(DYN_CODE.LTS),
    },
    cells: [{ pop: 2, dynamics: 'LTS' }],
    synapses: {
      count: 0, pre: new Uint16Array(), post: new Uint16Array(), g: new Float64Array(),
      delay: new Uint16Array(), sign: new Int8Array(), connection: new Int32Array(),
    },
    connections: { length: 0 }, outStart: new Int32Array(2), maxDelay: 1,
  }, 0);
  engine.silenceBackground();
  return engine;
}

/** One fresh rest state per one-second drive. Events use right edges of the 0.1 ms grid. */
export function predict(model: Model, command: readonly number[]): Prediction {
  if (DT !== 0.1 || command.length !== 10000 || !command.every(x => Number.isFinite(x) && Math.abs(x) <= 2000)) {
    throw new RangeError('Expected 10000 valid 0.1 ms command values in pA');
  }
  if ((model.kind !== 'LTS' && model.kind !== 'LIF') || !(model.C > 0 && model.G > 0) ||
      !Object.entries(model).every(([k, v]) => k === 'kind' || Number.isFinite(v))) {
    throw new RangeError('Invalid population parameters');
  }
  const engine = model.kind === 'LTS' ? isolated(model) : null;
  const lif = model.kind === 'LIF' ? {
    capacitance: model.C, leak: model.G, rest: vr, threshold: vr + model.theta,
    reset: vr + model.reset, hold: model.hold,
  } : null;
  if (lif && (!Number.isInteger(lif.hold) || lif.hold < 0)) throw new RangeError('Invalid reset hold');
  const voltage: number[] = [];
  const events: number[] = [];
  let v = vr, total = 0, remaining = 0;
  for (let i = 0; i < command.length; i++) {
    let fired = false;
    if (engine) {
      // This isolated Engine has no scheduled stimuli. Its single input slot
      // is written every tick. A unit test also replays the public apply API.
      engine.stim[0] = command[i];
      engine.step();
      v = engine.v[0];
      fired = engine.firedCount > 0;
      if (!(Math.abs(engine.u[0]) <= 2000)) return { failed: 'recovery' };
    } else if (lif) {
      if (remaining > 0) {
        remaining--;
        v = lif.reset;
      } else {
        const next = lifStep(v, command[i], DT, lif, 'exact');
        v = next.v;
        fired = next.fired;
        if (fired) remaining = lif.hold;
      }
    }
    if (!(Math.abs(v) <= 200)) return { failed: 'voltage' };
    if (fired) {
      events.push((i + 1) / 10);
      if (events.length > 500) return { failed: 'spikes' };
    }
    total += v - vr;
    if (i % 10 === 9) {
      voltage.push(total / 10);
      total = 0;
    }
  }
  return { voltage, events };
}
