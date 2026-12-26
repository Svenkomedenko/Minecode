import { B } from '../../src/shared';
import { expect, test } from './igra';

test('postavke ostaju sačuvane i vrijede u igri', async ({ igra, page }) => {
  await igra.otvori();
  await igra.pritisni('btn-settings');
  await igra.id('setting-viewDistance').fill('4');
  await igra.id('setting-masterVolume').fill('0.25');
  await igra.pritisni('setting-showStats');
  await igra.pritisni('setting-leftHanded');
  await page.reload();
  await igra.pritisni('btn-settings');
  await expect(igra.id('setting-viewDistance')).toHaveValue('4');
  await expect(igra.id('setting-masterVolume')).toHaveValue('0.25');
  await expect(igra.id('setting-showStats')).toBeChecked();
  await expect(igra.id('setting-leftHanded')).toBeChecked();
  await igra.pritisni(igra.id('screen-settings').getByTestId('btn-back'));

  await igra.noviSvijet();
  await expect(igra.id('hud-stats')).toContainText('FPS');
  if (igra.mobitel) {
    const kopaj = await igra.sredina('touch-dig');
    expect(kopaj.x, 'ljevaku su gumbi lijevo').toBeLessThan(page.viewportSize()!.width / 3);
  }
  await igra.pauza();
  await igra.pritisni('btn-pause-settings');
  await igra.pritisni('btn-reset-settings');
  await expect(igra.id('setting-leftHanded')).not.toBeChecked();
  await igra.pritisni(igra.id('screen-settings').getByTestId('btn-back'));
  await expect(igra.zaslon('pause')).toBeAttached();
  await igra.pritisni('btn-resume');
  await expect(igra.zaslon('game')).toBeAttached();
  await expect(igra.id('hud-stats')).toBeHidden();
});

test('skrivanje kartice pauzira i sprema igru', async ({ igra, page }) => {
  await igra.otvori();
  await igra.noviSvijet();
  await igra.dodaj(B.PLANKS, 9);
  // Preglednik u testu ne skriva karticu, pa se oponaša ono što javlja mobitel.
  const vidljivost = (skrivena: boolean): Promise<void> => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, skrivena);
  await vidljivost(true);
  await expect(igra.zaslon('pause')).toBeAttached();
  const { vrijeme } = await igra.stanje();
  await vidljivost(false);
  await igra.okviri(5);
  await expect(igra.zaslon('pause')).toBeAttached();
  expect((await igra.stanje()).vrijeme).toBe(vrijeme);

  // Mobilni sustav može ugasiti karticu bez ikakve najave; spremljeno mora biti dovoljno.
  await page.reload();
  await igra.pritisni('btn-continue');
  await igra.pokrenuto();
  expect(await igra.kolicina(B.PLANKS)).toBe(9);
});

test('uspravni položaj traži okretanje i pauzira igru', async ({ igra, page }) => {
  test.skip(!igra.mobitel, 'Vrijedi samo za mobitel.');
  await igra.otvori();
  await igra.noviSvijet();
  const vodoravno = page.viewportSize()!;
  await page.setViewportSize({ width: vodoravno.height, height: vodoravno.width });
  await expect(igra.id('rotate-hint')).toBeVisible();
  await expect(igra.zaslon('pause')).toBeAttached();
  await igra.pritisni('rotate-dismiss');
  await igra.pritisni('btn-resume');
  await expect(igra.zaslon('game')).toBeAttached();
  await page.setViewportSize(vodoravno);
  await expect(igra.id('rotate-hint')).toBeHidden();
  await expect(igra.id('touch-dig')).toBeVisible();
});

test('na najmanjem zaslonu dodirne mete su dovoljno velike i ne preklapaju se', async ({ igra, page }) => {
  test.skip(!igra.mobitel, 'Vrijedi samo za mobitel.');
  await page.setViewportSize({ width: 640, height: 320 });
  await igra.otvori();
  await igra.noviSvijet({ nacin: 'creative' });
  const mete = ['touch-dig', 'touch-build', 'touch-jump', 'touch-descend', 'touch-inventory', 'touch-pause',
    ...Array.from({ length: 8 }, (_, i) => `hotbar-${i}`)];
  const okviri = await Promise.all(mete.map(async (m) => ({ m, ...(await igra.id(m).boundingBox())! })));
  for (const o of okviri) {
    expect(Math.min(o.width, o.height), `${o.m} je manji od 44 px`).toBeGreaterThanOrEqual(44);
    expect(o.x >= 0 && o.y >= 0 && o.x + o.width <= 640 && o.y + o.height <= 320, `${o.m} je izvan zaslona`).toBe(true);
  }
  for (const [i, a] of okviri.entries())
    for (const b of okviri.slice(i + 1)) {
      const sirina = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const visina = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(sirina > 1 && visina > 1, `${a.m} prekriva ${b.m}`).toBe(false);
    }
});
