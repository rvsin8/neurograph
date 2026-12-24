import { expect, test as base, type Page } from '@playwright/test';
import type { LabActions, LabState } from '../../src/state/store.ts';

type Store = { getState(): LabState & LabActions };
interface Handle {
  store: Store;
  viewport: { scale: number; drawn: number; controls: { distance: number; azimuthAngle: number; polarAngle: number } | null; camera: { position: { x: number; y: number; z: number } } | null };
}

/** The live application state, for checking that a control reached the model. */
export function read<T>(page: Page, f: (h: Handle) => T): Promise<T> {
  return page.evaluate(`(${f.toString()})(window.neurograph)`) as Promise<T>;
}

export async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await page.locator('body[data-ready]').waitFor({ state: 'attached', timeout: 45_000 });
}

/** Any console error, failed request or uncaught exception fails the test. */
export const test = base.extend<{ quiet: void }>({
  quiet: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
      page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
      page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()}: ${r.url()}`));
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Share of the page's pixels that are clearly brighter than the background. */
export async function litShare(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number> {
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const g = canvas.getContext('2d')!;
    g.drawImage(image, 0, 0);
    const { data: px } = g.getImageData(0, 0, image.width, image.height);
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 130) lit++;
    return lit / (px.length / 4);
  }, png);
}

/** Overlap in px of two boxes; zero or less means they are apart. */
export function overlap(a: Box, b: Box): number {
  return Math.min(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
}
export type Box = { x: number; y: number; width: number; height: number };
