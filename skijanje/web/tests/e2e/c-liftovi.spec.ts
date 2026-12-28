import { expect, note, open, shot, snap, test } from './pomoc';

for (const [n, id, name, limit] of [['W10', 'vucnica', 'Vučnica', 220], ['W11', 'sjedeznica', 'Sjedežnica', 300], ['W12', 'gondola', 'Gondola', 400]] as const) {
  test(`${n} ${name}: doskijati, ukrcati se tipkom E, cijela vožnja i nastavak skijanja`, async ({ page }) => {
    test.setTimeout((limit + 180) * 1000);
    await page.setViewportSize({ width: 960, height: 540 });
    await open(page, { camera: 'first' });
    await page.evaluate((lift) => {
      const g = window.bijeliRub;
      const q = g?.mountain.lifts.find((l) => l.id === lift)?.queue;
      if (!g || !q) return;
      g.startFree('livada');
      g.teleport(q.x, q.z, q.heading, 0.5);
    }, id);
    await expect.poll(async () => page.evaluate(() => window.bijeliRub?.debug.hud.liftPrompt?.lift.id ?? null)).toBe(id);
    await page.keyboard.press('KeyE');
    await expect.poll(async () => (await snap(page)).ride, { timeout: 90_000 }).toBe('riding');
    const begin = Date.now();
    let low = Infinity;
    let half = false;
    for (;;) {
      const s = await snap(page);
      if (s.ride === 'none' || Date.now() - begin > limit * 1000) break;
      if (s.ride === 'riding') low = Math.min(low, s.y - s.ground);
      if (!half && s.progress > 0.4) { half = true; await shot(page, `${n}-${id}`); }
      await page.waitForTimeout(400);
    }
    const seconds = (Date.now() - begin) / 1000;
    const after = await snap(page);
    const exit = await page.evaluate((lift) => window.bijeliRub?.mountain.lifts.find((l) => l.id === lift)?.exit ?? null, id);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(4000);
    await page.keyboard.up('KeyW');
    const moved = await snap(page);
    note(`vožnja ${seconds.toFixed(0)} s, najmanja visina stopala nad snijegom ${low.toFixed(2)} m, nakon iskrcaja prešao ${Math.hypot(moved.x - after.x, moved.z - after.z).toFixed(1)} m u 4 s`);
    expect(after.ride).toBe('none');
    expect(Math.hypot(after.x - (exit?.x ?? 0), after.z - (exit?.z ?? 0))).toBeLessThan(25);
    expect(low).toBeGreaterThan(-0.05);
    expect(Math.hypot(moved.x - after.x, moved.z - after.z)).toBeGreaterThan(1.5);
  });
}

test('W13 Preskakanje vožnje i odustajanje povratkom u izbornik', async ({ page }) => {
  await open(page);
  const times: string[] = [];
  for (const id of ['vucnica', 'sjedeznica', 'gondola']) {
    await page.evaluate((lift) => {
      const g = window.bijeliRub;
      const q = g?.mountain.lifts.find((l) => l.id === lift)?.queue;
      if (g && q) { g.startFree('livada'); g.teleport(q.x, q.z, q.heading, 0); }
    }, id);
    await page.waitForTimeout(500);
    await page.keyboard.press('KeyE');
    await expect.poll(async () => (await snap(page)).ride, { timeout: 90_000 }).toBe('riding');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await snap(page)).ride).toBe('none');
    const s = await snap(page);
    times.push(`${id}: ${s.y.toFixed(0)} m`);
    expect(s.skierMode).toBe('ski');
  }
  await page.evaluate(() => window.bijeliRub?.toMenu());
  expect((await snap(page)).mode).toBe('menu');
  note(`visina nakon preskakanja: ${times.join(', ')}`);
  await shot(page, 'W13-preskakanje');
});
