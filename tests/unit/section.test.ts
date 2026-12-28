import { expect, test } from 'vitest';
import { clipDepth } from '../../src/render/section.ts';

test('structural section clips crossing segments in either direction', () => {
  expect(clipDepth(-40, 60, -20, 20)).toEqual([0.2, 0.6]);
  expect(clipDepth(60, -40, -20, 20)).toEqual([0.4, 0.8]);
  expect(clipDepth(0, 0, -20, 20)).toEqual([0, 1]);
  expect(clipDepth(30, 40, -20, 20)).toBeNull();
  expect(clipDepth(20, 40, -20, 20)).toEqual([0, 0]);
});
