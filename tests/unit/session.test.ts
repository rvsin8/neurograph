import { describe, expect, it } from 'vitest';
import { POP_INDEX } from '../../src/sim/cells.ts';
import type { Intervention } from '../../src/sim/interventions.ts';
import { popRates } from '../../src/sim/metrics.ts';
import { CH } from '../../src/sim/recorder.ts';
import { Session } from '../../src/sim/session.ts';
import { cellsOf, circuit, volley } from './fixture.ts';

const c = circuit();
const cut: Intervention = { kind: 'pathway', at: 0, pre: POP_INDEX.L4E, post: POP_INDEX.L23E, scale: 0, arm: 'test' };
const digests = (s: Session): string[] => [s.test.fingerprint, s.control.fingerprint];

describe('reset', () => {
  it('returns to the same initial state and reproduces the run', () => {
    const s = new Session(c, 5, [volley(c)]);
    const v0 = s.test.v.slice();
    s.advance(2000);
    const first = digests(s);
    s.apply({ kind: 'inhibition', at: 0, scale: 0.2, arm: 'test' });
    s.advance(300);
    s.reset(5, [volley(c)]);
    expect(s.head).toBe(0);
    expect(s.rec.spikeStep).toHaveLength(0);
    expect(s.test.v).toEqual(v0);
    expect(s.test.synapseScale(0)).toBe(1);
    s.advance(2000);
    expect(digests(s)).toEqual(first);
  });

  it('changes the noise, not the circuit, with a new seed', () => {
    const s = new Session(c, 5);
    s.advance(1500);
    const [a] = digests(s);
    s.reset(6);
    s.advance(1500);
    expect(digests(s)[0]).not.toBe(a);
    s.reset(5);
    s.advance(1500);
    expect(digests(s)[0]).toBe(a);
  });
});

describe('control circuit', () => {
  it('matches the test circuit exactly until something is done to one of them', () => {
    const s = new Session(c, 2, [volley(c, 1000)]);
    s.advance(1000);
    expect(s.test.v).toEqual(s.control.v);
    expect(s.test.fingerprint).toBe(s.control.fingerprint);
    s.advance(1);
    expect(s.test.v).not.toEqual(s.control.v);
    s.advance(599);
    expect(s.test.spikeCount).toBeGreaterThan(s.control.spikeCount + 20);
  });

  it('receives interventions meant for both arms', () => {
    const s = new Session(c, 2, [volley(c, 100, 'both')]);
    s.advance(900);
    expect(s.test.fingerprint).toBe(s.control.fingerprint);
  });
});

describe('interventions', () => {
  it('stimulation drives the chosen cells, for the chosen time, with the chosen current', () => {
    const targets = cellsOf(c, 'L23E').slice(0, 5);
    const s = new Session(c, 2);
    s.advance(500);
    s.apply({ kind: 'stimulus', at: 0, duration: 100, amplitude: 500, targets, arm: 'test' });
    s.advance(400);
    for (const cell of c.cells) {
      const on = targets.includes(cell.id);
      // Frames hold the state after a step, so current shows from 50.5 to 60 ms.
      expect(s.rec.sample(cell.id, CH.stim, 100)).toBe(0);
      expect(s.rec.sample(cell.id, CH.stim, 101)).toBe(on ? 500 : 0);
      expect(s.rec.sample(cell.id, CH.stim, 120)).toBe(on ? 500 : 0);
      expect(s.rec.sample(cell.id, CH.stim, 121)).toBe(0);
      expect(s.ctl.sample(cell.id, CH.stim, 110)).toBe(0);
    }
    for (const id of targets) expect(s.rec.spikesUpTo(id, 640) - s.rec.spikesUpTo(id, 499)).toBeGreaterThan(0);
  });

  it('a stronger or longer current evokes more spikes', () => {
    const spikes = (amplitude: number, duration: number): number => {
      const s = new Session(c, 2);
      s.apply({ kind: 'stimulus', at: 0, duration, amplitude, targets: cellsOf(c, 'L4E'), arm: 'test' });
      s.advance(600);
      return s.test.spikeCount - s.control.spikeCount;
    };
    expect(spikes(0, 150)).toBe(0);
    expect(spikes(320, 150)).toBeGreaterThan(spikes(120, 150));
    expect(spikes(320, 400)).toBeGreaterThan(spikes(320, 100));
  });

  it('cutting a pathway removes its effect and only its synapses', () => {
    const both = volley(c, 1000, 'both');
    const s = new Session(c, 2, [cut, both]);
    s.advance(1600);
    const intact = popRates(s.ctl, c, 1000, 1600);
    const lesion = popRates(s.rec, c, 1000, 1600);
    expect(lesion[POP_INDEX.L23E]).toBeLessThan(intact[POP_INDEX.L23E] * 0.3);
    for (let k = 0; k < c.synapses.count; k++) {
      const inPath = c.cells[c.synapses.pre[k]].pop === cut.pre && c.cells[c.synapses.post[k]].pop === cut.post;
      expect(s.test.synapseScale(k)).toBe(inPath ? 0 : 1);
      expect(s.control.synapseScale(k)).toBe(1);
    }
  });

  it('takes effect at once, before the next step is computed', () => {
    const s = new Session(c, 2);
    s.advance(300);
    s.apply({ ...cut, at: 0 });
    expect(s.weightsAt(300).step).toBe(300);
    expect(s.log).toHaveLength(1);
    expect(s.pending).toHaveLength(0);
    expect(Math.min(...s.weightsAt(300).scale)).toBe(0);
    expect(Math.min(...s.weightsAt(299).scale)).toBe(1);
  });
});

describe('acting on an earlier moment', () => {
  // Compares a branched run with one that never went past the branch point.
  it.each([
    ['between checkpoints', 1137],
    ['on a checkpoint', 1250],
    ['during the stimulus', 1060],
    ['just before the stimulus', 1000],
    ['at time zero', 0],
  ])('%s, reproduces that state bit for bit', (_, at) => {
    const plan = [cut, volley(c, 1000, 'both')];
    const s = new Session(c, 8, plan);
    s.advance(2300);
    s.branch(at);
    const straight = new Session(c, 8, plan);
    straight.advance(at);
    expect(s.head).toBe(at);
    expect(s.test.v).toEqual(straight.test.v);
    expect(s.test.gE).toEqual(straight.test.gE);
    expect(digests(s)).toEqual(digests(straight));
    expect(s.rec.spikeStep).toEqual(straight.rec.spikeStep);
    s.advance(1500);
    straight.advance(1500);
    expect(digests(s)).toEqual(digests(straight));
    expect(s.rec.frameCount).toBe(straight.rec.frameCount);
    expect(s.weightsAt(s.head).scale).toEqual(straight.weightsAt(straight.head).scale);
  });

  it('repeats interventions made by hand before that moment and forgets later ones', () => {
    const hand = (s: Session): void => {
      s.advance(500);
      s.apply({ kind: 'inhibition', at: 0, scale: 0.5, arm: 'test' });
      s.advance(420);
    };
    const s = new Session(c, 8);
    hand(s);
    s.apply({ kind: 'inhibition', at: 0, scale: 0, arm: 'test' });
    s.advance(700);
    s.branch(900);
    const straight = new Session(c, 8);
    hand(straight);
    straight.branch(900);
    s.advance(800);
    straight.advance(800);
    expect(s.test.inhibition).toBe(0.5);
    expect(s.log).toHaveLength(1);
    expect(digests(s)).toEqual(digests(straight));
  });

  it('keeps an intervention made on a checkpoint when branching after it', () => {
    const s = new Session(c, 8);
    s.advance(250);
    s.apply({ ...cut, at: 0 });
    s.advance(400);
    const digest = digests(s);
    const v = s.test.v.slice();
    s.advance(200);
    s.branch(650);
    expect(digests(s)).toEqual(digest);
    expect(s.test.v).toEqual(v);
  });
});
