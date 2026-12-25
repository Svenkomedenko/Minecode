import { B } from '../../src/shared';
import { expect, test, type Igra, type Tocka } from './igra';

const visina = async (igra: Igra): Promise<number> => (await igra.stanje()).pos.y;

test('kretanje, skok i pogled stvarnim unosom', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  const pod = await igra.ravnica(9, B.PLANKS);
  await page.evaluate(() => { window.minecodeTest!.session()!.player.yaw = 0; });
  await expect.poll(async () => (await igra.stanje()).onGround).toBe(true);
  const start = await igra.stanje();

  if (igra.mobitel) {
    const palica: Tocka = { x: 150, y: 260 };
    const pogled: Tocka = { x: 520, y: 180 };
    // Palac na palici, drugi prst na pogledu i treći na skoku: sve mora raditi istodobno.
    await igra.prst(1, palica);
    await igra.prst(1, { x: palica.x, y: palica.y - 36 });
    await expect.poll(async () => (await igra.stanje()).pos.z).toBeLessThan(start.pos.z - 1);
    await igra.prst(2, pogled);
    await igra.prst(2, { x: pogled.x - 60, y: pogled.y });
    await igra.prst(2, { x: pogled.x - 120, y: pogled.y - 20 });
    await expect.poll(async () => (await igra.stanje()).yaw).toBeGreaterThan(0.4);
    expect((await igra.stanje()).pitch).toBeGreaterThan(0.05);
    const prijeSkoka = await igra.stanje();
    await igra.drzi('jump');
    await expect.poll(() => visina(igra), { intervals: [20] }).toBeGreaterThan(pod.y + 1.5);
    await igra.pusti('jump');
    // Palica je i dalje držana, pa hod traje kroz skok i nakon okretanja.
    await expect.poll(async () => {
      const s = await igra.stanje();
      return Math.hypot(s.pos.x - prijeSkoka.pos.x, s.pos.z - prijeSkoka.pos.z);
    }).toBeGreaterThan(0.5);
    await igra.prst(2, null);
    await igra.prst(1, null);
  } else {
    await page.keyboard.down('KeyW');
    await expect.poll(async () => (await igra.stanje()).pos.z).toBeLessThan(start.pos.z - 1.5);
    await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyD');
    await expect.poll(async () => (await igra.stanje()).pos.x).toBeGreaterThan(start.pos.x + 1);
    await page.keyboard.up('KeyD');
    await igra.drzi('jump');
    await expect.poll(() => visina(igra), { intervals: [20] }).toBeGreaterThan(pod.y + 1.5);
    await igra.pusti('jump');
  }

  // Nakon otpuštanja igrač stane na tlu i ne klizi dalje.
  await igra.ubrzaj(1.5);
  const stao = await igra.stanje();
  expect(stao.onGround).toBe(true);
  expect(stao.pos.y).toBeCloseTo(pod.y + 1, 2);
  await igra.ubrzaj(1);
  const poslije = await igra.stanje();
  expect(Math.hypot(poslije.pos.x - stao.pos.x, poslije.pos.z - stao.pos.z)).toBeLessThan(0.02);
});

test('zid zaustavlja igrača, a dodir se sam penje na jedan blok', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  const pod = await igra.ravnica(9, B.PLANKS);
  await page.evaluate(({ x, y, z, stuba, zid }) => {
    const s = window.minecodeTest!.session()!;
    for (let dx = -9; dx <= 9; dx++) {
      s.world.setBlock(x + dx, y + 1, z - 2, stuba);
      for (let h = 1; h <= 4; h++) s.world.setBlock(x + dx, y + h, z - 5, zid);
    }
    s.player.yaw = 0;
    s.player.pitch = 0;
  }, { ...pod, stuba: B.STORMSTONE, zid: B.STORMSTONE });

  if (igra.mobitel) {
    await igra.prst(1, { x: 150, y: 280 });
    await igra.prst(1, { x: 150, y: 210 });
  } else {
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await igra.ubrzaj(1);
    // Na tipkovnici stepenica zaustavlja dok igrač ne skoči.
    expect((await igra.stanje()).pos.z).toBeGreaterThan(pod.z - 1);
    await page.keyboard.down('Space');
  }
  await igra.ubrzaj(3);
  const s = await igra.stanje();
  // Lice zida je na pod.z - 4, a pola širine igrača je 0.3.
  expect(s.pos.z).toBeGreaterThanOrEqual(pod.z - 4 + 0.29);
  expect(s.pos.z).toBeLessThan(pod.z - 3.5);
});

test('otvoren ranac zaustavlja igru i ne propušta dodire do svijeta', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  await igra.ravnica(6, B.PLANKS);
  await igra.uMjesto(0, B.STORMSTONE, 10);
  await igra.otvoriRanac();
  const prije = await igra.stanje();
  if (igra.mobitel) {
    await igra.prst(1, { x: 120, y: 300 });
    await igra.prst(1, { x: 120, y: 200 });
    await igra.prst(2, { x: 780, y: 240 });
    await igra.okviri(10);
    await igra.prst(2, null);
    await igra.prst(1, null);
  } else {
    await page.keyboard.down('KeyW');
    await igra.okviri(10);
    await page.keyboard.up('KeyW');
  }
  const poslije = await igra.stanje();
  expect(poslije.pos).toEqual(prije.pos);
  expect(poslije.yaw).toBe(prije.yaw);
  expect(poslije.vrijeme).toBe(prije.vrijeme);
  await igra.zatvoriRanac();
  await expect.poll(async () => (await igra.stanje()).vrijeme).toBeGreaterThan(prije.vrijeme);
});
