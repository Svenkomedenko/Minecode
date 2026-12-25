import { B, I } from '../../src/shared';
import { expect, test, type Igra } from './igra';
import type { Blok } from './stranica';

const popis = async (igra: Igra): Promise<void> => {
  await igra.pritisni('btn-worlds');
  await expect(igra.zaslon('worlds')).toBeAttached();
};

test('spremljeni svijet nastavlja se nakon ponovnog učitavanja stranice, a zatim se briše', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet({ naziv: 'Dnevnik', seed: 'nastavak' });
  const pod = await igra.ravnica(5, B.STONE_TILES);
  await igra.uMjesto(4, B.CLAY_BRICKS, 12);
  await igra.uMjesto(20, I.PICK_STONE, 1);
  await igra.odaberi(4);
  const zid: Blok = [pod.x, pod.y + 1, pod.z - 2];
  await igra.gledaj(zid[0] + 0.5, pod.y + 1, zid[2] + 0.5);
  await igra.sagradi(zid, B.CLAY_BRICKS);
  await igra.namjestiSat(0.4);
  await igra.premjesti(pod.x + 2.5, pod.y + 1, pod.z + 1.5);
  await page.evaluate(() => { Object.assign(window.minecodeTest!.session()!.player, { yaw: 1.2, pitch: -0.3 }); });
  await igra.okviri(3);
  await igra.pauza();
  const prije = await igra.stanje();
  await igra.pritisni('btn-quit');
  await expect(igra.zaslon('menu')).toBeAttached();

  await page.reload();
  await expect(igra.id('btn-continue')).toContainText('Dnevnik');
  await igra.pritisni('btn-continue');
  await igra.pokrenuto();
  const poslije = await igra.stanje();
  expect(poslije.ranac).toEqual(prije.ranac);
  expect(poslije.odabrano).toBe(4);
  expect(poslije.pos.x).toBeCloseTo(prije.pos.x, 1);
  expect(poslije.pos.y).toBeCloseTo(prije.pos.y, 1);
  expect(poslije.pos.z).toBeCloseTo(prije.pos.z, 1);
  expect(poslije.yaw).toBeCloseTo(1.2, 3);
  expect(poslije.pitch).toBeCloseTo(-0.3, 3);
  expect(poslije.vrijeme).toBeGreaterThanOrEqual(prije.vrijeme);
  expect(poslije.vrijeme - prije.vrijeme).toBeLessThan(0.02);
  expect(await igra.blok(zid)).toBe(B.CLAY_BRICKS);
  expect(await igra.blok([pod.x, pod.y, pod.z])).toBe(B.STONE_TILES);

  await igra.pauza();
  await igra.pritisni('btn-quit');
  await popis(igra);
  await expect(igra.id('world-item')).toHaveCount(1);
  await igra.pritisni('world-delete');
  await igra.pritisni('world-delete-cancel');
  await expect(igra.id('world-item')).toHaveCount(1);
  await igra.pritisni('world-delete');
  await igra.pritisni('world-delete-confirm');
  await expect(igra.id('world-item')).toHaveCount(0);
  await expect(igra.id('worlds-note')).toContainText('prazan');
  await page.reload();
  await expect(igra.zaslon('menu')).toBeAttached();
  await expect(igra.id('btn-continue')).toBeHidden();
  const ostaci = await page.evaluate(() => new Promise<number[]>((gotovo, greska) => {
    const r = indexedDB.open('minecode');
    r.onerror = () => greska(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction(['worlds', 'states', 'chunks']);
      const n = ['worlds', 'states', 'chunks'].map((s) => tx.objectStore(s).count());
      tx.oncomplete = () => {
        r.result.close();
        gotovo(n.map((q) => q.result));
      };
    };
  }));
  expect(ostaci).toEqual([0, 0, 0]);
});

test('drugi svijet ne nasljeđuje stanje prvoga', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet({ naziv: 'Prvi', seed: 'isti' });
  const pretplata = await page.evaluate(() => window.minecodeTest!.bus.count());
  const pod = await igra.ravnica(5, B.WOVEN_CORAL);
  await igra.dodaj(B.PLANKS, 30);
  await igra.namjestiSat(0.7);
  await page.evaluate(() => window.minecodeTest!.session()!.systems.vitals.damage(30, 'fall'));
  await igra.pauza();
  await igra.pritisni('btn-quit');
  await igra.noviSvijet({ naziv: 'Drugi', seed: 'isti' });
  const s = await igra.stanje();
  expect(s.ranac.every((x) => x === null)).toBe(true);
  expect(s).toMatchObject({ zdravlje: 100, dan: 1, noc: false, upaljeno: 0 });
  expect(await igra.blok([pod.x, pod.y, pod.z])).not.toBe(B.WOVEN_CORAL);
  expect(await page.evaluate(() => window.minecodeTest!.bus.count())).toBe(pretplata);
  await igra.pauza();
  await igra.pritisni('btn-quit');

  await popis(igra);
  await igra.pritisni(igra.id('world-item').filter({ hasText: 'Prvi' }).getByTestId('world-load'));
  await igra.pokrenuto();
  expect(await igra.kolicina(B.PLANKS)).toBe(30);
  expect(await igra.blok([pod.x, pod.y, pod.z])).toBe(B.WOVEN_CORAL);
});

test('neobičan naziv i seed te dvostruki pritisak daju jedan ispravan svijet', async ({ igra, page }) => {
  await igra.otvori();
  await igra.pritisni('btn-new-world');
  const naziv = '<img src=x onerror=alert(1)>🏝️⚡';
  await igra.id('input-world-name').fill(naziv);
  await igra.id('input-seed').fill('<b>🌩️</b> & "seed"');
  const gumb = await igra.sredina('btn-create');
  if (igra.mobitel) {
    await page.touchscreen.tap(gumb.x, gumb.y);
    await page.touchscreen.tap(gumb.x, gumb.y);
  } else await page.mouse.dblclick(gumb.x, gumb.y);
  await igra.pokrenuto();
  await igra.pauza();
  await expect(page.locator('.mc-pause__world')).toHaveText(naziv);
  await igra.pritisni('btn-quit');
  await popis(igra);
  await expect(igra.id('world-item')).toHaveCount(1);
  await expect(igra.id('world-item').getByRole('heading')).toHaveText(naziv);
  expect(await page.locator('#sucelje img[src="x"]').count()).toBe(0);
});

for (const vidljivost of [2, 4]) {
  test(`svijet se učita uz vidljivost od ${vidljivost} chunka`, async ({ igra }) => {
    await igra.otvori({ postavke: { viewDistance: vidljivost, quality: 'low' } });
    await igra.pritisni('btn-new-world');
    await igra.id('input-seed').fill('tester');
    await igra.pritisni('btn-create');
    await expect(igra.zaslon('game')).toBeAttached({ timeout: 15_000 });
  });
}
