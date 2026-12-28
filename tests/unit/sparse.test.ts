import { expect, test } from 'vitest';
import { Engine } from '../../src/sim/engine.ts';
import { lifStep } from '../../src/sim/lif.ts';
import { sparse } from '../../src/sim/sparse.ts';

test('LIF calibration, reset and time-step refinement', () => {
  const m = { leak: 5, capacitance: 100, rest: -60, threshold: -40, reset: -55 };
  const step = (v: number, dt: number) => lifStep(v, 40, dt, m, 'exact').v;
  expect(step(-60, 20)).toBeCloseTo(-52 - 8 / Math.E, 12);
  expect(step(step(-60, 10), 10)).toBeCloseTo(step(-60, 20), 12);
  expect(lifStep(-41, 500, 1, m, 'exact')).toEqual({ v: -55, fired: true });
  expect(() => step(-60, -1)).toThrow();
});

test('CSR rows have distinct valid targets and bounded delays across seeds', () => {
  for (let seed = 0; seed < 20; seed++) {
    const n = 18 + seed;
    const { synapses: s, outStart } = sparse(n, 16, seed);
    expect(outStart[n]).toBe(s.count);
    for (let i = 0; i < n; i++) {
      const row = s.post.slice(outStart[i], outStart[i+1]);
      expect(new Set([i, ...row]).size).toBe(17);
      expect(Math.max(...row)).toBeLessThan(n);
    }
    expect(Math.min(...s.delay)).toBeGreaterThan(0);
    expect(Math.max(...s.delay)).toBeLessThanOrEqual(40);
  }
});

test('synchronous fanout survives queue growth, 16-bit boundary and fresh restore', () => {
  const c = sparse(4100);
  c.synapses.delay.fill(2);
  const e = new Engine(c, 7);
  e.silenceBackground();
  for (let i = 0; i < e.n; i++) e.v[i] = c.neurons.vpeak[i] - 0.01;
  e.step();
  expect(e.firedCount).toBe(e.n);
  const snap = e.snapshot();
  expect(snap.queue[0].items).toEqual(Uint32Array.from(c.synapses.connection));
  const restored = new Engine(c, 7);
  restored.silenceBackground();
  restored.restore(snap);
  restored.step();
  expect(restored.gE.every(v => v === 0)).toBe(true);
  restored.step();
  e.step();
  e.step();
  expect(restored.gE).toEqual(e.gE);
  expect(restored.v).toEqual(e.v);
  const sum = (x: Float64Array) => x.reduce((a,b) => a+b, 0);
  expect(sum(e.gE)).toBeCloseTo(3280 * 16 * 0.5 * Math.exp(-0.1/5), 6);
  expect(sum(e.gI)).toBeCloseTo(820 * 16 * Math.exp(-0.1/9), 6);
});

test('delta input is applied after integration, before threshold and reset', () => {
  const m = { leak: 5, capacitance: 100, rest: -60, threshold: -40, reset: -55 };
  expect(lifStep(-60, 0, 0.1, m, 'exact', 20)).toEqual({ v: -55, fired: true });
  expect(lifStep(-60, 0, 0.1, m, 'exact', -4)).toEqual({ v: -64, fired: false });
  expect(() => lifStep(-60, 0, 0.1, m, 'exact', NaN)).toThrow();
});
