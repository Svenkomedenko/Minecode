import { expect, test as base, type CDPSession, type Locator, type Page } from '@playwright/test';
import type { GameMode, Settings, Vec3 } from '../../src/shared';
import { instaliraj, type Blok } from './stranica';

export interface Tocka { x: number; y: number }
type Gumb = 'dig' | 'build' | 'jump';

export interface Stanje {
  pos: Vec3;
  yaw: number;
  pitch: number;
  onGround: boolean;
  flying: boolean;
  zdravlje: number;
  sitost: number;
  mrtav: boolean;
  vrijeme: number;
  dan: number;
  noc: boolean;
  meta: Blok | null;
  odabrano: number;
  ranac: ({ item: number; count: number; durability?: number } | null)[];
  upaljeno: number;
}

/** Upravlja igrom kao igrač; izravan pristup stanju služi samo za pripremu i provjeru. */
export class Igra {
  private cdp: Promise<CDPSession> | null = null;
  private readonly prsti = new Map<number, Tocka>();

  constructor(readonly page: Page, readonly mobitel: boolean) {}

  // ------------------------------------------------------------ Sučelje

  id(testid: string): Locator {
    return this.page.getByTestId(testid);
  }

  zaslon(naziv: string): Locator {
    return this.page.locator(`#sucelje[data-screen="${naziv}"]`);
  }

  /** Niske postavke skraćuju učitavanje na softverskom GL-u; ne diraju postavke koje je igra već zapisala. */
  async otvori(o: { upute?: boolean; postavke?: Partial<Settings> } = {}): Promise<void> {
    // Softverski GL crta sporo; manji prozor udvostručuje broj okvira, a raspored ostaje isti.
    if (!this.mobitel) await this.page.setViewportSize({ width: 960, height: 540 });
    await this.page.addInitScript(instaliraj);
    await this.page.addInitScript(({ upute, postavke }) => {
      if (!upute) localStorage.setItem('minecode:upute', '1');
      if (!localStorage.getItem('minecode:postavke')) localStorage.setItem('minecode:postavke', JSON.stringify(postavke));
    }, { upute: o.upute ?? false, postavke: o.postavke ?? { viewDistance: 3, quality: 'low' } });
    await this.page.goto('./?test');
    await expect(this.page.locator('html[data-ready="1"]')).toBeAttached();
    await expect(this.zaslon('menu')).toBeAttached();
  }

  /** Prst na mobitelu, miš na stolnom računalu. */
  async pritisni(cilj: Locator | string): Promise<void> {
    const l = typeof cilj === 'string' ? this.id(cilj) : cilj;
    if (this.mobitel) await l.tap();
    else await l.click();
  }

  async noviSvijet(o: { naziv?: string; seed?: string; nacin?: GameMode } = {}): Promise<void> {
    await this.pritisni('btn-new-world');
    await this.id('input-world-name').fill(o.naziv ?? 'Probni otok');
    await this.id('input-seed').fill(o.seed ?? 'tester');
    if (o.nacin === 'creative') await this.pritisni(this.page.locator('.mc-mode', { has: this.id('mode-creative') }));
    await this.pritisni('btn-create');
    await this.pokrenuto();
  }

  async pokrenuto(): Promise<void> {
    await expect(this.zaslon('game')).toBeAttached({ timeout: 60_000 });
  }

  async pauza(): Promise<void> {
    if (this.mobitel) await this.id('touch-pause').tap();
    else await this.page.keyboard.press('KeyP');
    await expect(this.zaslon('pause')).toBeAttached();
  }

  async otvoriRanac(): Promise<void> {
    if (this.mobitel) await this.id('touch-inventory').tap();
    else await this.page.keyboard.press('KeyE');
    await expect(this.zaslon('inventory')).toBeAttached();
  }

  async zatvoriRanac(): Promise<void> {
    if (this.mobitel) await this.pritisni('btn-close-inventory');
    else await this.page.keyboard.press('KeyE');
    await expect(this.zaslon('game')).toBeAttached();
  }

  /** Izrada kroz otvoren ranac, kao što to čini igrač: otvori recept pa pritisni Izradi. */
  async izradi(recept: string, puta = 1): Promise<void> {
    const red = this.id(`recipe-${recept}`);
    const gumb = red.getByTestId('craft-one');
    if (!(await gumb.isVisible())) await this.pritisni(red.locator('button').first());
    for (let i = 0; i < puta; i++) {
      await expect(gumb).toBeEnabled();
      await this.pritisni(gumb);
      await expect(this.id('craft-status')).toContainText('Izrađeno');
    }
  }

  // ------------------------------------------------------------ Unos u igri

  /** Drugi prst mora stići dok prvi traje, što page.touchscreen ne može. */
  async prst(id: number, p: Tocka | null): Promise<void> {
    this.cdp ??= this.page.context().newCDPSession(this.page);
    const cdp = await this.cdp;
    const novi = !this.prsti.has(id);
    if (p) this.prsti.set(id, p);
    else this.prsti.delete(id);
    const touchPoints = [...this.prsti].map(([n, t]) => ({ id: n, x: t.x, y: t.y }));
    const type = p ? (novi ? 'touchStart' : 'touchMove') : touchPoints.length > 0 ? 'touchMove' : 'touchEnd';
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  async sredina(testid: string): Promise<Tocka> {
    const b = await this.id(testid).boundingBox();
    if (!b) throw new Error(`Element ${testid} nije vidljiv.`);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }

  /** Miš upravlja igrom tek uz zaključan pokazivač, a prvi klik ga zaključava. */
  async zakljucajMis(): Promise<void> {
    if (await this.page.evaluate(() => document.pointerLockElement !== null)) return;
    const v = this.page.viewportSize()!;
    await expect(async () => {
      await this.page.mouse.click(v.width / 2, v.height / 2 - 60);
      await expect.poll(() => this.page.evaluate(() => document.pointerLockElement !== null), { timeout: 1500 }).toBe(true);
    }).toPass({ timeout: 15_000 });
    // pointerlockchange stiže tek s idućim okvirom i poništava dotad pritisnute gumbe.
    await this.okviri(3);
  }

  private static readonly PRST: Record<Gumb, number> = { dig: 11, build: 12, jump: 13 };

  /** Stvarno držanje gumba; vraća se tek kad ga je igra očitala u barem jednom okviru. */
  async drzi(gumb: Gumb): Promise<void> {
    if (this.mobitel) await this.prst(Igra.PRST[gumb], await this.sredina(`touch-${gumb}`));
    else if (gumb === 'jump') await this.page.keyboard.down('Space');
    else {
      await this.zakljucajMis();
      await this.page.mouse.down({ button: gumb === 'dig' ? 'left' : 'right' });
    }
    await this.okviri(2);
  }

  async pusti(gumb: Gumb): Promise<void> {
    if (this.mobitel) await this.prst(Igra.PRST[gumb], null);
    else if (gumb === 'jump') await this.page.keyboard.up('Space');
    else await this.page.mouse.up({ button: gumb === 'dig' ? 'left' : 'right' });
    await this.okviri(2);
  }

  async okviri(n: number): Promise<void> {
    await this.page.evaluate((k) => new Promise<void>((gotovo) => {
      const f = (): void => {
        if (k-- <= 0) gotovo();
        else requestAnimationFrame(f);
      };
      f();
    }), n);
  }

  async odaberi(mjesto: number): Promise<void> {
    if (this.mobitel) await this.id(`hotbar-${mjesto}`).tap();
    else await this.page.keyboard.press(`Digit${mjesto + 1}`);
    await expect.poll(async () => (await this.stanje()).odabrano).toBe(mjesto);
  }

  // ------------------------------------------------------------ Priprema i provjera

  async stanje(): Promise<Stanje> {
    return this.page.evaluate(() => {
      const { player: p, systems: s } = window.minecodeTest!.session()!;
      const t = p.target;
      return {
        pos: { ...p.body.pos }, yaw: p.yaw, pitch: p.pitch, onGround: p.body.onGround, flying: p.flying,
        zdravlje: s.vitals.health, sitost: s.vitals.food, mrtav: s.vitals.dead,
        vrijeme: s.clock.time, dan: s.clock.day, noc: s.clock.isNight,
        meta: t && [t.x, t.y, t.z] as const, odabrano: s.inventory.selected,
        ranac: s.inventory.slots.map((x) => x && { ...x }), upaljeno: s.beacons.lit.length,
      };
    });
  }

  async kolicina(item: number): Promise<number> {
    return this.page.evaluate((i) => window.minecodeTest!.session()!.systems.inventory.count(i), item);
  }

  async blok([x, y, z]: Blok): Promise<number> {
    return this.page.evaluate(([a, b, c]) => window.minecodeTest!.session()!.world.getBlock(a, b, c), [x, y, z] as const);
  }

  async postavi([x, y, z]: Blok, id: number): Promise<void> {
    expect(await this.page.evaluate(([a, b, c, i]) => window.minecodeTest!.session()!.world.setBlock(a, b, c, i), [x, y, z, id] as const)).toBe(true);
  }

  async dodaj(item: number, count: number): Promise<void> {
    await this.page.evaluate(([i, n]) => window.minecodeTest!.session()!.systems.inventory.add(i, n), [item, count] as const);
  }

  async uMjesto(mjesto: number, item: number, count: number): Promise<void> {
    await this.page.evaluate(([m, i, n]) => window.minecodeTest!.session()!.systems.inventory.setSlot(m, { item: i, count: n }), [mjesto, item, count] as const);
  }

  async premjesti(x: number, y: number, z: number): Promise<void> {
    await this.page.evaluate((p) => window.minecodeTest!.session()!.player.teleport(p), { x, y, z });
  }

  async gledaj(x: number, y: number, z: number): Promise<void> {
    await this.page.evaluate(([a, b, c]) => window.pomoc!.gledaj(a, b, c), [x, y, z] as const);
  }

  async ubrzaj(sekundi: number): Promise<void> {
    await this.page.evaluate((s) => window.minecodeTest!.step(s), sekundi);
  }

  /** Pomiče sat; dan od 12 minuta ne treba prolaziti u svakom testu. */
  async namjestiSat(vrijeme: number): Promise<void> {
    await this.page.evaluate((t) => { (window.minecodeTest!.session()!.systems.clock as { time: number }).time = t; }, vrijeme);
  }

  /** Oba neprijatelja postavlja na zadanu udaljenost; njihovo je stvaranje inače slučajno. */
  async dovediNeprijatelje(udaljenost: number): Promise<void> {
    await this.page.evaluate((d) => {
      const { systems, player } = window.minecodeTest!.session()!;
      const bica = systems.creatures as unknown as { create(kind: string, pos: { x: number; y: number; z: number }): void };
      const { x, y, z } = player.body.pos;
      bica.create('munjoskok', { x: x + d, y, z });
      bica.create('maglenka', { x: x - d, y, z });
    }, udaljenost);
  }

  async ravnica(r: number, blok: number): Promise<{ x: number; y: number; z: number }> {
    return this.page.evaluate(([polumjer, id]) => {
      const { world, player } = window.minecodeTest!.session()!;
      const s = world.findSpawn();
      const x = Math.floor(s.x), z = Math.floor(s.z);
      const y = window.pomoc!.ravnica(x, z, polumjer, id);
      player.teleport({ x: x + 0.5, y: y + 1, z: z + 0.5 });
      return { x, y, z };
    }, [r, blok] as const);
  }

  /** Prilazi najbližem dostupnom bloku neke od vrsta i nišani ga. */
  async pronadi(ids: readonly number[]): Promise<Blok> {
    const b = await this.page.evaluate((vrste) => {
      const { player } = window.minecodeTest!.session()!;
      const { x, z } = player.body.pos;
      return window.pomoc!.nadi(vrste, x, z, 40).slice(0, 400).find((c) => window.pomoc!.prilaz(...c)) ?? null;
    }, ids);
    expect(b, `dostupan blok vrste ${ids.join(', ')}`).not.toBeNull();
    return b!;
  }

  /** Kopa blok na nišanu stvarnim držanjem gumba; vrijeme se samo ubrzava. */
  async iskopaj(b: Blok): Promise<void> {
    await this.drzi('dig');
    const gotovo = await this.page.evaluate(([x, y, z]) => {
      const { world } = window.minecodeTest!.session()!;
      const prije = world.getBlock(x, y, z);
      return window.pomoc!.dok(() => world.getBlock(x, y, z) !== prije || prije === 0, 20);
    }, b);
    await this.pusti('dig');
    expect(gotovo, `iskopan blok ${b.join(', ')}`).toBe(true);
  }

  /** Gradi stvarnim dodirom gumba na mjesto na koje pogled već pokazuje. */
  async sagradi(b: Blok, id: number): Promise<void> {
    await this.okviri(2);
    if (this.mobitel) await this.id('touch-build').tap();
    else {
      await this.zakljucajMis();
      await this.page.mouse.click(5, 5, { button: 'right' });
    }
    await expect.poll(() => this.blok(b), { message: `sagrađen blok ${b.join(', ')}`, timeout: 5000 }).toBe(id);
  }
}

/** Svaki test pada na bilo koju grešku konzole ili neuhvaćenu iznimku stranice. */
export const test = base.extend<{ igra: Igra }>({
  igra: async ({ page }, use, info) => {
    const greske: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') greske.push(m.text()); });
    page.on('pageerror', (e) => greske.push(e.stack ?? e.message));
    page.on('crash', () => greske.push('Stranica se srušila.'));
    await use(new Igra(page, info.project.name === 'mobitel'));
    expect(greske, 'greške u konzoli').toEqual([]);
  },
});
export { expect };
