import { readFileSync } from 'node:fs';
import { expect, open, read, test } from './lab.ts';

test('spike navigation and the five millisecond counter agree with the recording', async ({ page }) => {
  await open(page);
  const previous = page.getByRole('button', { name: 'Previous spike' });
  const next = page.getByRole('button', { name: 'Next spike' });
  await expect(previous).toBeDisabled();
  await expect(next).toBeDisabled();
  await read(page, ({ store }) => store.getState().setSpeed(1000));
  await page.getByRole('button', { name: 'Run experiment' }).click();
  await expect(page.locator('.clock-time')).toHaveText('260.0');
  const events = await read(page, ({ store }) => {
    const { session, seek } = store.getState();
    const { rec, circuit } = session!;
    seek(1200);
    return rec.spikeStep.map((t, k) => ({ t, sign: circuit.cells[rec.spikeCell[k]].sign, cell: circuit.cells[rec.spikeCell[k]].label }));
  });
  // The published screen captures carry a complete event list from a separate Node run.
  const reference = readFileSync(new URL('../../docs/interface/evoked.csv', import.meta.url), 'utf8');
  const rows = events.map(e => [e.t, (e.t / 10).toFixed(1), e.cell, e.sign > 0 ? 'E' : 'I'].join(','));
  expect(['step,ms,cell,sign', ...rows].join('\n')).toBe(reference.trimEnd());
  const times = [...new Set(events.map(e => e.t))];
  const index = times.findIndex(t => t > 1200);
  expect(index).toBeGreaterThan(0);
  for (const [button, step] of [[next, times[index]], [previous, times[index-1]]] as const) {
    await button.click();
    const state = await read(page, ({ store }) => {
      const { session, playback, playing } = store.getState();
      return [playback!.view, session!.head, session!.rec.spikeStep.length, playing];
    });
    expect(state).toEqual([step, 2600, events.length, false]);
    // Independent linear scan, not the binary-search routine in the UI. DT is 0.1 ms.
    const local = events.filter(e => e.t > step - 50 && e.t <= step);
    const e = local.filter(ev => ev.sign > 0).length;
    await expect(page.locator('.spike-window strong span')).toHaveText(['E ' + e, 'I ' + (local.length - e)]);
  }
  await read(page, ({ store }) => store.getState().seek(2600));
  await expect(next).toBeDisabled();
  await read(page, ({ store }) => store.getState().seek(0));
  await expect(previous).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await next.click();
  expect(await read(page, ({ store }) => store.getState().playback!.view)).toBe(times[0]);
});

test('pulse preview follows input settings and leaves the clock at zero', async ({ page }) => {
  await open(page);
  const preview = page.getByRole('figure', { name: 'Planned current step' }).getByRole('img');
  await expect(preview).toHaveAccessibleName('320 pA from 100 to 115 ms');
  await page.getByRole('slider', { name: 'Current', exact: true }).press('ArrowRight');
  await page.getByRole('slider', { name: 'Duration', exact: true }).press('ArrowLeft');
  await expect(preview).toHaveAccessibleName('340 pA from 100 to 114 ms');
  expect(await read(page, ({ store }) => store.getState().session!.head)).toBe(0);
});
