import { drive, expect, note, open, pisteAim, shot, snap, test } from './pomoc';

test('W19 Pad pri sudaru sa stablom i ustajanje tipkom T', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const g = window.bijeliRub;
    if (!g) return;
    g.startFree('smrekova');
    const t = g.findTree(0, 200);
    if (t) g.teleport(t.x, t.z - 14, Math.PI, 11);
  });
  await expect.poll(async () => (await snap(page)).skierMode, { timeout: 60_000 }).toBe('fallen');
  await page.waitForTimeout(400);
  await shot(page, 'W19-pad');
  const t0 = Date.now();
  await expect.poll(async () => { await page.keyboard.press('KeyT'); return (await snap(page)).skierMode; }, { timeout: 60_000 }).toBe('ski');
  const s = await snap(page);
  note(`ustajanje nakon ${((Date.now() - t0) / 1000).toFixed(1)} s, visina nad snijegom ${(s.y - s.ground).toFixed(3)} m`);
  expect(Math.abs(s.y - s.ground)).toBeLessThan(0.1);
});

test('W20 Skok preko skakaonice i doskok', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const g = window.bijeliRub;
    const k = [...(g?.mountain.kickers ?? [])].sort((a, b) => b.height - a.height)[0];
    if (!g || !k) return;
    g.startFree('park');
    g.teleport(k.x + Math.sin(k.heading) * (k.length + 12), k.z + Math.cos(k.heading) * (k.length + 12), k.heading, 12);
  });
  let air = 0; let taken = false; let fell = false; let landed = 0;
  // Prati se samo jedan skok i vožnja neposredno nakon doskoka; dalje skijaš bez naredbi vozi ravno u drveće.
  for (let i = 0; i < 80 && landed < 12; i++) {
    const s = await snap(page);
    if (air > 0.3 && s.skierMode !== 'air') landed += 1;
    if (s.skierMode === 'air' && s.airTime > 0.25 && !taken) { taken = true; await shot(page, 'W20-skok'); }
    air = Math.max(air, s.airTime);
    fell ||= s.skierMode === 'fallen';
    await page.waitForTimeout(60);
  }
  note(`najdulji let ${air.toFixed(2)} s, pad ${fell ? 'da' : 'ne'}`);
  expect(air).toBeGreaterThan(0.5);
  expect(fell).toBe(false);
});

test('W21 Zaustavljanje plugom i bočno kočenje', async ({ page }) => {
  await open(page);
  const out: string[] = [];
  for (const [name, keys] of [['plug', ['KeyS']], ['bočno kočenje', ['KeyQ', 'KeyD']]] as const) {
    await page.evaluate(() => {
      const g = window.bijeliRub;
      const p = g?.mountain.pistes.find((q) => q.id === 'smrekova')?.line;
      const a = p?.[40]; const b = p?.[42];
      if (!g || !a || !b) return;
      g.startFree('smrekova');
      g.teleport(a[0], a[1], Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])), 13);
    });
    const from = await snap(page);
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(900);
    if (name !== 'plug') await shot(page, 'W21-kocenje');
    await expect.poll(async () => (await snap(page)).speed, { timeout: 60_000 }).toBeLessThan(name === 'plug' ? 5 : 1.5);
    for (const k of keys) await page.keyboard.up(k);
    const to = await snap(page);
    out.push(`${name}: ${Math.hypot(to.x - from.x, to.z - from.z).toFixed(0)} m do ${to.speed.toFixed(1)} m/s`);
  }
  note(out.join('; '));
});

for (const [n, cond, name] of [['W22', 'day', 'sunčano'], ['W23', 'sunset', 'zalazak'], ['W24', 'night', 'noć pod reflektorima'], ['W25', 'snow', 'sniježenje']] as const) {
  test(`${n} Izgled i opterećenje prikaza: ${name}`, async ({ page }) => {
    await open(page, { conditions: cond, quality: 'high' }, true);
    await page.evaluate(() => {
      const g = window.bijeliRub;
      const p = g?.mountain.pistes.find((q) => q.id === 'smrekova')?.line;
      const a = p?.[70]; const b = p?.[72];
      if (!g || !a || !b) return;
      g.startFree('smrekova');
      g.teleport(a[0], a[1], Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])), 9);
    });
    await page.waitForTimeout(2500);
    await shot(page, `${n}-${cond}`);
    const st = await page.evaluate(() => ({ ...window.bijeliRub?.debug.stats }));
    note(`poziva crtanja ${st.drawCalls}, trokuta ${st.triangles}`);
    expect(st.drawCalls ?? 1e9).toBeLessThan(400);
    expect(st.triangles ?? 1e9).toBeLessThan(1_800_000);
  });
}

test('W26 Pogled iz prvog lica i promjena kamere tipkom C', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.bijeliRub?.startFree('orlov'));
  await page.keyboard.press('KeyC');
  await expect.poll(async () => page.evaluate(() => window.bijeliRub?.getSettings().camera)).toBe('first');
  await drive(page, await pisteAim(page, 'orlov'), { limit: 12, maxSpeed: 15, carve: true });
  await shot(page, 'W26-prvo-lice');
  note('kamera promijenjena i spremljena');
});

test('W27 Stanka zaustavlja simulaciju, nastavak je vraća', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { window.bijeliRub?.startFree('orlov'); });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await snap(page)).screen).toBe('pause');
  const a = await snap(page);
  await page.waitForTimeout(1500);
  const b = await snap(page);
  await shot(page, 'W27-stanka');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await snap(page)).screen).toBe('none');
  note(`pomak tijekom stanke ${Math.hypot(a.x - b.x, a.z - b.z).toFixed(4)} m`);
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBe(0);
});

test('W28 Gamepad: skretanje lijevom palicom i jaje desnim okidačem', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { id: 'Ispitni gamepad', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    Object.defineProperty(window, 'ispitniPad', { value: pad });
  });
  await open(page);
  await page.evaluate(() => {
    const g = window.bijeliRub;
    const a = g?.mountain.pistes.find((q) => q.id === 'orlov')?.line[30];
    if (g && a) { g.startFree('orlov'); g.teleport(a[0], a[1], Math.PI, 9); }
  });
  await page.evaluate(() => {
    const pad = (window as unknown as { ispitniPad: { axes: number[]; buttons: { pressed: boolean; value: number }[] } }).ispitniPad;
    pad.axes[0] = 0.8;
  });
  await page.waitForTimeout(1200);
  const turned = await page.evaluate(() => window.bijeliRub?.debug.intent.steer ?? 0);
  await page.evaluate(() => {
    const pad = (window as unknown as { ispitniPad: { axes: number[]; buttons: { pressed: boolean; value: number }[] } }).ispitniPad;
    pad.axes[0] = 0; const rt = pad.buttons[7]; if (rt) { rt.pressed = true; rt.value = 1; }
  });
  await page.waitForTimeout(1200);
  const tuck = (await snap(page)).tuck;
  await shot(page, 'W28-gamepad');
  note(`skretanje ${turned.toFixed(2)}, jaje ${tuck.toFixed(2)} (gamepad je simuliran)`);
  expect(turned).toBeGreaterThan(0.4);
  expect(tuck).toBeGreaterThan(0.6);
});

test('W29 Deset minuta neprekidne vožnje: memorija, greške i zaglavljivanje', async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 800, height: 450 });
  await open(page, { conditions: 'day' });
  const heap = (): Promise<number> => page.evaluate(() => (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576);
  const end = Date.now() + 600_000;
  let runs = 0; let falls = 0; let below = 0; let dist = 0; let firstHeap = 0;
  while (Date.now() < end) {
    const id = ['smrekova', 'orlov', 'zlijeb', 'medvjeda'][runs % 4] ?? 'smrekova';
    await page.evaluate((p) => window.bijeliRub?.startFree(p), id);
    const r = await drive(page, await pisteAim(page, id), { limit: Math.min(200, (end - Date.now()) / 1000), maxSpeed: 16, carve: true });
    for (let k = 1; k < r.path.length; k++) { const a = r.path[k - 1]; const b = r.path[k]; if (a && b) dist += Math.hypot(a.x - b.x, a.z - b.z); }
    falls += r.falls; below = Math.min(below, r.below); runs += 1;
    if (runs === 1) firstHeap = await heap();
  }
  const lastHeap = await heap();
  await shot(page, 'W29-deset-minuta');
  note(`vožnji ${runs}, prijeđeno ${(dist / 1000).toFixed(1)} km, padova ${falls}, memorija ${firstHeap.toFixed(0)} → ${lastHeap.toFixed(0)} MB, najdublje pod snijegom ${(below * 100).toFixed(1)} cm`);
  expect(lastHeap).toBeLessThan(firstHeap * 1.6 + 40);
  expect(below).toBeGreaterThan(-0.05);
  expect(dist).toBeGreaterThan(2500);
});

test('W30 Granica skijališta vraća igrača na stazu', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const g = window.bijeliRub;
    if (!g) return;
    g.startFree('smrekova');
    g.teleport(g.mountain.bounds.maxX + 20, 0, Math.PI, 0);
  });
  await expect.poll(async () => { const s = await snap(page); const p = await page.evaluate(() => window.bijeliRub?.mountain.bounds.maxX ?? 0); return s.x < p; }, { timeout: 90_000 }).toBe(true);
  await shot(page, 'W30-granica');
  note('vraćen unutar granica');
});
