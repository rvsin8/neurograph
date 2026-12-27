import { describe, expect, it } from 'vitest';
import { DT } from '../../src/sim/circuit/build.ts';
import { paired, popCounts, popRates, RATE_TAU, rateTrace, recruitment, synchrony } from '../../src/sim/metrics.ts';
import { FRAME_STEPS } from '../../src/sim/recorder.ts';
import { Session } from '../../src/sim/session.ts';
import { cellsOf, circuit, volley } from './fixture.ts';

const c = circuit();
const session = (steps: number): Session => {
  const s = new Session(c, 1, [volley(c, 1000)]);
  s.advance(steps);
  return s;
};

describe('rates', () => {
  it('count the recorded spikes, nothing else', () => {
    const { rec } = session(2000);
    const counts = popCounts(rec, c, 500, 1500);
    const direct = counts.map((_, p) => rec.spikeStep.filter((s, i) => s >= 500 && s < 1500 && c.cells[rec.spikeCell[i]].pop === p).length);
    expect(counts).toEqual(direct);
    const hz = popRates(rec, c, 500, 1500);
    const cells = cellsOf(c, 'L4E').length;
    expect(hz[c.cells[cellsOf(c, 'L4E')[0]].pop]).toBeCloseTo(direct[c.cells[cellsOf(c, 'L4E')[0]].pop] / cells / 0.1, 9);
  });

  it('plotted curves look only backward and keep the area of every spike', () => {
    const cells = cellsOf(c, 'L4E');
    const early = rateTrace(session(1200).rec, cells, 0, 240);
    const late = rateTrace(session(3000).rec, cells, 0, 600);
    // What happens after 120 ms cannot change the curve before it.
    expect(late.slice(0, 241)).toEqual(early);
    const { rec } = session(3000);
    const spikes = cells.reduce((n, i) => n + rec.byCell[i].filter((s) => s < 2600).length, 0);
    const area = late.reduce((a, y) => a + y, 0) * FRAME_STEPS * DT * 1e-3 * cells.length;
    const all = cells.reduce((n, i) => n + rec.byCell[i].length, 0);
    expect(area).toBeGreaterThan(spikes * 0.93);
    expect(area).toBeLessThan(all * 1.07);
    expect(RATE_TAU).toBeGreaterThan(0);
  });
});

describe('recruitment', () => {
  it('reports the median time to first spike over the whole population', () => {
    const { rec } = session(1600);
    const p = c.cells[cellsOf(c, 'L4E')[0]].pop;
    const first = cellsOf(c, 'L4E')
      .map((i) => rec.byCell[i].find((s) => s >= 1000 && s < 1600) ?? Infinity)
      .sort((a, b) => a - b);
    const r = recruitment(rec, c, 1000, 1600)[p];
    expect(r.latency).toBeCloseTo((first[11] - 1000) * DT, 9);
    expect(r.fraction).toBe(first.filter(Number.isFinite).length / 24);
    // Before the input only a few cells happen to fire, so there is no median.
    expect(recruitment(rec, c, 0, 200)[p].latency).toBeNaN();
  });
});

describe('synchrony', () => {
  it('is one for a cell with itself and low for independent cells', () => {
    const { rec } = new Session(c, 1);
    const s = new Session(c, 1);
    s.advance(4000);
    expect(synchrony(s.rec, [3], 0, 4000)).toBeCloseTo(1, 9);
    const all = synchrony(s.rec, cellsOf(c, 'L23E'), 0, 4000);
    expect(all).toBeGreaterThan(0);
    expect(all).toBeLessThan(0.6);
    expect(synchrony(rec, [3], 0, 0)).toBeNaN();
  });
});

describe('paired comparison', () => {
  it('matches a worked example', () => {
    // Differences 1, 2, 3, 4, 5: mean 3, sd 1.5811, t(4) = 2.776.
    const r = paired([11, 12, 13, 14, 15], [10, 10, 10, 10, 10]);
    expect(r).toMatchObject({ n: 5, test: 13, control: 10, diff: 3 });
    expect(r.ci).toBeCloseTo((2.776 * 1.58113883) / Math.sqrt(5), 4);
  });

  it('leaves out runs in which a quantity was undefined', () => {
    expect(paired([1, NaN, 3], [0, 0, 0]).n).toBe(2);
    expect(paired([NaN], [1]).diff).toBeNaN();
  });
});
