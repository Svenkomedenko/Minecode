import { B, I } from '../../src/shared';
import { expect, test } from './igra';
import type { Blok } from './stranica';

test('od debla do kljunca i prvog olujnika', async ({ igra }) => {
  await igra.otvori();
  await igra.noviSvijet();

  while ((await igra.kolicina(B.TRUNK_WIND)) < 4) await igra.iskopaj(await igra.pronadi([B.TRUNK_WIND]));
  for (let i = 0; i < 12 && (await igra.kolicina(I.FIBER)) < 2; i++) await igra.iskopaj(await igra.pronadi([B.WINDGRASS, B.LEAF_WIND]));
  expect(await igra.kolicina(I.FIBER), 'vlakno iz trave i lišća').toBeGreaterThanOrEqual(2);
  await igra.dodaj(I.FIBER, 8);

  await igra.otvoriRanac();
  await igra.izradi('planks_wind', 2);
  await igra.izradi('handle');
  await igra.izradi('workstump');
  // Alat bez postaje nije dostupan ni kad ima sastojaka.
  await igra.pritisni(igra.id('recipe-pick_wood').locator('button').first());
  await expect(igra.id('recipe-pick_wood').getByTestId('craft-one')).toBeDisabled();
  await igra.zatvoriRanac();
  expect(await igra.kolicina(B.PLANKS)).toBe(5);

  const pod = await igra.ravnica(4, B.PLANKS);
  await igra.odaberi((await igra.stanje()).ranac.findIndex((s) => s?.item === B.WORKSTUMP));
  const panj: Blok = [pod.x, pod.y + 1, pod.z - 2];
  await igra.gledaj(panj[0] + 0.5, pod.y + 1, panj[2] + 0.5);
  await igra.sagradi(panj, B.WORKSTUMP);
  expect(await igra.kolicina(B.WORKSTUMP)).toBe(0);

  // Uporaba panja otvara izradu.
  await igra.gledaj(panj[0] + 0.5, panj[1] + 0.5, panj[2] + 0.5);
  await igra.okviri(2);
  await igra.drzi('build');
  await igra.pusti('build');
  await expect(igra.zaslon('inventory')).toBeAttached();
  await expect(igra.id('craft-status')).toContainText('Majstorski panj');
  await igra.izradi('pick_wood');
  await igra.zatvoriRanac();

  await igra.odaberi((await igra.stanje()).ranac.findIndex((s) => s?.item === I.PICK_WOOD));
  await igra.iskopaj(await igra.pronadi([B.STORMSTONE]));
  expect(await igra.kolicina(B.STORMSTONE)).toBe(1);
  expect((await igra.stanje()).ranac.find((s) => s?.item === I.PICK_WOOD)?.durability).toBe(59);
});

test('goloruk ne dobiva olujnik', async ({ igra }) => {
  await igra.otvori();
  await igra.noviSvijet();
  await igra.iskopaj(await igra.pronadi([B.STORMSTONE]));
  expect(await igra.kolicina(B.STORMSTONE)).toBe(0);
});

test('zatvoreno sklonište čuva igrača cijelu noć', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  const { x, y, z } = await igra.ravnica(5, B.MOSS_TEAL);
  await igra.uMjesto(2, B.PLANKS, 20);
  await igra.odaberi(2);
  const naTlo = async (bx: number, bz: number): Promise<void> => {
    for (const h of [1, 2]) {
      await igra.gledaj(bx + 0.5, y + h, bz + 0.5);
      await igra.sagradi([bx, y + h, bz], B.PLANKS);
    }
  };
  // Prvi zid dobiva treći red s privremene stepenice, da krov ima oslonac.
  await naTlo(x, z - 1);
  await igra.gledaj(x + 0.5, y + 1, z + 1.5);
  await igra.sagradi([x, y + 1, z + 1], B.PLANKS);
  await igra.premjesti(x + 0.5, y + 2, z + 1.5);
  await igra.gledaj(x + 0.5, y + 3, z - 0.5);
  await igra.sagradi([x, y + 3, z - 1], B.PLANKS);
  await igra.premjesti(x + 0.5, y + 1, z + 0.5);
  await igra.gledaj(x + 0.5, y + 2, z + 1.5);
  await igra.sagradi([x, y + 2, z + 1], B.PLANKS);
  await naTlo(x + 1, z);
  await naTlo(x - 1, z);
  await igra.gledaj(x + 0.5, y + 3.4, z);
  await igra.sagradi([x, y + 3, z], B.PLANKS);
  expect(await igra.kolicina(B.PLANKS)).toBe(10);

  await igra.namjestiSat(0.59);
  const noc = await page.evaluate(() => {
    const { systems, player } = window.minecodeTest!.session()!;
    const p = player.body.pos;
    let najblizi = Infinity;
    const mrak = window.pomoc!.dok(() => systems.clock.isNight, 30);
    const svanulo = window.pomoc!.dok(() => {
      for (const c of systems.creatures.list) if (c.hostile) najblizi = Math.min(najblizi, Math.hypot(c.body.pos.x - p.x, c.body.pos.z - p.z));
      return !systems.clock.isNight;
    }, 400);
    return { mrak, svanulo, najblizi };
  });
  expect(noc).toMatchObject({ mrak: true, svanulo: true });
  expect(noc.najblizi, 'neprijatelji su stigli do skloništa').toBeLessThan(20);
  const s = await igra.stanje();
  expect(s.dan).toBe(2);
  expect(s.mrtav).toBe(false);
  expect(s.zdravlje).toBe(100);
  expect([Math.floor(s.pos.x), Math.floor(s.pos.z)]).toEqual([x, z]);
  await expect(igra.id('hud-day')).toContainText('2. dan');

  await igra.gledaj(x + 0.5, y + 2.5, z - 0.5);
  await igra.okviri(2);
  await igra.iskopaj([x, y + 2, z - 1]);
});

test('noć na otvorenom je opasna, a smrt vraća igrača s rancem', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  await igra.ravnica(6, B.MOSS_TEAL);
  await igra.dodaj(B.PLANKS, 7);
  await igra.namjestiSat(0.59);
  // Igrač stoji na otvorenom i ne brani se.
  await page.evaluate(() => window.pomoc!.dok(() => window.minecodeTest!.session()!.systems.vitals.dead, 300));
  await expect(igra.zaslon('death')).toBeAttached();
  await expect(igra.id('death-cause')).toContainText('noćno biće');
  await igra.pritisni('btn-respawn');
  await expect(igra.zaslon('game')).toBeAttached();
  const s = await igra.stanje();
  expect(s).toMatchObject({ mrtav: false, zdravlje: 100 });
  expect(await igra.kolicina(B.PLANKS)).toBe(7);
});

test('neprijatelji izlaze na površinu već prve noći nakon cijelog dana', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  await igra.ravnica(6, B.MOSS_TEAL);
  const uzroci = await page.evaluate(() => {
    const t = window.minecodeTest!;
    const { systems } = t.session()!;
    const nadeni: string[] = [];
    const off = t.bus.on('player:damaged', (e) => nadeni.push(e.cause));
    window.pomoc!.dok(() => systems.clock.day > 1 || nadeni.length > 0, 720);
    off();
    return nadeni;
  });
  expect(uzroci).toContain('creature');
});

test('pad u prazninu je smrtonosan, a povratak vodi na čvrsto tlo', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  await page.evaluate(() => {
    const { world, player } = window.minecodeTest!.session()!;
    const { x, z } = player.body.pos;
    for (let r = 20; r < 60; r++)
      for (let a = 0; a < 32; a++) {
        const p = { x: Math.floor(x + Math.cos(a / 5) * r) + 0.5, y: 34, z: Math.floor(z + Math.sin(a / 5) * r) + 0.5 };
        if (!world.isLoaded(p.x, p.z) || world.surfaceY(Math.floor(p.x), Math.floor(p.z)) >= 0) continue;
        player.teleport(p);
        return;
      }
    throw new Error('Nema praznine u blizini.');
  });
  await expect(igra.zaslon('death')).toBeAttached({ timeout: 30_000 });
  await expect(igra.id('death-cause')).toContainText('oluja');
  await igra.pritisni('btn-respawn');
  await expect(igra.zaslon('game')).toBeAttached();
  await igra.ubrzaj(2);
  const s = await igra.stanje();
  expect(s).toMatchObject({ mrtav: false, onGround: true, zdravlje: 100 });
  expect(s.pos.y).toBeGreaterThan(10);
});

test('jelo iz ruke i iz ranca', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  await igra.ravnica(5, B.PLANKS);
  await page.evaluate(() => { (window.minecodeTest!.session()!.systems.vitals as { food: number }).food = 40; });
  await igra.uMjesto(3, I.BERRIES, 3);
  await igra.odaberi(3);
  await igra.drzi('build');
  await igra.pusti('build');
  await expect.poll(() => igra.kolicina(I.BERRIES)).toBe(2);
  expect((await igra.stanje()).sitost).toBeGreaterThan(48);

  await igra.otvoriRanac();
  await igra.pritisni('slot-3');
  await expect(igra.id('item-info')).toContainText('Oblačnice');
  await igra.pritisni('btn-eat');
  await expect.poll(() => igra.kolicina(I.BERRIES)).toBe(1);
  expect((await igra.stanje()).sitost).toBeGreaterThan(57);
});

test('taljenje, Srce svjetionika i oživljavanje otoka', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  const pod = await igra.ravnica(4, B.STONE_TILES);
  const ognjiste: Blok = [pod.x, pod.y + 1, pod.z - 2];
  await igra.postavi(ognjiste, B.HEARTH);
  for (const [predmet, n] of [[I.RAW_THUNDER, 4], [I.EMBER, 3], [B.GLASS_SAND, 5], [I.SPARK, 3]] as const) await igra.dodaj(predmet, n);
  await igra.gledaj(ognjiste[0] + 0.5, ognjiste[1] + 0.5, ognjiste[2] + 0.5);
  await igra.okviri(2);
  await igra.drzi('build');
  await igra.pusti('build');
  await expect(igra.id('craft-status')).toContainText('Olujno ognjište');
  await igra.izradi('thunder_bar', 2);
  await igra.izradi('skyglass');
  await igra.izradi('beacon_core');
  await igra.zatvoriRanac();
  expect(await igra.kolicina(I.BEACON_CORE)).toBe(1);

  const svjetionik = await page.evaluate(() => {
    const { world, player, systems } = window.minecodeTest!.session()!;
    const { x, z } = player.body.pos;
    const b = systems.beacons.nearestUnlit(x, z)!;
    player.teleport({ x: b.x + 0.5, y: 60, z: b.z + 3.5 });
    world.update(b.x, b.z);
    return [b.x, b.y, b.z] as const;
  });
  await expect.poll(() => igra.blok(svjetionik), { timeout: 30_000 }).toBe(B.BEACON_OFF);
  // Val dira i susjedne chunkove, pa moraju biti učitani prije brojanja.
  await expect.poll(() => page.evaluate(([x, , z]) => {
    const { world } = window.minecodeTest!.session()!;
    return [-40, 0, 40].every((dx) => [-40, 0, 40].every((dz) => world.isLoaded(x + dx, z + dz)));
  }, svjetionik), { timeout: 30_000 }).toBe(true);
  const mrtvo = (): Promise<number> => page.evaluate(([x, , z, id]) => window.pomoc!.nadi([id], x, z, 24)
    .filter((b) => (b[0] - x) ** 2 + (b[2] - z) ** 2 <= 23 ** 2).length, [...svjetionik, B.WITHERED] as const);
  expect(await mrtvo()).toBeGreaterThan(20);
  expect(await page.evaluate((b) => window.pomoc!.prilaz(...b), svjetionik)).toBe(true);
  await igra.drzi('build');
  await igra.pusti('build');
  await expect.poll(() => igra.blok(svjetionik)).toBe(B.BEACON_ON);
  expect(await igra.kolicina(I.BEACON_CORE)).toBe(0);
  await expect(igra.id('beacon-progress')).toHaveAttribute('data-lit', '1');
  await igra.ubrzaj(15);
  expect(await mrtvo()).toBe(0);
  expect((await igra.stanje()).upaljeno).toBe(1);
});
