import { expect, litShare, open, overlap, read, test, type Box } from './lab.ts';

test('fits a phone, with every control in reach', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(await litShare(page, { x: 0, y: 120, width: 390, height: 420 })).toBeGreaterThan(0.08);
  // Finger-sized targets for everything that is on screen.
  for (const b of await page.getByRole('button').all()) {
    if (!(await b.isVisible())) continue;
    const box = (await b.boundingBox())!;
    expect(Math.max(box.height, box.width), await b.innerText()).toBeGreaterThanOrEqual(40);
  }
  const box = async (s: string): Promise<Box> => (await page.locator(s).boundingBox())!;
  expect(overlap(await box('.identity'), await box('.menu'))).toBeLessThanOrEqual(0);
});

test('chooses and runs an experiment from the sheet', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Experiment' }).tap();
  await page.getByRole('tab', { name: 'Inhibition' }).tap();
  await expect(page.getByRole('heading', { name: 'What does inhibition hold in check?' })).toBeVisible();
  await read(page, ({ store }) => store.getState().setSpeed(500));
  await page.getByRole('button', { name: 'Run experiment' }).tap();
  await expect(page.getByText(/With inhibition at 25%, excitatory cells fired at/)).toBeVisible();
  // The scene stays visible above the sheet.
  const sheet = (await page.locator('.setup').boundingBox())!;
  expect(sheet.y).toBeGreaterThan(200);
});

test('keeps a selected cell visible above the inspector sheet', async ({ page }) => {
  await open(page);
  await read(page, ({ store }) => {
    const s = store.getState();
    s.select({ kind: 'cell', id: s.assets!.circuit.cells.find((c) => c.label === 'L5E-14')!.id });
  });
  await expect(page.getByRole('heading', { name: 'L5E-14' })).toBeVisible();
  const spot = (): Promise<{ x: number; y: number }> =>
    page.evaluate(() => {
      const { store, viewport } = (window as never as { neurograph: never }).neurograph as {
        store: { getState(): { selection: { id: number }; assets: { circuit: { cells: { soma: { x: number; y: number; z: number } }[] } } } };
        viewport: { camera: { matrixWorldInverse: { elements: number[] }; projectionMatrix: { elements: number[] } } };
      };
      const s = store.getState();
      const { soma } = s.assets.circuit.cells[s.selection.id];
      const mul = (e: number[], [x, y, z, w]: number[]) => [0, 1, 2, 3].map((r) => e[r] * x + e[r + 4] * y + e[r + 8] * z + e[r + 12] * w);
      const p = mul(viewport.camera.projectionMatrix.elements, mul(viewport.camera.matrixWorldInverse.elements, [soma.x, soma.y, soma.z, 1]));
      return { x: ((p[0] / p[3]) * 0.5 + 0.5) * innerWidth, y: (0.5 - (p[1] / p[3]) * 0.5) * innerHeight };
    });
  const sheet = (await page.locator('.side').boundingBox())!;
  await expect.poll(async () => (await spot()).y).toBeLessThan(sheet.y - 20);
  const at = await spot();
  expect(at.y).toBeGreaterThan(66);
  expect(at.x).toBeGreaterThan(20);
  expect(at.x).toBeLessThan(370);
});

test('works on a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page);
  expect(await litShare(page, { x: 270, y: 60, width: 320, height: 150 })).toBeGreaterThan(0.08);
  await page.getByRole('button', { name: 'Experiment' }).tap();
  const sheet = (await page.locator('.setup').boundingBox())!;
  expect(sheet.x).toBeGreaterThan(400);
  // The slice moves over to the part of the screen that is still free.
  await expect.poll(() => litShare(page, { x: 100, y: 60, width: 300, height: 150 })).toBeGreaterThan(0.08);
});

test('held-out recordings fit a phone and keep all comparison controls reachable', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Model', exact: true }).tap();
  await page.getByRole('button', { name: 'Inspect held-out traces' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Held-out responses' });
  const plot = dialog.getByRole('img', { name: /Baseline-relative voltage/ });
  await expect(plot).toBeVisible();
  await dialog.getByRole('button', { name: '250 ms' }).tap();
  await expect(plot).toHaveAccessibleName(/from 124 to 374 ms/);
  await expect(dialog.getByRole('slider', { name: 'Inspect time bin' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Wide LTS', exact: true }).tap();
  await expect(dialog.getByRole('combobox', { name: 'Prediction' })).toHaveValue('wide');
  await dialog.getByRole('button', { name: 'Model losses' }).tap();
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.getByRole('button', { name: 'Close held-out responses' }).tap();
  await expect(dialog).toHaveCount(0);
});

test('five-digit time and spike controls fit the smallest phone after a long free run', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await read(page, ({ store }) => {
    store.getState().openExperiment(null);
    const s = store.getState();
    s.playback!.skipTo(100010);
    s.sync();
    s.seek(100010);
  });
  await expect(page.locator('.clock-time')).toHaveText('10001.0');
  await expect(page.getByRole('button', { name: 'Next spike' })).toBeInViewport({ ratio: 1 });
  const bar = page.locator('.dock-bar');
  expect(await bar.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const back = page.getByRole('button', { name: 'Previous spike' });
  const next = page.getByRole('button', { name: 'Next spike' });
  const last = await read(page, ({ store }) => store.getState().session!.rec.spikeStep.at(-1));
  await back.tap();
  // The simulation head can be later than the final event. The first tap
  // reaches that event, so only the second tap leaves a later spike to visit.
  expect(await read(page, ({ store }) => store.getState().playback!.view)).toBe(last);
  await expect(next).toBeDisabled();
  await back.tap();
  await expect(next).toBeEnabled();
  await next.tap();
  expect(await read(page, ({ store }) => store.getState().playback!.view)).toBe(last);
});
