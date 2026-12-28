import type { Page } from '@playwright/test';
import { drive, expect, note, open, shot, snap, test, type Snap, type Target } from './pomoc';

async function gateAim(page: Page, id: string): Promise<(s: Snap) => Target | null> {
  const race = await page.evaluate((r) => window.bijeliRub?.mountain.races.find((q) => q.id === r) ?? null, id);
  if (!race) throw new Error(`Nema utrke ${id}.`);
  return (s) => {
    if (s.race === 'finished' || s.race === 'disqualified') return null;
    const g = race.gates[s.nextGate];
    if (!g) return { x: race.finish.x, z: race.finish.z };
    // Prema unutarnjoj motki, ali s razmakom da skije prođu.
    const side = g.turn * g.width * 0.18;
    return { x: g.x + Math.cos(g.heading) * side, z: g.z - Math.sin(g.heading) * side };
  };
}

for (const [n, id, max, limit] of [['W14', 'slalom', 9, 260], ['W15', 'veleslalom', 13, 300], ['W16', 'spust', 20, 300]] as const) {
  test(`${n} Utrka „${id}“ protiv računalnih protivnika do cilja i ljestvice`, async ({ page }) => {
    test.setTimeout((limit + 150) * 1000);
    await page.setViewportSize({ width: 960, height: 540 });
    await open(page);
    await page.evaluate((r) => window.bijeliRub?.startRace(r, 'easy', false), id);
    const count = await snap(page);
    await shot(page, `${n}-${id}-start`);
    let n2 = 0;
    const run = await drive(page, await gateAim(page, id), { limit, maxSpeed: max, carve: true, tick: async () => { n2 += 1; if (n2 === 80) await shot(page, `${n}-${id}`); } });
    await expect.poll(async () => (await snap(page)).screen).toBe('results');
    const last = await snap(page);
    const result = await page.locator('.result-time').innerText();
    const rows = await page.locator('.board').first().locator('tr').count();
    await shot(page, `${n}-${id}-rezultat`);
    note(`vrijeme ${result.replace(/\s+/g, ' ')}, propuštenih vrata ${last.missed}, padova ${run.falls}, redaka na ljestvici ${rows}`);
    expect(count.race).toBe('countdown');
    expect(rows).toBeGreaterThan(3);
    expect(last.missed).toBeLessThan(12);
  });
}

test('W17 Rekord i duh prežive ponovno učitavanje, a duh se pojavi u utrci', async ({ page }) => {
  test.setTimeout(520_000);
  await page.setViewportSize({ width: 960, height: 540 });
  await open(page);
  await page.evaluate(() => window.bijeliRub?.startRace('slalom', 'easy', false));
  await drive(page, await gateAim(page, 'slalom'), { limit: 260, maxSpeed: 9, carve: true });
  await expect.poll(async () => (await snap(page)).screen).toBe('results');
  await page.reload();
  await page.waitForFunction(() => window.bijeliRub !== undefined);
  const best = await page.evaluate(() => window.bijeliRub?.records()['slalom']?.time ?? null);
  await page.evaluate(() => window.bijeliRub?.startRace('slalom', 'easy', true));
  await page.waitForTimeout(9000);
  const ghost = await page.evaluate(() => window.bijeliRub?.debug.race?.snapshot.ghost?.pos ?? null);
  await shot(page, 'W17-duh');
  note(`spremljeni rekord ${best?.toFixed(2) ?? 'nema'} s; duh ${ghost ? 'vozi' : 'nedostaje'}`);
  expect(best).not.toBeNull();
  expect(ghost).not.toBeNull();
});

test('W18 Promašena vrata nose kaznu, a ponovni start radi', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.bijeliRub?.startRace('veleslalom', 'easy', false));
  await expect.poll(async () => (await snap(page)).race, { timeout: 60_000 }).toBe('running');
  await page.evaluate(() => {
    const g = window.bijeliRub;
    const gate = g?.mountain.races.find((r) => r.id === 'veleslalom')?.gates[3];
    if (g && gate) g.teleport(gate.x + 14, gate.z - 14, Math.PI, 9);
  });
  await expect.poll(async () => (await snap(page)).missed, { timeout: 60_000 }).toBeGreaterThan(0);
  const s = await snap(page);
  await shot(page, 'W18-promasena-vrata');
  await page.keyboard.press('KeyR');
  await expect.poll(async () => (await snap(page)).race).toBe('countdown');
  note(`propušteno ${s.missed}, nakon ponovnog starta odbrojavanje`);
  expect((await snap(page)).missed).toBe(0);
});
