import { describe, expect, it } from 'vitest';
import { isolated, predict, type LTS, type LIF } from '../../research/pilot/cell.ts';
import { DYNAMICS } from '../../src/sim/cells.ts';

const anchor: LTS = { kind: 'LTS', C: 100, G: 22, f: 8 / 22, a: 0.03, d: 20 };
const lif: LIF = { kind: 'LIF', C: 100, G: 10, theta: 14, reset: 0, hold: 20 };

describe('NG-Allen-1 isolated predictions', () => {
  it('recovers every dynamical field of the original LTS cell at the nominal anchor', () => {
    const n = isolated(anchor).circuit.neurons;
    for (const key of ['C', 'k', 'vr', 'vt', 'c', 'd', 'a', 'b', 'vpeak'] as const) {
      expect(n[key][0]).toBe(DYNAMICS.LTS[key]);
    }
  });

  it('agrees exactly with scheduled injection including transitions and post-step bins', () => {
    const command: number[] = [];
    const direct = isolated(anchor);
    for (const [amplitude, duration] of [[-70, 800], [225, 2100], [0, 800], [170, 6300]]) {
      direct.apply({ kind: 'stimulus', at: command.length, targets: [0], amplitude, duration, arm: 'test' });
      command.push(...Array(duration).fill(amplitude));
    }
    const voltage = [], events = [];
    let total = 0;
    for (let i = 0; i < 10000; i++) {
      direct.step();
      if (direct.firedCount) events.push((i + 1) / 10);
      total += direct.v[0] - DYNAMICS.LTS.vr;
      if (i % 10 === 9) { voltage.push(total / 10); total = 0; }
    }
    expect(events.length).toBeGreaterThan(0);
    expect(predict(anchor, command)).toEqual({ voltage, events });
    expect(predict(anchor, command)).toEqual({ voltage, events });
  });

  it('satisfies the closed-form subthreshold solution and clamps exactly the following hold bins', () => {
    const pred = predict(lif, Array(10000).fill(20));
    if ('failed' in pred) throw new Error(pred.failed);
    expect(pred.events).toEqual([]);
    for (const t of [0, 4, 8, 20, 100, 999]) {
      const mean = Array.from({ length: 10 }, (_, i) => 2 * (1 - Math.exp(-(10*t+i+1) / 100)))
        .reduce((a,b) => a+b) / 10;
      expect(pred.voltage[t]).toBeCloseTo(mean, 10);
    }
    const fast: LIF = { ...lif, G: 1, C: 20, theta: 4 };
    const drive = Array(10000).fill(1000);
    const spiking = predict(fast, drive);
    if ('failed' in spiking) throw new Error(spiking.failed);
    expect(spiking.events).toEqual(Array.from({ length: 477 }, (_, i) => (21*i + 1) / 10));
    expect(predict({ ...fast, hold: 0 }, drive)).toEqual({ failed: 'spikes' });
  });

  it('keeps both cells at rest with zero command and rejects incomplete or invalid input', () => {
    for (const model of [anchor, lif]) {
      expect(predict(model, Array(10000).fill(0))).toEqual({ voltage: Array(1000).fill(0), events: [] });
      for (const drive of [[0], Array(10000).fill(NaN), Array(10000).fill(2001)]) {
        expect(() => predict(model, drive)).toThrow(RangeError);
      }
    }
  });
});
