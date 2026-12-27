import { STILL } from './media.ts';

/** Scrolls the panel just far enough to show the whole of a block. */
export function reveal(block: Element | null): void {
  block?.scrollIntoView({ block: 'nearest', behavior: matchMedia(STILL).matches ? 'auto' : 'smooth' });
}
