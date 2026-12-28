/** Capture the actual production view, paused at 128 ms. Run after npm run build. */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import type { LabActions, LabState } from '../src/state/store.ts';

declare const window: { neurograph: { store: { getState(): LabState & LabActions } } };
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const server = spawn(process.execPath, ['scripts/serve.ts', '3219'], { stdio: ['ignore', 'pipe', 'inherit'] });
try {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('exit', () => reject(new Error('Server exited')));
    server.stdout.once('data', () => resolve());
  });
  const page = await browser.newPage({ viewport: { width: 1560, height: 1110 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://localhost:3219/');
  await page.locator('body[data-ready]').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const s = window.neurograph.store.getState();
    s.playback!.skipTo(1280);
    s.sync();
    s.select({ kind: 'population', pop: 5 });
  });
  async function capture(label: string, name: string) {
    const summary = page.getByText(label, { exact: true });
    await summary.click();
    await summary.evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(1800);
    const state = await page.evaluate(() => {
      const s = window.neurograph.store.getState();
      return { view: s.playback?.view, circuit: s.circuitSeed, noise: s.noiseSeed,
        digest: s.session!.test.fingerprint, experiment: s.experiment,
        overflow: document.querySelector('.side .scroller')!.scrollWidth - document.querySelector('.side .scroller')!.clientWidth };
    });
    console.log(name, state);
    if (errors.length || state.view !== 1280 || state.overflow > 1) throw Error('Invalid gallery state ' + errors.join(', '));
    await page.screenshot({ path: 'docs/screenshots/' + name + '.jpg', quality: 92 });
  }
  await capture('Population activity and wiring', 'population-map');
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'View' }).click();
  await capture('Optical section', 'section');
} finally {
  server.kill();
  await browser.close();
}
