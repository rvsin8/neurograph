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
 await dialog.getByRole('combobox',{name:'Evidence donor'}).selectOption('476487153');
 await expect(dialog).toContainText('Donor-level point estimates');
 await dialog.getByRole('button',{name:'Close evidence console'}).click();
 await expect(dialog).not.toBeVisible();
 await expect(launch).toBeFocused();
});
