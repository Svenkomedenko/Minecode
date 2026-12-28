import { expect, note, open, shot, snap, test } from './pomoc';

test('W31 Mobitel (vodoravno): dodirni gumbi, veličina meta i skretanje prstom', async ({ page }) => {
  await open(page);
  await page.locator('.menu-item').first().tap();
  await shot(page, 'W31-mobitel-izbornik');
  await page.evaluate(() => { const g = window.bijeliRub; const a = g?.mountain.pistes.find((q) => q.id === 'orlov')?.line[30]; if (g && a) { g.startFree('orlov'); g.teleport(a[0], a[1], Math.PI, 9); } });
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#sucelje button')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0 && (r.width < 43.5 || r.height < 43.5)).length);
  const size = page.viewportSize() ?? { width: 863, height: 360 };
  const cdp = await page.context().newCDPSession(page);
  const x = size.width * 0.2; const y = size.height * 0.65;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 70, y }] });
  await page.waitForTimeout(1500);
  const steer = await page.evaluate(() => window.bijeliRub?.debug.intent.steer ?? 0);
  await shot(page, 'W31-mobitel');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const s = await snap(page);
  note(`skretanje prstom ${steer.toFixed(2)}, premalih meta ${small}, brzina ${s.speed.toFixed(1)} m/s`);
  expect(steer).toBeGreaterThan(0.4);
  expect(small).toBe(0);
});

test('W32 Mobitel 640x320: izbornici stanu na zaslon', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 320 });
  await open(page);
  const bad: string[] = [];
  for (const id of ['free', 'races', 'settings', 'help', 'pause']) {
    await page.evaluate((s) => window.bijeliRub?.showScreen(s), id as 'free');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (wide) bad.push(id);
    if (id === 'races') await shot(page, 'W32-640x320');
  }
  note(`zasloni s vodoravnim prelijevanjem: ${bad.length ? bad.join(', ') : 'nijedan'}`);
  expect(bad).toEqual([]);
});
