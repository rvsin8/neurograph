import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/sim/engine.ts';
import { CH, FRAME_STEPS, Recorder } from '../../src/sim/recorder.ts';
import { circuit, volley } from './fixture.ts';

const c = circuit();
const n = c.cells.length;

function record(steps: number, maxFrames?: number) {
  const e = new Engine(c, 4);
  e.apply(volley(c, 200));
  const r = new Recorder(n, maxFrames);
  r.begin(e);
  const spikes: [number, number][] = [];
  const states = new Map<number, Float64Array>();
  for (let s = 0; s < steps; s++) {
    e.step();
    r.capture(e);
    for (let j = 0; j < e.firedCount; j++) spikes.push([s, e.fired[j]]);
    if (e.stepIndex % FRAME_STEPS === 0) states.set(e.stepIndex, e.v.slice());
  }
  return { e, r, spikes, states };
}

describe('recorder', () => {
  it('logs every spike at the step it happened', () => {
    const { r, spikes } = record(900);
    expect(r.spikeStep.map((s, i) => [s, r.spikeCell[i]])).toEqual(spikes);
    const total = r.byCell.reduce((s, l) => s + l.length, 0);
    expect(total).toBe(spikes.length);
    for (const [s, i] of spikes) expect(r.byCell[i]).toContain(s);
  });

  it('stores the state of the engine, and the spike peak where one fell inside a frame', () => {
    const { r, states } = record(900);
    for (const [step, v] of states) {
      const f = step / FRAME_STEPS;
      for (let i = 0; i < n; i++) {
        const fired = r.byCell[i].some((s) => s >= step - FRAME_STEPS && s < step);
        expect(r.sample(i, CH.v, f)).toBe(Math.fround(fired ? c.neurons.vpeak[i] : v[i]));
      }
    }
  });

  it('returns recorded numbers on a frame and values between neighbours otherwise', () => {
    const { r } = record(500);
    const out = new Float32Array(n * 4);
    r.stateAt(250, out);
    for (let i = 0; i < n; i++) expect(out[i * 4]).toBe(r.sample(i, CH.v, 50));
    r.stateAt(252, out);
    for (let i = 0; i < n; i++) {
      const [a, b] = [r.sample(i, CH.v, 50), r.sample(i, CH.v, 51)];
      expect(out[i * 4]).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-4);
      expect(out[i * 4]).toBeLessThanOrEqual(Math.max(a, b) + 1e-4);
    }
  });

  it('never returns a state outside the recording', () => {
    const { r } = record(503);
    const [end, beyond, start, before] = Array.from({ length: 4 }, () => new Float32Array(n * 4));
    r.stateAt(503, end);
    r.stateAt(9999, beyond);
    r.stateAt(0, start);
    r.stateAt(-10, before);
    expect(beyond).toEqual(end);
    expect(before).toEqual(start);
    expect(end).toEqual(r.live);
  });

  it('drops the oldest states first and says so', () => {
    const { r } = record(6000, 512);
    expect(r.firstStep).toBeGreaterThan(0);
    expect(r.frameCount - r.firstFrame).toBeLessThanOrEqual(512 + 256 + 1);
    expect(r.spikeStep[0]).toBeGreaterThanOrEqual(r.firstStep);
    for (const l of r.byCell) if (l.length) expect(l[0]).toBeGreaterThanOrEqual(r.firstStep);
    expect(r.spikeStep.length).toBe(r.byCell.reduce((s, l) => s + l.length, 0));
  });
});
