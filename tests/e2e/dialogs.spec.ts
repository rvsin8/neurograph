import { expect, open, test } from './lab.ts';

test('cell finder keeps keyboard focus, reaches every match and restores the opener', async ({ page }) => {
  await open(page);
  const trigger = page.getByRole('button', { name: 'Find a cell', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Find a cell or population' });
  const search = dialog.getByRole('combobox');
  await expect(search).toBeFocused();
  expect(await dialog.evaluate(el => el.matches(':modal'))).toBe(true);
  await search.fill('inhibitory layer 5');
  const matches = dialog.getByRole('option');
  // Two populations and nine cells, excluding identifiers from other layers ending in 05.
  await expect(matches).toHaveCount(11);
  for (let i = 1; i < 11; i++) await search.press('ArrowDown');
  await expect(matches.last()).toHaveAttribute('aria-selected', 'true');
  await expect(matches.last()).toBeInViewport();
  await expect(search).toBeFocused();

  await search.fill('no-such-cell');
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(dialog.getByRole('status')).toHaveText('0 matches');
  await expect(search).not.toHaveAttribute('aria-activedescendant');
  await dialog.getByRole('button', { name: 'Clear' }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await search.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Close cell finder' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('phone evidence controls navigate to the visible section below the sticky header', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('button', { name: /Open evidence console/ }).click();
  const dialog = page.getByRole('dialog', { name: 'When accuracy is misleading.' });
  const nav = dialog.getByRole('navigation', { name: 'Evidence sections' });
  await nav.getByRole('button', { name: 'Spikes' }).click();
  const heading = dialog.getByRole('heading', { name: 'Recorded and predicted spikes' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  const bar = (await nav.boundingBox())!;
  expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
});
