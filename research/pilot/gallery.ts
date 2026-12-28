/** Exercise the static production export. No externally hosted assets or app state edits. */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const destination = process.argv[2] ?? 'research/pilot/evidence';
mkdirSync(destination, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const server = spawn(process.execPath, ['scripts/serve.ts', '3221'], { stdio: ['ignore', 'pipe', 'inherit'] });
try {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('exit', () => reject(new Error('Server exited')));
    server.stdout.once('data', () => resolve());
  });
  for (const [width, height] of [[1440, 980], [390, 844]]) {
    const page = await browser.newPage({
      viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600, isMobile: width < 600,
    });
    page.setDefaultTimeout(45000);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ': ' + r.url()); });
    await page.goto('http://localhost:3221/');
    await page.locator('body[data-ready]').waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Model', exact: true }).click();
    await page.getByRole('button', { name: 'Inspect held-out traces' }).click();
    const dialog = page.getByRole('dialog', { name: 'Held-out responses' });
    const chart = dialog.getByRole('img', { name: /Baseline-relative voltage/ });
    await chart.waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(1, 1);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const detail = await dialog.evaluate(d => ({
      overflow: d.scrollWidth - d.clientWidth, height: d.scrollHeight, viewport: d.clientHeight,
    }));
    console.log(width, detail, errors);
    await page.screenshot({ path: join(destination, `inspector-${width}.png`) });
    if (detail.overflow > 1 || errors.length) throw new Error('Invalid inspector layout');
    await page.close();
  }
} finally {
  server.kill();
  await browser.close();
}
