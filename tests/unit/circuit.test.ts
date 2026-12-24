import { describe, expect, it } from 'vitest';
import { CONDUCTION_VELOCITY, POPULATIONS, SLICE, SYNAPTIC_LATENCY } from '../../src/sim/cells.ts';
import { buildCircuit, DT, type Cell } from '../../src/sim/circuit/build.ts';
import { somaDistance } from '../../src/sim/circuit/soma.ts';
import { toSWC } from '../../src/sim/circuit/swc.ts';
import type { Tree } from '../../src/sim/circuit/tree.ts';
import { circuit } from './fixture.ts';

const trees = (c: Cell): Tree[] => [c.dendrites, c.axon];

describe('circuit', () => {
  it('is a pure function of its seed', () => {
    const a = buildCircuit(7);
    const b = circuit(7);
    expect(a.synapses.delay).toEqual(b.synapses.delay);
    expect(a.synapses.x).toEqual(b.synapses.x);
    expect(a.cells.map((c) => c.soma)).toEqual(b.cells.map((c) => c.soma));
    expect(circuit(1).synapses.count).not.toBe(b.synapses.count);
  });

  it('holds every population, each cell inside its layer', () => {
    const c = circuit();
    POPULATIONS.forEach((p, i) => {
      const cells = c.cells.filter((q) => q.pop === i);
      expect(cells).toHaveLength(p.count);
      for (const q of cells) {
        expect(-q.soma.y).toBeGreaterThanOrEqual(p.depth[0]);
        expect(-q.soma.y).toBeLessThanOrEqual(p.depth[1]);
        expect(Math.abs(q.soma.x)).toBeLessThanOrEqual(SLICE.width / 2);
        expect(Math.abs(q.soma.z)).toBeLessThanOrEqual(SLICE.thickness / 2);
        expect(q.sign).toBe(p.sign);
      }
    });
    expect(new Set(c.cells.map((q) => q.label)).size).toBe(c.cells.length);
  });

  it('keeps cell bodies apart', () => {
    const { cells } = circuit();
    for (const a of cells) {
      for (const b of cells) {
        if (a.id >= b.id) continue;
        const d = Math.hypot(a.soma.x - b.soma.x, a.soma.y - b.soma.y, a.soma.z - b.soma.z);
        expect(d).toBeGreaterThan(a.radius + b.radius);
      }
    }
  });

  it('groups synapses by presynaptic cell, with no cell contacting itself', () => {
    const c = circuit();
    const { synapses: s } = c;
    for (let i = 0; i < c.cells.length; i++) {
      for (let k = c.outStart[i]; k < c.outStart[i + 1]; k++) {
        expect(s.pre[k]).toBe(i);
        expect(s.post[k]).not.toBe(i);
        expect(s.sign[k]).toBe(c.cells[i].sign);
      }
    }
    for (const [q, w] of c.connections.entries()) {
      for (let k = w.first; k < w.first + w.count; k++) {
        expect(s.connection[k]).toBe(q);
        expect([s.pre[k], s.post[k]]).toEqual([w.pre, w.post]);
      }
      expect(c.outgoing[w.pre]).toContain(q);
      expect(c.incoming[w.post]).toContain(q);
    }
  });
});

describe('geometry is the model', () => {
  it('derives every delay from the length of the axon that is drawn', () => {
    const c = circuit();
    const { synapses: s } = c;
    for (let k = 0; k < s.count; k++) {
      const { axon } = c.cells[s.pre[k]];
      // Walk the drawn centre line from the contact back to the cell body.
      let i = axon.siteNode[k - c.outStart[s.pre[k]]];
      let length = 0;
      while (axon.parent[i] >= 0) {
        const p = axon.parent[i];
        length += Math.hypot(axon.x[i] - axon.x[p], axon.y[i] - axon.y[p], axon.z[i] - axon.z[p]);
        i = p;
      }
      expect(s.path[k]).toBeCloseTo(length, 6);
      const ms = length / CONDUCTION_VELOCITY + SYNAPTIC_LATENCY;
      expect(Math.abs(s.delay[k] * DT - ms)).toBeLessThanOrEqual(DT / 2 + 1e-9);
    }
    expect(c.maxDelay).toBe(Math.max(...s.delay));
  });

  it('places every contact against the cell it acts on', () => {
    const c = circuit();
    const { synapses: s } = c;
    let far = 0;
    for (let k = 0; k < s.count; k++) {
      const post = c.cells[s.post[k]];
      let gap = somaDistance(post.field, s.x[k], s.y[k], s.z[k]);
      const t = post.dendrites;
      for (let i = 1; i < t.n; i++) {
        const d = Math.hypot(t.x[i] - s.x[k], t.y[i] - s.y[k], t.z[i] - s.z[k]) - t.radius[i];
        if (d < gap) gap = d;
      }
      if (gap > far) far = gap;
    }
    // Bouton centres sit up to one bouton diameter off the membrane.
    expect(far).toBeLessThan(4.5);
  });

  it('builds valid trees: parents first, path lengths that add up', () => {
    for (const cell of circuit().cells) {
      for (const t of trees(cell)) {
        expect(t.parent[0]).toBe(-1);
        for (let i = 1; i < t.n; i++) {
          const p = t.parent[i];
          expect(p).toBeLessThan(i);
          const step = Math.hypot(t.x[i] - t.x[p], t.y[i] - t.y[p], t.z[i] - t.z[p]);
          expect(t.path[i] - t.path[p]).toBeCloseTo(step, 6);
          expect(t.radius[i]).toBeGreaterThan(0);
        }
      }
    }
  });

  it('exports morphology as valid SWC', () => {
    const cell = circuit().cells[0];
    const rows = toSWC(cell)
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => l.split(' ').map(Number));
    expect(rows).toHaveLength(1 + cell.dendrites.n - 1 + cell.axon.n - 1);
    expect(rows[0][6]).toBe(-1);
    rows.forEach((r, i) => {
      expect(r).toHaveLength(7);
      expect(r.every(Number.isFinite)).toBe(true);
      expect(r[0]).toBe(i + 1);
      if (i > 0) expect(r[6]).toBeLessThan(r[0]);
    });
  });
});
