import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

type WindowScore = { actual: number; arms: Record<string, { count: number }> };
const study: { rows: WindowScore[] } = JSON.parse(
  readFileSync(new URL('../../research/transfer/result.json', import.meta.url), 'utf8'),
);

for (const width of [390, 1440]) {
  test('Noise 2 paired viewer at width ' + width, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/transfer.html');
    await expect(page.locator('#mouse option')).toHaveCount(8);
    for (let i = 0; i < 8; i++) {
      await page.locator('#mouse').selectOption(String(i));
      const a = study.rows[i * 2], b = study.rows[i * 2 + 1];
      for (const [arm, metrics] of Object.entries(a.arms)) {
        await page.locator('#arm').selectOption(arm);
        await expect(page.locator('#events svg')).toHaveCount(3);
        await expect(page.locator('#events strong')).toHaveText(
          [a.actual, b.actual, metrics.count].map(n => n + ' spikes'));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
    }
    expect(errors).toEqual([]);
  });
}
