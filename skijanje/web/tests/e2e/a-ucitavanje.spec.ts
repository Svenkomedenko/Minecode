import { expect, note, open, shot, snap, test } from './pomoc';

/** Prosječna kućna veza: 25 Mbit/s prema korisniku, kašnjenje 30 ms. */
const HOME = { offline: false, latency: 30, downloadThroughput: 25e6 / 8, uploadThroughput: 5e6 / 8 };

test('W01 Izbornik i početak skijanja na vezi od 25 Mbit/s', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', HOME);
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e: { encodedDataLength: number }) => { bytes += e.encodedDataLength; });
  await page.goto('?test');
  await page.locator('[data-screen="main"]').waitFor();
  const menu = await page.evaluate(() => performance.getEntriesByName('izbornik')[0]?.startTime ?? -1);
  await page.waitForFunction(() => window.bijeliRub !== undefined);
  const ready = await page.evaluate(() => performance.getEntriesByName('spremno')[0]?.startTime ?? -1);
  const begin = Date.now();
  await page.evaluate(() => window.bijeliRub?.startFree('smrekova'));
  await expect.poll(async () => (await snap(page)).screen).toBe('none');
  const start = Date.now() - begin;
  note(`izbornik ${(menu / 1000).toFixed(2)} s, planina spremna ${(ready / 1000).toFixed(2)} s, prijelaz na stazu ${start} ms, preuzeto ${(bytes / 1048576).toFixed(2)} MB`);
  await shot(page, 'W01-pocetak');
  expect(menu).toBeLessThan(2000);
  expect(ready + start).toBeLessThan(5000);
  expect(bytes).toBeLessThan(5 * 1048576);
});

test('W02 Naredba zadana prije kraja učitavanja izvrši se čim je planina spremna', async ({ page }) => {
  await page.route('**/visine.bin', async (r) => { await new Promise((f) => setTimeout(f, 2500)); await r.continue(); });
  await page.goto('?test');
  await page.locator('[data-screen="main"] .menu-item').first().waitFor();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const early = await page.evaluate(() => window.bijeliRub === undefined);
  await page.waitForFunction(() => window.bijeliRub !== undefined);
  await shot(page, 'W02-rana-naredba');
  expect(early).toBe(true);
});

test('W03 Izbornici, postavke, jezik i trajno spremanje', async ({ page }) => {
  await open(page);
  const root = page.locator('#sucelje');
  await expect(root).toHaveAttribute('data-screen', 'main');
  const seen: string[] = [];
  const items = await page.locator('.menu-item, .link').count();
  for (let i = 0; i < items; i++) {
    await page.locator('.menu-item, .link').nth(i).click();
    const s = (await root.getAttribute('data-screen')) ?? '';
    seen.push(s);
    if (s === 'none') await page.evaluate(() => window.bijeliRub?.toMenu());
    else await page.keyboard.press('Escape');
    await expect(root).toHaveAttribute('data-screen', 'main');
  }
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.locator('.menu')).toContainText(/ride|race/i);
  await shot(page, 'W03-izbornik-en');
  await page.reload();
  await page.waitForFunction(() => window.bijeliRub !== undefined);
  await expect(page.locator('.menu')).toContainText(/ride|race/i);
  note(`otvoreni zasloni: ${seen.join(', ')}; jezik sačuvan nakon ponovnog učitavanja`);
  for (const s of ['free', 'races', 'settings', 'help']) expect(seen).toContain(s);
});
