import { afterEach, expect, it, vi } from 'vitest';
import { startClock } from '../../src/state/clock.ts';
import { useLab } from '../../src/state/store.ts';

afterEach(() => vi.unstubAllGlobals());

it('hands real frame times to the playhead, without the time the page was hidden', () => {
  const waiting: FrameRequestCallback[] = [];
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => waiting.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => waiting.splice(0));
  vi.stubGlobal('document', page);
  const seen: number[] = [];
  useLab.setState({ playback: { tick: (ms: number) => (seen.push(ms), false) } as never });
  const show = (hidden: boolean): void => {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  };

  const stop = startClock();
  for (const now of [1000, 1016, 1416]) waiting.shift()!(now);
  show(true);
  show(false);
  for (const now of [61_000, 61_016]) waiting.shift()!(now);
  stop();

  expect(seen).toEqual([0, 16, 400, 0, 16]);
  expect(waiting).toHaveLength(0);
});
