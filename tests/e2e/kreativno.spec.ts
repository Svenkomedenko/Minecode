import { B } from '../../src/shared';
import { expect, test } from './igra';
import type { Blok } from './stranica';

test('kreativni način: paleta, postavljanje na rubovima, kopanje i let', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet({ nacin: 'creative' });
  const pod = await igra.ravnica(6, B.PLANKS);
  await igra.odaberi(1);
  await igra.otvoriRanac();
  await igra.pritisni('palette-skyglass');
  await expect(igra.id('palette-status')).toContainText('Nebesko staklo');
  await igra.zatvoriRanac();
  expect((await igra.stanje()).ranac[1]).toMatchObject({ item: B.SKYGLASS });

  // Rub chunka: susjedni blokovi pripadaju različitim chunkovima.
  const rub = Math.ceil((pod.x + 1) / 16) * 16 - 16;
  for (const x of [rub - 1, rub]) {
    const b: Blok = [x, pod.y + 1, pod.z - 2];
    await igra.postavi([x, pod.y, pod.z - 2], B.PLANKS);
    await igra.postavi([x, pod.y, pod.z], B.PLANKS);
    await igra.postavi([x, pod.y + 1, pod.z - 2], B.AIR);
    await igra.premjesti(x + 0.5, pod.y + 1, pod.z + 0.5);
    await igra.gledaj(x + 0.5, pod.y + 1, pod.z - 1.5);
    await igra.sagradi(b, B.SKYGLASS);
  }
  expect((await igra.stanje()).ranac[1]?.count, 'kreativno ne troši blokove').toBe(50);

  await igra.gledaj(rub + 0.5, pod.y + 1.5, pod.z - 1.5);
  await igra.okviri(2);
  await igra.drzi('dig');
  await igra.pusti('dig');
  await expect.poll(() => igra.blok([rub, pod.y + 1, pod.z - 2])).toBe(B.AIR);

  // Let se uključuje stvarnim unosom, a držanje skoka diže igrača.
  if (igra.mobitel) {
    const skok = await igra.sredina('touch-jump');
    await page.touchscreen.tap(skok.x, skok.y);
    await page.touchscreen.tap(skok.x, skok.y);
  } else await page.keyboard.press('KeyF');
  await expect.poll(async () => (await igra.stanje()).flying).toBe(true);
  const y0 = (await igra.stanje()).pos.y;
  await igra.drzi('jump');
  await igra.ubrzaj(2);
  await igra.pusti('jump');
  const gore = await igra.stanje();
  expect(gore.pos.y).toBeGreaterThan(y0 + 8);
  await igra.ubrzaj(2);
  expect((await igra.stanje()).pos.y).toBeGreaterThan(y0 + 8);
  if (igra.mobitel) await igra.prst(5, await igra.sredina('touch-descend'));
  else await page.keyboard.down('KeyC');
  await igra.ubrzaj(8);
  if (igra.mobitel) await igra.prst(5, null);
  else await page.keyboard.up('KeyC');
  const dolje = await igra.stanje();
  expect(dolje).toMatchObject({ flying: false, onGround: true, zdravlje: 100 });
});

test('najviši sloj svijeta prihvaća blok, a iznad njega se ne gradi', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet({ nacin: 'creative' });
  const pod = await igra.ravnica(3, B.PLANKS);
  await page.evaluate(({ x, z, id }) => {
    const { world, player } = window.minecodeTest!.session()!;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) world.setBlock(x + dx, 62, z + dz, id);
    player.teleport({ x: x + 0.5, y: 63, z: z + 0.5 });
  }, { x: pod.x, z: pod.z, id: B.PLANKS });
  await igra.uMjesto(0, B.LANTERN, 50);
  await igra.gledaj(pod.x + 0.5, 63, pod.z - 1.5);
  await igra.sagradi([pod.x, 63, pod.z - 2], B.LANTERN);
  await igra.gledaj(pod.x + 0.5, 64, pod.z - 1.4);
  await igra.okviri(2);
  await igra.drzi('build');
  await igra.pusti('build');
  expect((await igra.stanje()).pos.y).toBeCloseTo(63, 3);
  await igra.gledaj(pod.x + 0.5, 63.5, pod.z - 1.5);
  await igra.okviri(2);
  await igra.drzi('dig');
  await igra.pusti('dig');
  await expect.poll(() => igra.blok([pod.x, 63, pod.z - 2])).toBe(B.AIR);
});
