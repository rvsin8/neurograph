import { expect, open, read, test } from './lab.ts';

test('without WebGL 2 the simulation, plots and experiments still work', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : (original as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof original;
  });
  await open(page);
  await expect(page.getByText(/This browser cannot draw the 3D view/)).toBeVisible();
  await read(page, ({ store }) => store.getState().setSpeed(500));
  await page.getByRole('button', { name: 'Run experiment' }).click();
  await expect(page.getByText(/Half of layer 4 had fired 11\.2\sms/)).toBeVisible({ timeout: 20_000 });
});

test('without half-float rendering it says so instead of showing a black scene', async ({ page }) => {
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function (this: WebGL2RenderingContext, name: string) {
      return name.startsWith('EXT_color_buffer') ? null : (original as (n: string) => unknown).call(this, name);
    } as typeof original;
  });
  await open(page);
  await expect(page.getByText(/This browser cannot draw the 3D view/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run experiment' })).toBeEnabled();
});

test('a lost graphics context keeps the recording and can be recovered', async ({ page }) => {
  await open(page);
  await read(page, ({ store }) => {
    store.getState().playback!.skipTo(1400);
    store.getState().sync();
  });
  const digest = await read(page, ({ store }) => store.getState().session!.test.fingerprint);
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas')!;
    canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(page.getByText(/The graphics driver dropped the 3D view/)).toBeVisible();
  await page.getByRole('button', { name: 'Reload the 3D view' }).click();
  await expect(page.locator('.stage[data-visible] canvas')).toBeVisible({ timeout: 20_000 });
  expect(await read(page, ({ store }) => [store.getState().session!.head, store.getState().session!.test.fingerprint])).toEqual([1400, digest]);
});

test('lowers the resolution when frames run long, unless a quality was asked for', async ({ page }) => {
  const scale = (): Promise<number> => read(page, ({ viewport }) => viewport.scale);
  /** Play for three seconds. Returns the average time per drawn frame, ms. */
  const play = async (query: string): Promise<number> => {
    await open(page, query);
    await read(page, ({ store }) => store.getState().run());
    const from = await read(page, ({ viewport }) => viewport.drawn);
    await page.waitForTimeout(3000);
    return 3000 / Math.max(1, (await read(page, ({ viewport }) => viewport.drawn)) - from);
  };
  const frame = await play('');
  test.skip(frame < 30, 'This machine draws fast enough even without a GPU.');
  await expect.poll(scale, { timeout: 25_000 }).toBeLessThan(1);
  await play('?quality=low');
  expect(await scale()).toBe(1);
});

test.describe('with motion allowed', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('the first experiment plays by itself and stops at its end', async ({ page }) => {
    await open(page);
    expect(await read(page, ({ store }) => store.getState().playing)).toBe(true);
    await read(page, ({ store }) => store.getState().setSpeed(300));
    await expect.poll(() => read(page, ({ store }) => [store.getState().playing, store.getState().playback!.time]), { timeout: 40_000 }).toEqual([false, 260]);
  });
});
