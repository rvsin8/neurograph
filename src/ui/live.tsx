'use client';

import { useRef, useState } from 'react';
import { useFrameLoop } from '../state/clock.ts';

/** Text that follows the simulation without re-rendering React. */
export function Live({ read, every = 60, className }: { read: () => string; every?: number; className?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  useFrameLoop((now) => {
    if (!el.current || now - last.current < every) return;
    last.current = now;
    const text = read();
    if (el.current.textContent !== text) el.current.textContent = text;
  });
  return <span ref={el} className={className} />;
}

/** A derived value, recomputed at most every `every` ms and only rendered when it changes. */
export function useSampled<T>(read: () => T, every: number, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  const last = useRef({ at: -Infinity, key: '' });
  useFrameLoop((now) => {
    if (now - last.current.at < every) return;
    last.current.at = now;
    const v = read();
    const key = JSON.stringify(v);
    if (key === last.current.key) return;
    last.current.key = key;
    setValue(v);
  });
  return value;
}
