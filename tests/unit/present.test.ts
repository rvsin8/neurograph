import { describe, expect, it } from 'vitest';
import type { Assets } from '../../src/render/geometry/assets.ts';
import { SceneData } from '../../src/render/gpu.ts';
import { present, visibleCells, type Presentation } from '../../src/render/present.ts';
import { chooseTier, qualityFor, RenderScale, withinBudget, type Device } from '../../src/render/quality.ts';
import { clearTurn } from '../../src/render/view.ts';
import { cellsOf, circuit } from './fixture.ts';

const c = circuit();
const view = (change: Partial<Presentation> = {}): Presentation => ({
  assets: { circuit: c } as Assets,
  selection: null,
  hover: null,
  isolated: false,
  activity: true,
  structure: true,
  field: true,
  ...change,
});

/** Draw frames until nothing changes. Returns how many were needed. */
function settle(data: SceneData, marks: Float32Array, lab: Presentation): number {
  for (let k = 1; k < 600; k++) if (!present(data, marks, lab, 1 / 60)) return k;
  return Infinity;
}

describe('presentation', () => {
  it.each<[string, Partial<Presentation>]>([
    ['nothing selected', {}],
    ['a selected cell', { selection: { kind: 'cell', id: 12 } }],
    ['a selected population', { selection: { kind: 'population', pop: 3 } }],
    ['an isolated subnetwork', { selection: { kind: 'cell', id: 12 }, isolated: true }],
    ['a hovered cell with activity off', { hover: 4, activity: false, structure: false }],
  ])('comes to rest with %s, so an unchanging scene is not redrawn', (_, change) => {
    const data = new SceneData(c);
    const marks = new Float32Array(c.cells.length * 4);
    expect(settle(data, marks, view(change))).toBeLessThan(120);
    expect(present(data, marks, view(change), 1 / 60)).toBe(false);
    // And back again.
    expect(settle(data, marks, view())).toBeLessThan(120);
    for (let i = 0; i < c.cells.length; i++) expect(data.display[i * 4]).toBe(1);
  });

  it('isolates the selected cell with its direct partners', () => {
    const id = cellsOf(c, 'L5E')[2];
    const lab = view({ selection: { kind: 'cell', id }, isolated: true });
    const shown = visibleCells(lab);
    const linked = new Set([id, ...c.incoming[id].map((q) => c.connections[q].pre), ...c.outgoing[id].map((q) => c.connections[q].post)]);
    expect(shown).toEqual(linked);
    const data = new SceneData(c);
    settle(data, new Float32Array(c.cells.length * 4), lab);
    for (let i = 0; i < c.cells.length; i++) expect(data.display[i * 4]).toBe(shown.has(i) ? 1 : 0);
    expect(data.uniforms.uFocus.value).toBe(id);
  });

  it('marks cells that receive current, in proportion to it', () => {
    const data = new SceneData(c);
    const marks = new Float32Array(c.cells.length * 4);
    data.frame.state[5 * 4 + 3] = 200;
    data.frame.state[6 * 4 + 3] = 400;
    present(data, marks, view(), 1 / 60);
    expect(marks[4 * 4]).toBe(0);
    expect(marks[5 * 4]).toBeGreaterThan(0);
    expect(marks[6 * 4]).toBeGreaterThan(marks[5 * 4]);
  });
});

describe('framing a cell', () => {
  const bodies = c.cells.map((q) => ({ ...q.soma, radius: q.radius }));
  const turnFor = (label: string, yaw: number): number => clearTurn(bodies[c.cells.findIndex((q) => q.label === label)], bodies, yaw, 5, 1100);

  it('keeps the direction of view when nothing is in the way', () => {
    expect(turnFor('L5E-09', 21)).toBe(0);
  });

  it('turns just far enough when another cell body hides it', () => {
    // In the opening view of this circuit L23E-21 sits in front of L23E-20.
    const turn = turnFor('L23E-20', 21);
    expect(Math.abs(turn)).toBeGreaterThan(0);
    expect(Math.abs(turn)).toBeLessThanOrEqual(20);
    expect(turnFor('L23E-20', 21 + turn)).toBe(0);
  });
});

describe('quality', () => {
  const device = (d: Partial<Device>): Device => ({ gpu: 'Apple M3 Pro', cores: 12, memory: 8, touch: false, ...d });

  it('suits the device', () => {
    expect(chooseTier(device({}))).toBe('high');
    expect(chooseTier(device({ touch: true, cores: 6 }))).toBe('medium');
    expect(chooseTier(device({ gpu: 'Google SwiftShader' }))).toBe('low');
    expect(chooseTier(device({ cores: 2 }))).toBe('low');
    expect(qualityFor('high').detail.spines).toBeGreaterThan(qualityFor('low').detail.spines);
    expect([qualityFor('low').adaptive, qualityFor('low', false).adaptive]).toEqual([true, false]);
  });

  it('draws laptops and phones at full resolution, and bounds memory beyond', () => {
    const pixels = (w: number, h: number, tier: 'medium' | 'high'): number => {
      const { maxPixels } = qualityFor(tier);
      const share = withinBudget(w, h, maxPixels);
      expect(w * share * h * share).toBeLessThan(maxPixels * 1.0001);
      return share;
    };
    expect(pixels(3024, 1964, 'high')).toBe(1); // MacBook Pro 14 inch
    expect(pixels(3456, 2234, 'high')).toBe(1); // MacBook Pro 16 inch
    expect(pixels(780, 1688, 'medium')).toBe(1); // a phone at 2x
    expect(pixels(5120, 2880, 'high')).toBeCloseTo(0.75, 5); // a 5K display
  });

  /** Frame time when `fixed` ms do not depend on resolution and `fill` ms do. */
  const drive = (s: RenderScale, frames: number, fixed: number, fill: number): number[] => {
    const seen = [s.value];
    for (let k = 0; k < frames; k++) if (s.sample(Math.max(8.3, fixed + fill * s.value ** 2))) seen.push(s.value);
    return seen;
  };

  it('keeps full resolution while frames are fast', () => {
    expect(drive(new RenderScale(), 2000, 3, 9)).toEqual([1]);
  });

  it('lowers the render scale until frames are fast enough, then holds it', () => {
    const s = new RenderScale();
    drive(s, 600, 4, 40);
    const at = s.value;
    expect(at).toBeLessThan(1);
    expect(4 + 40 * at ** 2).toBeLessThan(24.5);
    const later = drive(s, 1200, 4, 40);
    expect(later.length).toBeLessThanOrEqual(3);
  });

  it('goes back to full sharpness when pixels are not what makes frames slow', () => {
    const s = new RenderScale();
    expect(drive(s, 3000, 33, 0.5)).toEqual([1, 0.85, 1]);
  });

  it('recovers after the load has passed, and ignores a hidden tab', () => {
    const s = new RenderScale();
    drive(s, 200, 4, 34);
    expect(s.value).toBeLessThan(1);
    drive(s, 6000, 2, 4);
    expect(s.value).toBe(1);
    expect(s.sample(5000)).toBe(false);
    expect(drive(s, 600, 2, 4)).toEqual([1]);
  });

  it('helps the slowest machines too, where every frame is a long one', () => {
    const s = new RenderScale();
    // 700 ms per frame at full resolution: 25 frames are at most 18 seconds.
    drive(s, 25, 100, 600);
    expect(s.value).toBeLessThan(0.7);
    const stuck = new RenderScale();
    expect(drive(stuck, 100, 700, 5)).toEqual([1, 0.85, 1]);
  });
});
