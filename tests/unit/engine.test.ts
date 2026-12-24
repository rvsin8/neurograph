import { describe, expect, it } from 'vitest';
import { SYNAPSE } from '../../src/sim/cells.ts';
import { DT } from '../../src/sim/circuit/build.ts';
import { Engine } from '../../src/sim/engine.ts';
import { cellsOf, circuit, silenced, volley } from './fixture.ts';

const run = (e: Engine, steps: number): Engine => {
  for (let s = 0; s < steps; s++) e.step();
  return e;
};

describe('determinism', () => {
  // Also produced by JavaScriptCore: bun scripts/validate.ts. If a change to the
  // model is intended, regenerate these and the tables in docs/MODEL.md.
  it.each([
    [7, '51f7a24a', 324],
    [1, '93da6573', 335],
    [42, '2e29fa96', 262],
  ])('reproduces the published spike train of circuit %i', (seed, digest, spikes) => {
    const c = circuit(seed);
    const e = new Engine(c, 2024);
    e.apply(volley(c));
    run(e, 10000);
    expect(e.spikeCount).toBe(spikes);
    expect(e.fingerprint).toBe(digest);
  });

  it('gives identical state for equal seeds and different spikes for different ones', () => {
    const c = circuit();
    const a = run(new Engine(c, 11), 3000);
    const b = run(new Engine(c, 11), 3000);
    const other = run(new Engine(c, 12), 3000);
    expect(b.v).toEqual(a.v);
    expect(b.u).toEqual(a.u);
    expect(b.gE).toEqual(a.gE);
    expect(b.fingerprint).toBe(a.fingerprint);
    expect(other.fingerprint).not.toBe(a.fingerprint);
  });

  it('continues exactly from a snapshot', () => {
    const c = circuit();
    const e = new Engine(c, 3);
    e.apply(volley(c, 500));
    run(e, 600);
    const saved = e.snapshot();
    run(e, 900);
    const v = e.v.slice();
    const digest = e.fingerprint;
    e.restore(saved);
    expect(e.stepIndex).toBe(600);
    run(e, 900);
    expect(e.fingerprint).toBe(digest);
    expect(e.v).toEqual(v);
  });
});

describe('membrane model', () => {
  const alone = (key: string, amplitude: number, refine = 1): number[] => {
    const c = silenced(circuit());
    const [id] = cellsOf(c, key);
    const e = new Engine(c, 1, refine);
    e.silenceBackground();
    e.apply({ kind: 'stimulus', at: 0, duration: 5000, amplitude, targets: [id], arm: 'test' });
    const out: number[] = [];
    for (let s = 0; s < 5000; s++) {
      e.step();
      for (let j = 0; j < e.firedCount; j++) if (e.fired[j] === id) out.push(s * DT);
    }
    return out;
  };

  it('rests at its resting potential when nothing drives it', () => {
    const c = silenced(circuit());
    const e = new Engine(c, 1);
    e.silenceBackground();
    run(e, 2000);
    expect(e.spikeCount).toBe(0);
    for (const cell of c.cells) expect(e.v[cell.id]).toBeCloseTo(c.neurons.vr[cell.id], 6);
  });

  // The same currents as in scripts/validate.ts, against 50 times finer steps.
  it.each([
    ['L4E', 150],
    ['L5E', 500],
    ['L23SST', 250],
    ['L23PV', 200],
  ])('%s matches a 50x refined integration at %i pA', (key, pA) => {
    const got = alone(key, pA);
    const reference = alone(key, pA, 50);
    expect(got.length).toBeGreaterThan(3);
    expect(got.length).toBe(reference.length);
    expect(Math.abs(got[0] - reference[0])).toBeLessThanOrEqual(0.2);
  });

  // An independent solution of the same equations, fourth order at 2 us, not a finer run of the engine.
  it.each(['L4E', 'L5E', 'L23SST', 'L23PV'])('%s follows its equations through a volley of synaptic input', (key) => {
    const c = silenced(circuit());
    const [i] = cellsOf(c, key);
    const { C, k, vr, vt, a, b, dyn } = c.neurons;
    const e = new Engine(c, 1);
    e.silenceBackground();
    let v = e.v[i];
    let u = e.u[i];
    const g0 = { E: 1.5, I: 1 };
    e.gE[i] = g0.E;
    e.gI[i] = g0.I;
    const slope = (t: number, v: number, u: number): [number, number] => {
      const gE = g0.E * Math.exp(-t / SYNAPSE.tauE);
      const gI = g0.I * Math.exp(-t / SYNAPSE.tauI);
      const U = dyn[i] === 3 ? (v > -55 ? 0.025 * (v + 55) ** 3 : 0) : b[i] * (v - vr[i]);
      return [(k[i] * (v - vr[i]) * (v - vt[i]) - u + gE * (SYNAPSE.eE - v) + gI * (SYNAPSE.eI - v)) / C[i], a[i] * (U - u)];
    };
    const h = 0.002;
    let peak = 0;
    for (let s = 0; s < 300; s++) {
      e.step();
      for (let q = 0; q < 50; q++) {
        const t = s * DT + q * h;
        const [v1, u1] = slope(t, v, u);
        const [v2, u2] = slope(t + h / 2, v + (h / 2) * v1, u + (h / 2) * u1);
        const [v3, u3] = slope(t + h / 2, v + (h / 2) * v2, u + (h / 2) * u2);
        const [v4, u4] = slope(t + h, v + h * v3, u + h * u3);
        v += (h / 6) * (v1 + 2 * v2 + 2 * v3 + v4);
        u += (h / 6) * (u1 + 2 * u2 + 2 * u3 + u4);
      }
      peak = Math.max(peak, v - vr[i]);
      expect(Math.abs(e.v[i] - v)).toBeLessThan(0.005);
    }
    expect(peak).toBeGreaterThan(1);
  });

  it('fires with noisy input when a 16 times finer integration does', () => {
    const c = silenced(circuit());
    const spikes = (refine: number): { cell: number; step: number }[] => {
      const e = new Engine(c, 5, refine);
      const out: { cell: number; step: number }[] = [];
      for (let s = 0; s < 6000; s++) {
        e.step();
        for (let j = 0; j < e.firedCount; j++) out.push({ cell: e.fired[j], step: s });
      }
      return out;
    };
    const got = spikes(1);
    const reference = spikes(16);
    expect(reference.length).toBeGreaterThan(100);
    expect(got.length).toBe(reference.length);
    for (const r of reference) expect(got.some((q) => q.cell === r.cell && Math.abs(q.step - r.step) <= 1)).toBe(true);
  });

  it('fires regular-spiking cells with adaptation and bursting cells in bursts', () => {
    const rs = alone('L4E', 150);
    const gaps = rs.slice(1).map((t, i) => t - rs[i]);
    expect(gaps[gaps.length - 1]).toBeGreaterThan(gaps[0]);
    const ib = alone('L5E', 500);
    const first = ib[1] - ib[0];
    const longest = Math.max(...ib.slice(1).map((t, i) => t - ib[i]));
    expect(longest).toBeGreaterThan(first * 2);
  });

  it('fires faster with more current and not at all with too little', () => {
    expect(alone('L4E', 30)).toHaveLength(0);
    expect(alone('L4E', 300).length).toBeGreaterThan(alone('L4E', 100).length);
  });
});

describe('synapses', () => {
  it('delivers each spike after exactly the delay of its axon', () => {
    const c = circuit();
    const [pre] = cellsOf(c, 'L4E');
    const targets = [c.outStart[pre], Math.floor((c.outStart[pre] + c.outStart[pre + 1]) / 2), c.outStart[pre + 1] - 1];
    for (const k of targets) {
      const e = new Engine(silenced(c, [k]), 1);
      e.silenceBackground();
      e.apply({ kind: 'stimulus', at: 0, duration: 60, amplitude: 1500, targets: [pre], arm: 'test' });
      let spike = -1;
      let arrival = -1;
      for (let s = 0; s < 400 && arrival < 0; s++) {
        e.step();
        if (spike < 0 && e.firedCount > 0) spike = s;
        if (e.gE[c.synapses.post[k]] > 0) arrival = s;
      }
      expect(spike).toBeGreaterThan(0);
      expect(arrival - spike).toBe(c.synapses.delay[k]);
    }
  });

  it('decays conductance with the documented time constants', () => {
    const c = silenced(circuit());
    const e = new Engine(c, 1);
    e.silenceBackground();
    e.gE[0] = 10;
    e.gI[1] = 10;
    run(e, 50);
    expect(e.gE[0]).toBeCloseTo(10 * Math.exp(-5 / SYNAPSE.tauE), 9);
    expect(e.gI[1]).toBeCloseTo(10 * Math.exp(-5 / SYNAPSE.tauI), 9);
  });

  it('excitation depolarises and inhibition pulls toward its reversal potential', () => {
    const c = silenced(circuit());
    const [i] = cellsOf(c, 'L4E');
    const at = (gE: number, gI: number): number => {
      const e = new Engine(c, 1);
      e.silenceBackground();
      e.gE[i] = gE;
      e.gI[i] = gI;
      run(e, 20);
      return e.v[i];
    };
    const rest = c.neurons.vr[i];
    expect(at(3, 0)).toBeGreaterThan(rest);
    expect(at(0, 20)).toBeLessThan(rest);
    expect(at(0, 400)).toBeGreaterThan(SYNAPSE.eI);
  });

  it('scales weights by pathway, connection and inhibition independently', () => {
    const c = circuit();
    const e = new Engine(c, 1);
    const k = c.synapses.sign.indexOf(-1);
    const q = c.synapses.connection[k];
    const [pre, post] = [c.cells[c.synapses.pre[k]].pop, c.cells[c.synapses.post[k]].pop];
    e.apply({ kind: 'inhibition', at: 0, scale: 0.5, arm: 'test' });
    expect(e.synapseScale(k)).toBeCloseTo(0.5);
    e.apply({ kind: 'pathway', at: 0, pre, post, scale: 0.4, arm: 'test' });
    expect(e.synapseScale(k)).toBeCloseTo(0.2);
    e.apply({ kind: 'connection', at: 0, connection: q, scale: 0, arm: 'test' });
    expect(e.synapseScale(k)).toBe(0);
    e.apply({ kind: 'connection', at: 0, connection: q, scale: 1, arm: 'test' });
    expect(e.synapseScale(k)).toBeCloseTo(0.2);
    const exc = c.synapses.sign.indexOf(1);
    expect(e.synapseScale(exc)).toBe(1);
  });
});
