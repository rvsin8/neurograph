import { expect, open, read, test } from './lab.ts';

test('evidence console shows frozen estimates, donor data and restores focus without touching the circuit',async({page})=>{
 await open(page);
 const fingerprint=await read(page,({store})=>store.getState().session!.test.fingerprint);
 await page.getByRole('button',{name:'Model',exact:true}).click();
 const launch=page.getByRole('button',{name:/Open evidence console/});
 await launch.click();
 const dialog=page.getByRole('dialog',{name:'When accuracy is misleading.'});
 await expect(dialog).toBeVisible();
 await expect(dialog).toContainText('STOP');
 await expect(dialog).toContainText('919');
 await expect(dialog).toContainText('54');
 await expect(dialog).toContainText('11.07');
 await dialog.getByRole('combobox',{name:'Evidence metric'}).selectOption('rateMAE');
 await expect(dialog).toContainText('14.14');
 await dialog.getByRole('combobox',{name:'Evidence donor'}).selectOption('322489543');
 await expect(dialog).toContainText('Count difference: 7');
 await expect(dialog.getByRole('img',{name:/Recorded and fitted LIF event timestamps/})).toBeVisible();
 await dialog.getByText('Exact values and confidence intervals').click();
 await expect(dialog.getByRole('table')).toContainText('Not estimated');
 await page.keyboard.press('Escape');
 await expect(dialog).not.toBeVisible();
 await expect(launch).toBeFocused();
 expect(await read(page,({store})=>store.getState().session!.test.fingerprint)).toBe(fingerprint);
 await expect(page.getByRole('button',{name:'Inspect held-out traces'})).toBeVisible();
});
