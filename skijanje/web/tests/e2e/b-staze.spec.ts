import { drive, expect, note, open, pisteAim, shot, snap, test } from './pomoc';

const PISTES = [
  { n: 'W04', id: 'medvjeda', name: 'Zelena staza', max: 13, carve: false, cond: 'day', limit: 900 },
  { n: 'W05', id: 'smrekova', name: 'Plava staza', max: 15, carve: true, cond: 'sunset', limit: 600 },
  { n: 'W06', id: 'orlov', name: 'Crvena staza', max: 17, carve: true, cond: 'day', limit: 600 },
  { n: 'W07', id: 'zlijeb', name: 'Crna staza s grbama i ledom', max: 13, carve: false, cond: 'day', limit: 600 },
  { n: 'W08', id: 'livada', name: 'Vježbalište', max: 9, carve: false, cond: 'snow', limit: 300 },
];

for (const p of PISTES) {
  test(`${p.n} ${p.name} od vrha do dna, tipkovnicom`, async ({ page }) => {
    test.setTimeout((p.limit + 120) * 1000);
    await page.setViewportSize({ width: 960, height: 540 });
    await open(page, { conditions: p.cond });
    await page.evaluate((id) => window.bijeliRub?.startFree(id), p.id);
    const first = await snap(page);
    let n = 0;
    const run = await drive(page, await pisteAim(page, p.id), {
      limit: p.limit, maxSpeed: p.max, carve: p.carve,
      tick: async () => { n += 1; if (n === 60) await shot(page, `${p.n}-${p.id}`); },
    });
    const last = run.path[run.path.length - 1];
    const top = Math.max(...run.path.map((s) => s.speed));
    const onPiste = run.path.filter((s) => s.piste !== null).length / run.path.length;
    note(`spust ${(first.y - (last?.y ?? 0)).toFixed(0)} m, najveća brzina ${(top * 3.6).toFixed(0)} km/h, na stazi ${(onPiste * 100).toFixed(0)} % vremena, padova ${run.falls}, najdublje pod snijegom ${(run.below * 100).toFixed(1)} cm`);
    const line = await page.evaluate((id) => window.bijeliRub?.mountain.pistes.find((q) => q.id === id)?.line.at(-1) ?? null, p.id);
    expect(line).not.toBeNull();
    expect(Math.hypot((line?.[0] ?? 0) - (last?.x ?? 0), (line?.[1] ?? 0) - (last?.z ?? 0))).toBeLessThan(90);
    expect(run.below).toBeGreaterThan(-0.05);
    expect(onPiste).toBeGreaterThan(0.8);
  });
}

test('W09 Dubok snijeg izvan staze sporiji je od uređene', async ({ page }) => {
  await open(page);
  const speeds: number[] = [];
  for (const [x, z] of await page.evaluate(() => {
    const g = window.bijeliRub;
    const a = g?.mountain.pistes.find((q) => q.id === 'orlov')?.line[20];
    if (!a) return [];
    return [[a[0], a[1]], [a[0] + a[2] / 2 + 14, a[1]]] as [number, number][];
  })) {
    await page.evaluate(([px, pz]) => { window.bijeliRub?.startFree('orlov'); window.bijeliRub?.teleport(px, pz, Math.PI, 8); }, [x, z] as const);
    await page.waitForTimeout(3500);
    speeds.push((await snap(page)).speed);
  }
  await shot(page, 'W09-dubok-snijeg');
  note(`brzina nakon 3,5 s: uređeno ${(speeds[0] ?? 0).toFixed(1)} m/s, dubok snijeg ${(speeds[1] ?? 0).toFixed(1)} m/s`);
  expect(speeds[1] ?? 99).toBeLessThan((speeds[0] ?? 0) * 0.9);
});
