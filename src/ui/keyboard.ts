import { useEffect, useRef } from 'react';
import { useLab } from '../state/store.ts';
import { frameSelection, frameSlice, orbit, zoom } from './camera.ts';

/** Global shortcuts. Controls that use a key themselves keep it. */
export function useKeyboard(onFind: () => void): void {
  const find = useRef(onFind);
  useEffect(() => {
    find.current = onFind;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      // A modal can temporarily lose its focused child during an async donor
      // switch. Its native Escape action must not also dismiss the lab panel.
      if (document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement;
      const typing = el instanceof HTMLInputElement && el.type !== 'range' && el.type !== 'checkbox';
      const operable = el.closest?.('button, input, summary, a, [role="slider"], [role="dialog"]') ?? null;
      const s = useLab.getState();
      if (s.status !== 'ready' || typing) return;
      const by = e.shiftKey ? 100 : 10;
      switch (e.key) {
        case ' ':
          if (operable) return;
          s.toggle();
          break;
        case '.':
        case '>':
          s.step(e.shiftKey ? 10 : 1);
          break;
        case 'r':
        case 'R':
          s.reset();
          break;
        case '/':
          find.current();
          break;
        case 'f':
        case 'F':
          frameSelection();
          break;
        case '0':
          frameSlice();
          break;
        case 'Escape':
          if (s.panel !== 'none') s.setPanel('none');
          else s.select(null);
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
          if (operable || !s.playback) return;
          s.seek(Math.round(s.playback.view) + (e.key === 'ArrowLeft' ? -by : by));
          break;
        case '+':
        case '=':
          zoom(0.8);
          break;
        case '-':
          zoom(1.25);
          break;
        case '[':
          orbit(-15, 0);
          break;
        case ']':
          orbit(15, 0);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, []);
}
