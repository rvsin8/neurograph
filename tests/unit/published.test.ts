import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POPULATIONS } from '../../src/sim/cells.ts';
import { judgeChange, judgeRange, PERTURBATIONS, RECORDED, STUDIES, wilson, type Comparison } from '../../src/sim/published.ts';

const keys = POPULATIONS.map((p) => p.key);

describe('published measurements', () => {
  it('name cells of the model and the paper they come from', () => {
    for (const p of PERTURBATIONS) {
      expect(keys).toContain(p.target);
      expect(keys).toContain(p.readout);
      expect(STUDIES[p.study].link).toMatch(/^https:/);
      expect(p.interval[0]).toBeLessThan(p.change);
      expect(p.interval[1]).toBeGreaterThan(p.change);
      expect(p.interval[0] * p.interval[1]).toBeGreaterThan(0);
    }
    expect(Object.keys(RECORDED).sort()).toEqual([...keys].sort());
  });
});

describe('the comparison that is quoted', () => {
  const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const { circuit, handedOver, rows } = JSON.parse(read('docs/validation/recordings.json')) as { circuit: number; handedOver: number; rows: Comparison[] };

  it('was made with the model that the application shows', () => {
    expect(circuit).toBe(7);
    expect(handedOver).toBe(0);
  });

  it('gives the verdicts that follow from its own numbers', () => {
    for (const r of rows.filter((q) => q.unit === 'change' && q.range && q.range[1] !== null && q.blind)) {
      const published = { change: r.published as number, interval: r.range as [number, number] };
      expect(judgeChange(published, { change: r.model as number, ci: r.ci! }), r.test).toBe(r.verdict);
    }
  });

  it.each(['README.md', 'docs/LIMITATIONS.md'])('is quoted correctly in %s', (path) => {
    const agree = rows.filter((r) => r.verdict === 'agrees').length;
    expect(read(path)).toContain(`${agree} of ${rows.length} measurements agree`);
  });
});

describe('rules', () => {
  const published = { change: 0.5, interval: [0.2, 0.8] as [number, number] };

  it('call a change right only inside the published interval', () => {
    expect(judgeChange(published, { change: 0.3, ci: 0.4 })).toBe('agrees');
    expect(judgeChange(published, { change: 0.1, ci: 0.05 })).toBe('right direction');
    expect(judgeChange(published, { change: 1.2, ci: 0.1 })).toBe('right direction');
    expect(judgeChange(published, { change: 0.1, ci: 0.12 })).toBe('differs');
    expect(judgeChange(published, { change: -0.3, ci: 0.1 })).toBe('differs');
  });

  it('compare a population with the quartiles of the recorded cells', () => {
    expect(judgeRange([1, 2], 1)).toBe('agrees');
    expect(judgeRange([1, 2], 2.01)).toBe('differs');
  });

  it('give a proportion its Wilson interval', () => {
    // Worked example of Newcombe 1998, method 3: 81 of 263.
    const [lo, hi] = wilson(81, 263);
    expect(lo).toBeCloseTo(0.2553, 4);
    expect(hi).toBeCloseTo(0.3662, 4);
  });
});
