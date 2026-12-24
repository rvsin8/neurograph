import { describe, expect, it } from 'vitest';
import { dcos, dexp, dlog, dpow, dsin } from '../../src/sim/detmath.ts';
import { noiseU32, Rng } from '../../src/sim/rng.ts';

describe('elementary functions', () => {
  it('agree with the platform to far below model precision', () => {
    for (let i = -2000; i <= 2000; i++) {
      const x = i * 0.0137;
      expect(Math.abs(dsin(x) - Math.sin(x))).toBeLessThan(1e-11);
      expect(Math.abs(dcos(x) - Math.cos(x))).toBeLessThan(1e-11);
      expect(Math.abs(dexp(x) / Math.exp(x) - 1)).toBeLessThan(1e-11);
      if (x > 0) {
        expect(Math.abs(dlog(x) - Math.log(x))).toBeLessThan(1e-11);
        expect(Math.abs(dpow(x, 0.37) / x ** 0.37 - 1)).toBeLessThan(1e-11);
      }
    }
  });
});

describe('random numbers', () => {
  it('are repeatable per stream and independent between streams', () => {
    const take = (seed: number, stream: number): number[] => {
      const r = new Rng(seed, stream);
      return Array.from({ length: 8 }, () => r.next());
    };
    expect(take(5, 1)).toEqual(take(5, 1));
    expect(take(5, 1)).not.toEqual(take(5, 2));
    expect(take(5, 1)).not.toEqual(take(6, 1));
  });

  it('are uniform enough to drive Poisson input', () => {
    const n = 200000;
    let sum = 0;
    let hits = 0;
    for (let s = 0; s < n; s++) {
      const u = noiseU32(9, 4, s);
      sum += u / 2 ** 32;
      if ((u & 0xffff) < 4588) hits++; // 700 Hz in 0.1 ms steps
    }
    expect(sum / n).toBeCloseTo(0.5, 2);
    expect(Math.abs(hits / n - 0.07)).toBeLessThan(0.002);
  });
});
