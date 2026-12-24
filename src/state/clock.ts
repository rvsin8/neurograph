import { useEffect, useRef } from 'react';
import { useLab } from './store.ts';

type Listener = (now: number) => void;
const listeners = new Set<Listener>();
let handle = 0;
let last = 0;

/**
 * One animation-frame loop drives the playhead and tells the plots to redraw.
 * It knows nothing about WebGL, so the simulation keeps working without it.
 */
function frame(now: number): void {
  handle = requestAnimationFrame(frame);
  const dt = last ? now - last : 0;
  last = now;
  const s = useLab.getState();
  if (s.playback?.tick(dt)) s.sync();
  for (const l of listeners) l(now);
}

/** A hidden page gets no frames, and the time it was away was not spent playing. */
function forgetGap(): void {
  last = 0;
}

export function startClock(): () => void {
  if (!handle) {
    last = 0;
    handle = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', forgetGap);
  }
  return () => {
    cancelAnimationFrame(handle);
    document.removeEventListener('visibilitychange', forgetGap);
    handle = 0;
  };
}

/** Run a callback on every animation frame, outside React's render cycle. */
export function useFrameLoop(fn: Listener): void {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    const l: Listener = (now) => ref.current(now);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}
