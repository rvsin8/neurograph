import { expect, test } from 'vitest';
import { connectionMatrix, spikeBins } from '../../src/sim/maps.ts';
import { Recorder } from '../../src/sim/recorder.ts';
import { circuit } from './fixture.ts';

test('matrix counts directed pairs, independent of contact multiplicity', () => {
  const c = circuit();
  const m = connectionMatrix(c);
  expect(m.reduce((a,b) => a+b)).toBe(613);
  expect(m[5]).toBe(c.connections.filter(q => c.cells[q.pre].pop === 0 && c.cells[q.post].pop === 5).length);
});

test('missing history differs from zero and scrubbing never leaks future spikes', () => {
  const c = circuit();
  const rec = new Recorder(c.cells.length);
  rec.head = 400;
  rec.spikeStep = [0, 99, 100, 200, 310];
  rec.spikeCell = [0, 0, 0, 0, 0];
  const grid = spikeBins(c, rec, 200, 3);
  expect([...grid[0]]).toEqual([-1, 2, 1]);
  expect([...grid[1]]).toEqual([-1, 0, 0]);
  expect([...spikeBins(c, rec, 150, 2)[0]]).toEqual([-1, 2]);
});
