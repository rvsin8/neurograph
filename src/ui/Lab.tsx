'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { DETAIL } from '../render/geometry/assets.ts';
import { startClock } from '../state/clock.ts';
import { useLab } from '../state/store.ts';
import { viewport } from '../render/viewport.ts';

const World = dynamic(() => import('../render/World.tsx'), { ssr: false });
const INSETS = { top: 20, right: 0, bottom: 150, left: 0 };

export function Lab() {
  const seed = useLab((s) => s.circuitSeed);
  useEffect(() => {
    const worker = new Worker(new URL('../render/worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => useLab.getState().receive(e.data);
    worker.onerror = (e) => useLab.getState().fail(e.message);
    worker.postMessage({ seed, detail: DETAIL.high });
    return () => worker.terminate();
  }, [seed]);
  useEffect(() => startClock(), []);
  useEffect(() => {
    (window as unknown as { neurograph: unknown }).neurograph = { store: useLab, viewport };
  }, []);
  return <World insets={INSETS} onReady={() => document.body.setAttribute('data-ready', '1')} />;
}
