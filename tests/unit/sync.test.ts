import { describe, expect, it } from 'vitest';
import { CONDUCTION_VELOCITY, SYNAPTIC_LATENCY } from '../../src/sim/cells.ts';
import { DT } from '../../src/sim/circuit/build.ts';
import { ageIndex, cellParams, createFrame, encodeFrame, FIELD_TAU, frontPosition, NO_SPIKE, SPIKE_SLOTS } from '../../src/render/encode.ts';
import { SceneData } from '../../src/render/gpu.ts';
import { CH } from '../../src/sim/recorder.ts';
import { Session } from '../../src/sim/session.ts';
import { cellsOf, circuit, volley } from './fixture.ts';

const c = circuit();
const n = c.cells.length;

/** The renderer sees only what encodeFrame writes, so these check that against the model. */
describe('model to renderer', () => {
  it('hands the renderer the recorded state, unchanged', () => {
    const s = new Session(c, 1, [volley(c, 200)]);
    s.advance(700);
    const f = createFrame(n);
    for (const frame of [0, 41, 77, 139]) {
      encodeFrame(s.rec, frame * 5, f);
      for (let i = 0; i < n; i++) {
        expect(f.state[i * 4]).toBe(s.rec.sample(i, CH.v, frame));
        expect(f.state[i * 4 + 1]).toBe(s.rec.sample(i, CH.gE, frame));
        expect(f.state[i * 4 + 2]).toBe(s.rec.sample(i, CH.gI, frame));
        expect(f.state[i * 4 + 3]).toBe(s.rec.sample(i, CH.stim, frame));
      }
    }
  });

  it('shows the live engine at the head of the recording', () => {
    const s = new Session(c, 1, [volley(c, 200)]);
    s.advance(433);
    const f = createFrame(n);
    encodeFrame(s.rec, s.head, f);
    const fired = new Set(Array.from(s.test.fired.slice(0, s.test.firedCount)));
    for (let i = 0; i < n; i++) expect(f.state[i * 4]).toBe(Math.fround(fired.has(i) ? c.neurons.vpeak[i] : s.test.v[i]));
  });

  it('draws the same picture for a moment whether it is live or rewound to', () => {
    const s = new Session(c, 1, [volley(c, 200)]);
    s.advance(400);
    const live = createFrame(n);
    encodeFrame(s.rec, 400, live);
    s.advance(900);
    const again = createFrame(n);
    encodeFrame(s.rec, 400, again);
    expect(again).toEqual(live);
  });

  it('never lets a spike shine before it happened', () => {
    const s = new Session(c, 1, [volley(c, 200)]);
    s.advance(700);
    const f = createFrame(n);
    for (const step of [100, 260, 311.4, 480]) {
      encodeFrame(s.rec, step, f);
      for (let i = 0; i < n; i++) {
        const past = s.rec.byCell[i].filter((q) => q <= step).reverse();
        for (let k = 0; k < SPIKE_SLOTS; k++) {
          const age = f.ages[ageIndex(n, i, k)];
          expect(age).toBeGreaterThanOrEqual(0);
          expect(age).toBeCloseTo(k < past.length ? (step - past[k]) * DT : NO_SPIKE, 2);
        }
        const rate = past.slice(0, SPIKE_SLOTS).reduce((q, p) => q + Math.exp((-(step - p) * DT) / FIELD_TAU), 0);
        expect(f.rate[i]).toBeCloseTo(rate, 4);
      }
    }
  });

  it('brings the light on the axon to each contact when the model delivers the input', () => {
    const { synapses: q } = c;
    // Largest distance between the light and the bouton at the moment of delivery,
    // after allowing for transmitter release. Half a step of travel is 15 um.
    let worst = 0;
    for (let k = 0; k < q.count; k++) worst = Math.max(worst, Math.abs(frontPosition(q.delay[k] * DT - SYNAPTIC_LATENCY) - q.path[k]));
    expect(worst).toBeLessThanOrEqual((CONDUCTION_VELOCITY * DT) / 2 + 1e-6);
  });

  it('normalises brightness with the parameters of each cell', () => {
    const p = cellParams(c);
    c.cells.forEach((cell, i) => {
      expect(p[i * 4]).toBe(Math.fround(c.neurons.vr[i]));
      expect(p[i * 4 + 1]).toBe(Math.fround(c.neurons.vt[i]));
      expect(p[i * 4 + 2]).toBe(Math.fround(c.neurons.vpeak[i]));
      expect(p[i * 4 + 3]).toBe(cell.sign);
    });
  });

  it('uploads exactly the encoded frame', () => {
    const data = new SceneData(c);
    const s = new Session(c, 1, [volley(c, 200)]);
    s.advance(300);
    encodeFrame(s.rec, 300, data.frame);
    data.touch();
    expect(data.uniforms.uState.value.image.data).toBe(data.frame.state);
    expect(data.uniforms.uAges.value.image.data).toBe(data.frame.ages);
    for (let i = 0; i < n; i++) expect(data.display[i * 4 + 2]).toBe(data.frame.rate[i]);
    expect(data.uniforms.uVelocity.value).toBe(CONDUCTION_VELOCITY);
  });

  it('dims the contacts of a cut pathway from the moment it is cut', () => {
    const s = new Session(c, 1);
    s.advance(100);
    const [pre] = cellsOf(c, 'L4E');
    const q = c.outgoing[pre][0];
    s.apply({ kind: 'connection', at: 0, connection: q, scale: 0, arm: 'test' });
    s.advance(100);
    const { first, count } = c.connections[q];
    for (let k = 0; k < c.synapses.count; k++) {
      const mine = k >= first && k < first + count;
      expect(s.weightsAt(99).scale[k]).toBe(1);
      expect(s.weightsAt(150).scale[k]).toBe(mine ? 0 : 1);
    }
  });
});
