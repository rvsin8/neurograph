import { expect, open, test } from './lab.ts';

test('evidence console fits and scrolls on a phone viewport',async({page})=>{
 await open(page);
 await page.getByRole('button',{name:'Model',exact:true}).click();
 const launch=page.getByRole('button',{name:/Open evidence console/});
 await launch.click();
 const dialog=page.getByRole('dialog',{name:'When accuracy is misleading.'});
 await expect(dialog).toBeVisible();
 expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await dialog.getByRole('combobox',{name:'Evidence metric'}).selectOption('f1Active');
 await expect(dialog).toContainText('33 recorded-active commands · 15 donors');
 await dialog.getByRole('combobox',{name:'Evidence donor'}).selectOption('476487153');
 await expect(dialog).toContainText('Donor-level point estimates');
 await expect(dialog).toContainText('0 recorded-active commands · 0 donors');
 await expect(dialog.getByLabel('Active-event F1').locator('output[aria-label="Not estimated"]')).toHaveCount(4);
 await expect(dialog.locator('.ev-counts strong')).toHaveText(['0','6']);
 await expect(dialog).toContainText('Fitted LIF produced extra events.');
 await dialog.getByRole('button',{name:'Close evidence console'}).click();
 await expect(dialog).not.toBeVisible();
 await expect(launch).toBeFocused();
});
