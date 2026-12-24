import { describe, expect, it } from 'vitest';
import { POP_INDEX, POPULATIONS } from '../../src/sim/cells.ts';
import { defaults, EXPERIMENT_ORDER, EXPERIMENTS, PUBLISHED_DOSE, replicate, sweep, type ExperimentId, type Values } from '../../src/sim/experiments.ts';
import { ms } from '../../src/sim/metrics.ts';
import { PERTURBATIONS } from '../../src/sim/published.ts';
import { Session } from '../../src/sim/session.ts';
import { circuit } from './fixture.ts';

const c = circuit();

function run(id: ExperimentId, change: Values = {}, seed = 1): Session {
  const e = EXPERIMENTS[id];
  const s = new Session(c, seed, e.plan(c, { ...defaults(e), ...change }));
  s.advance(ms(e.duration));
  return s;
}

const rowOf = (id: ExperimentId, s: Session, label: string) => EXPERIMENTS[id].table(s).rows.find((r) => r.label === label)!.cells as number[];

describe.each(EXPERIMENT_ORDER)('%s', (id) => {
  const e = EXPERIMENTS[id];

  it('states its initial conditions, protocol, measurements and limits', () => {
    for (const text of [e.question, e.initial, e.protocol, e.measures, e.limits]) expect(text.length).toBeGreaterThan(20);
    for (const p of e.params) {
      expect(p.value).toBeGreaterThanOrEqual(p.min);
      expect(p.value).toBeLessThanOrEqual(p.max);
      expect(p.sweep).toEqual([...p.sweep].sort((a, b) => a - b));
      expect(p.sweep[0]).toBeGreaterThanOrEqual(p.min);
      expect(p.sweep[p.sweep.length - 1]).toBeLessThanOrEqual(p.max);
    }
  });

  it('gives the same table every time it is repeated with the same seed', () => {
    const a = run(id);
    const b = run(id);
    expect(e.table(b)).toEqual(e.table(a));
    expect(e.finding(b, defaults(e))).toBe(e.finding(a, defaults(e)));
    expect(e.table(run(id, {}, 2))).not.toEqual(e.table(a));
  });

  it('shows no results before there is anything to measure', () => {
    const s = new Session(c, 1, e.plan(c, defaults(e)));
    s.advance(ms(e.onset));
    const cells = e.table(s).rows.flatMap((r) => (id === 'evoked' ? r.cells.slice(1) : r.cells));
    expect(cells.every((v) => v === null)).toBe(true);
  });
});

describe('evoked response', () => {
  it('travels from layer 4 to layer 2/3 to layer 5', () => {
    const s = run('evoked');
    const names = [POP_INDEX.L4E, POP_INDEX.L23E, POP_INDEX.L5E].map((p) => POPULATIONS[p].name);
    const rows = names.map((n) => rowOf('evoked', s, n));
    const latency = rows.map((r) => r[3]);
    expect(latency[0]).toBeGreaterThan(5);
    expect(latency[1]).toBeGreaterThan(latency[0]);
    expect(latency[2]).toBeGreaterThan(latency[1]);
    for (const [before, after, control] of rows) {
      expect(after).toBeGreaterThan(before * 3);
      expect(after).toBeGreaterThan(control * 3);
    }
  });

  it('does nothing at all without current', () => {
    const s = run('evoked', { amplitude: 0 });
    expect(s.test.fingerprint).toBe(s.control.fingerprint);
    expect(EXPERIMENTS.evoked.finding(s, {})).toContain('Fewer than half of the layer 4 cells fired');
  });
});

describe('connectivity perturbation', () => {
  it('leaves the circuit identical to its control at 100 %', () => {
    const s = run('connectivity', { scale: 100 });
    expect(s.test.fingerprint).toBe(s.control.fingerprint);
    for (const r of EXPERIMENTS.connectivity.table(s).rows) expect(r.cells[2]).toBe(0);
  });

  it('silences the layers beyond a cut pathway and spares the one before it', () => {
    const s = run('connectivity');
    const change = (p: string): number => rowOf('connectivity', s, POPULATIONS[POP_INDEX[p]].name)[2];
    expect(change('L23E')).toBeLessThan(-8);
    expect(change('L5E')).toBeLessThan(-8);
    expect(Math.abs(change('L4E'))).toBeLessThan(4);
  });

  it('acts on whichever pathway is chosen', () => {
    const s = run('connectivity', { pre: POP_INDEX.L23E, post: POP_INDEX.L5E });
    const change = (p: string): number => rowOf('connectivity', s, POPULATIONS[POP_INDEX[p]].name)[2];
    expect(change('L5E')).toBeLessThan(-8);
    expect(Math.abs(change('L23E'))).toBeLessThan(6);
  });
});

describe('excitation and inhibition', () => {
  it('raises firing as inhibition is withdrawn, and lowers it when strengthened', () => {
    const rate = (scale: number): number => EXPERIMENTS.inhibition.effects(run('inhibition', { scale }))[0].test;
    const [strong, intact, half, weak] = [rate(200), rate(100), rate(50), rate(25)];
    expect(strong).toBeLessThan(intact);
    expect(half).toBeGreaterThan(intact);
    expect(weak).toBeGreaterThan(half);
  });
});

describe('silencing', () => {
  it('holds down the chosen cells and leaves the circuit alone until then', () => {
    const s = run('silencing', { cells: POP_INDEX.L5E });
    const [chosen] = EXPERIMENTS.silencing.effects(s);
    expect(chosen.label).toBe('L5 pyramidal');
    expect(chosen.control).toBeGreaterThan(1);
    expect(chosen.test).toBeLessThan(chosen.control / 4);
    const early = new Session(c, 1, s.plan);
    early.advance(ms(100));
    expect(early.test.fingerprint).toBe(early.control.fingerprint);
    expect(early.test.spikeCount).toBeGreaterThan(0);
  });

  it('is nothing at all without current, and drives the cells with a positive one', () => {
    const none = run('silencing', { current: 0 });
    expect(none.test.fingerprint).toBe(none.control.fingerprint);
    const [driven] = EXPERIMENTS.silencing.effects(run('silencing', { current: 70 }));
    expect(driven.test).toBeGreaterThan(driven.control * 2);
  });

  it('frees excitatory cells when their inhibition goes', () => {
    const rows = replicate(c, 'silencing', { current: -52, cells: POP_INDEX.L23SST }, 1, 12);
    const e = rows.find((r) => r.label === 'L2/3 pyramidal')!;
    expect(e.diff - e.ci).toBeGreaterThan(0);
  });

  it.each(Object.entries(PUBLISHED_DOSE))('takes the published share of spikes from %s cells', (key, { id, current }) => {
    const p = PERTURBATIONS.find((q) => q.id === id)!;
    expect(p.target).toBe(key);
    const [target] = replicate(c, 'silencing', { current, cells: POP_INDEX[key] }, 1, 40);
    expect(Math.abs(target.diff / target.control - p.dose)).toBeLessThan(0.05);
  });
});

describe('sweeps', () => {
  it('repeat the runs at every value, with the same noise, and count them', () => {
    const v = { ...defaults(EXPERIMENTS.connectivity), duration: 5 };
    const seen: number[] = [];
    const points = sweep(c, 'connectivity', v, 'scale', 4, 2, (done, total) => {
      seen.push(done);
      expect(total).toBe(18);
    });
    expect(points.map((p) => p.value)).toEqual(EXPERIMENTS.connectivity.params[0].sweep);
    expect(seen).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(points[2].rows).toEqual(replicate(c, 'connectivity', { ...v, scale: 50 }, 4, 2));
    const intact = points.find((p) => p.value === 100)!;
    for (const r of intact.rows) expect(r.diff).toBe(0);
  });
});

describe('replicates', () => {
  it('hold across noise seeds, with an interval that excludes zero', () => {
    const [l4, l23, l5] = replicate(c, 'evoked', defaults(EXPERIMENTS.evoked), 1, 8);
    for (const r of [l4, l23, l5]) {
      expect(r.diff).toBeGreaterThan(8);
      expect(r.diff - r.ci).toBeGreaterThan(0);
      expect(r.diff).toBeCloseTo(r.test - r.control, 9);
    }
  });

  it('start from the seed they are given', () => {
    const one = replicate(c, 'evoked', defaults(EXPERIMENTS.evoked), 3, 1);
    const same = EXPERIMENTS.evoked.effects(run('evoked', {}, 3));
    expect(one.map((r) => [r.test, r.control])).toEqual(same.map((r) => [r.test, r.control]));
  });
});
