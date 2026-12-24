import { describe, expect, it } from 'vitest';
import { MAX_STEPS, Playback } from '../../src/sim/playback.ts';
import { Rng } from '../../src/sim/rng.ts';
import { Session } from '../../src/sim/session.ts';
import { circuit, volley } from './fixture.ts';

const start = (speed = 100): Playback => {
  const p = new Playback(new Session(circuit(), 1, [volley(circuit(), 300)]), speed);
  p.playing = true;
  return p;
};

/** Play for a given wall-clock time cut into frames by `next`. */
function play(p: Playback, wallMs: number, next: () => number): void {
  let left = wallMs;
  while (left > 1e-9) {
    const dt = Math.min(left, next());
    p.tick(dt);
    left -= dt;
  }
}

describe('stepping does not depend on the frame rate', () => {
  it('computes the same spikes at 144, 60, 24 and an erratic number of frames per second', () => {
    const jitter = new Rng(3, 3);
    const rates: [string, () => number][] = [
      ['144', () => 1000 / 144],
      ['60', () => 1000 / 60],
      ['24', () => 1000 / 24],
      ['erratic', () => jitter.range(1, 95)],
    ];
    const runs = rates.map(([, next]) => {
      const p = start();
      play(p, 1200, next);
      p.playing = false;
      // Frames end at slightly different fractions of a step; compare at one step.
      p.session.advance(1210 - p.session.head);
      return p.session;
    });
    for (const s of runs) {
      expect(s.head).toBe(1210);
      expect(s.test.fingerprint).toBe(runs[0].test.fingerprint);
      expect(s.test.v).toEqual(runs[0].test.v);
      expect(s.rec.spikeStep).toEqual(runs[0].rec.spikeStep);
    }
    expect(runs[0].test.spikeCount).toBeGreaterThan(20);
  });

  it('covers the requested simulated time, whatever the speed', () => {
    for (const speed of [1, 10, 250]) {
      const p = start(speed);
      play(p, 1000, () => 1000 / 60);
      expect(p.time).toBeCloseTo(speed, 6);
      expect(p.session.head).toBe(Math.ceil(p.view - 1e-9));
    }
  });
});

describe('transport', () => {
  it('stands still while paused and resumes where it stopped', () => {
    const p = start();
    play(p, 300, () => 16);
    p.playing = false;
    const { view, elapsed } = p;
    const { head, test } = p.session;
    const digest = test.fingerprint;
    expect(p.tick(16)).toBe(false);
    play(p, 500, () => 16);
    expect(p.view).toBe(view);
    expect(p.elapsed).toBe(elapsed);
    expect(p.session.head).toBe(head);
    expect(test.fingerprint).toBe(digest);
    p.playing = true;
    p.tick(16);
    expect(p.view).toBeCloseTo(view + 16, 9);
  });

  it('advances exactly one step at a time', () => {
    const p = start();
    p.step(1);
    expect(p.playing).toBe(false);
    expect(p.view).toBe(1);
    expect(p.session.head).toBe(1);
    p.step(1);
    p.step(1);
    expect(p.session.head).toBe(3);
    p.step(-2);
    expect(p.view).toBe(1);
    expect(p.session.head).toBe(3);
  });

  it('keeps simulated and wall-clock time apart', () => {
    const p = start(10);
    play(p, 2000, () => 20);
    expect(p.elapsed).toBeCloseTo(2000, 6);
    expect(p.time).toBeCloseTo(20, 6);
  });

  it('pauses once at the end of a protocol and can go on from there', () => {
    const p = start();
    p.stopAt = 500;
    play(p, 1000, () => 16);
    expect(p.view).toBe(500);
    expect(p.session.head).toBe(500);
    expect(p.playing).toBe(false);
    p.playing = true;
    play(p, 100, () => 16);
    expect(p.view).toBeCloseTo(600, 6);
  });

  it('plays in slow motion when frames are slow, says so, and still tells the real time', () => {
    const p = start(10);
    play(p, 4000, () => 400);
    expect(p.elapsed).toBeCloseTo(4000, 6);
    expect(p.time).toBeCloseTo(10, 6);
    expect(p.lagging).toBe(true);
    // One long frame among short ones is a hiccup, not a slow machine.
    const q = start(10);
    play(q, 1000, () => 16);
    q.tick(250);
    expect(q.lagging).toBe(false);
  });

  it('does not jump after a long gap, and lags instead of freezing when overloaded', () => {
    const p = start(100);
    p.tick(3_600_000);
    expect(p.time).toBeCloseTo(10, 6);
    expect(p.elapsed).toBeLessThan(10_000);
    const q = start(5000);
    q.tick(100);
    expect(q.session.head).toBe(MAX_STEPS);
    expect(q.view).toBe(MAX_STEPS);
    play(q, 1000, () => 100);
    expect(q.lagging).toBe(true);
  });
});

describe('timeline', () => {
  it('scrubbing shows recorded states and never computes new ones', () => {
    const p = start();
    p.skipTo(800);
    const digest = p.session.test.fingerprint;
    p.seek(200);
    expect(p.view).toBe(200);
    expect(p.live).toBe(false);
    p.seek(5000);
    expect(p.view).toBe(800);
    expect(p.live).toBe(true);
    p.seek(-50);
    expect(p.view).toBe(0);
    expect(p.session.head).toBe(800);
    expect(p.session.test.fingerprint).toBe(digest);
  });

  it('replays the recording before it computes anything new', () => {
    const p = start();
    p.skipTo(800);
    p.seek(300);
    p.playing = true;
    play(p, 400, () => 16);
    expect(p.view).toBeCloseTo(700, 6);
    expect(p.session.head).toBe(800);
    play(p, 200, () => 16);
    expect(p.view).toBeCloseTo(900, 6);
    expect(p.session.head).toBe(900);
  });

  it('branching keeps what is on screen and reports what was dropped', () => {
    const p = start();
    p.skipTo(800);
    p.seek(450);
    expect(p.branch()).toBe(350);
    expect(p.session.head).toBe(450);
    expect(p.view).toBe(450);
    expect(p.branch()).toBe(0);
  });
});
