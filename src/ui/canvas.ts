import { useCallback, useEffect, useRef } from 'react';
import { useFrameLoop } from '../state/clock.ts';

export interface Surface {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
}

export let FONT = 'system-ui, sans-serif';
export const TEXT = { primary: '#ecf5fb', secondary: '#b6c9da', faint: 'rgba(179,213,235,0.17)', hair: 'rgba(179,213,235,0.11)' } as const;

/**
 * A canvas that redraws only when `key()` changes, at device resolution.
 * Returns a ref for the element and a function that repaints it if needed.
 */
export function usePainter(key: () => unknown[], draw: (s: Surface) => void): { ref: (el: HTMLCanvasElement | null) => void; paint: () => void } {
  const el = useRef<HTMLCanvasElement | null>(null);
  const last = useRef<unknown[]>([]);
  const latest = useRef({ key, draw });
  useEffect(() => {
    latest.current = { key, draw };
  });
  const paint = useCallback(() => {
    const c = el.current;
    if (!c) return;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (w === 0 || h === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const k = [w, h, dpr, ...latest.current.key()];
    if (k.length === last.current.length && k.every((v, i) => Object.is(v, last.current[i]))) return;
    last.current = k;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    latest.current.draw({ g, w, h });
  }, []);
  const ref = useCallback((node: HTMLCanvasElement | null) => {
    el.current = node;
    if (node) FONT = getComputedStyle(node).fontFamily;
    last.current = [];
  }, []);
  return { ref, paint };
}

/** A canvas repainted from the shared frame loop, outside React. */
export function useCanvas(key: () => unknown[], draw: (s: Surface) => void): (el: HTMLCanvasElement | null) => void {
  const { ref, paint } = usePainter(key, draw);
  useFrameLoop(paint);
  return ref;
}

/** Round up to 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}
