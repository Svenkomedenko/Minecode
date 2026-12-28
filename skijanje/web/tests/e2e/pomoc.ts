import { mkdirSync } from 'node:fs';
import { expect, type Page, test as base } from '@playwright/test';
import type { Game } from '../../src/game/game';

declare global { interface Window { bijeliRub?: Game; crtajSve?: boolean } }

const SHOTS = new URL('../../../docs/snimke/testovi/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

/** Svaki test pada ako stranica ispiše grešku ili ne uspije preuzeti datoteku. */
export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`iznimka: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`konzola: ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});
export { expect };

export function note(text: string): void { test.info().annotations.push({ type: 'mjerenje', description: text }); }

export async function shot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => new Promise<void>((done) => {
    const before = window.crtajSve;
    window.crtajSve = true;
    let left = 3;
    const wait = (): void => { if (--left > 0) requestAnimationFrame(wait); else { window.crtajSve = before ?? false; done(); } };
    requestAnimationFrame(wait);
  }));
  await page.screenshot({ path: `${SHOTS}${name}.jpg`, type: 'jpeg', quality: 72 });
  test.info().annotations.push({ type: 'snimka', description: `docs/snimke/testovi/${name}.jpg` });
}

/** Programsko crtanje jednog okvira traje i pola sekunde, pa bi igra tekla usporeno. Igra zato radi u svakom okviru,
 * a crta se dvaput u sekundi i uz svaku snimku. Testovi učitavanja i crtanja traže `every`. */
async function sparse(page: Page): Promise<void> {
  await page.evaluate(() => {
    const view = (window.bijeliRub as unknown as { view: { render(dt: number, focus: object, speed: number): void } }).view;
    const draw = view.render.bind(view);
    let owed = 0;
    let last = 0;
    view.render = (dt, focus, speed) => {
      owed += dt;
      if (!window.crtajSve && performance.now() - last < 500) return;
      draw(Math.min(owed, 0.25), focus, speed);
      owed = 0;
      last = performance.now();
    };
  });
}

export async function open(page: Page, settings: Record<string, unknown> = {}, every = false): Promise<void> {
  await page.addInitScript((s) => {
    if (!localStorage.getItem('bijeli-rub:v1')) localStorage.setItem('bijeli-rub:v1', JSON.stringify({ settings: s }));
  }, { lang: 'hr', quality: 'low', assist: false, ...settings });
  await page.goto('?test');
  await page.waitForFunction(() => window.bijeliRub !== undefined, undefined, { timeout: 120_000 });
  if (!every) await sparse(page);
}

export interface Snap {
  mode: string; x: number; y: number; z: number; heading: number; speed: number; travel: number; skierMode: string;
  skid: number; carve: number; wedge: number; tuck: number; airTime: number; ground: number;
  ride: string; progress: number; liftId: string | null; race: string | null; nextGate: number; missed: number; elapsed: number;
  piste: string | null; screen: string; fps: number;
}

export function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    const g = window.bijeliRub;
    if (!g) throw new Error('Igra nije učitana.');
    const d = g.debug;
    const s = d.skier;
    return {
      mode: d.mode, x: s.pos.x, y: s.pos.y, z: s.pos.z, heading: s.heading, speed: s.speed,
      travel: s.speed > 1 ? Math.atan2(-s.vel.x, -s.vel.z) : s.heading, skierMode: s.mode,
      skid: s.skid, carve: s.carve, wedge: s.wedge, tuck: s.tuck, airTime: s.airTime, ground: g.groundHeight(s.pos.x, s.pos.z),
      ride: d.ride.phase, progress: d.ride.progress, liftId: d.ride.lift?.id ?? null,
      race: d.race?.snapshot.phase ?? null, nextGate: d.race?.snapshot.player.nextGate ?? 0, missed: d.race?.snapshot.player.missed ?? 0,
      elapsed: d.race?.snapshot.elapsed ?? 0, piste: d.hud.piste?.id ?? null,
      screen: document.querySelector<HTMLElement>('#sucelje')?.dataset['screen'] ?? '', fps: d.hud.fps,
    };
  });
}

/** Tipke koje su trenutačno pritisnute; šalju se samo promjene, kao što bi činio čovjek. */
export class Keys {
  private readonly held = new Set<string>();
  constructor(private readonly page: Page) {}
  async set(want: readonly string[]): Promise<void> {
    for (const k of [...this.held]) if (!want.includes(k)) { await this.page.keyboard.up(k); this.held.delete(k); }
    for (const k of want) if (!this.held.has(k)) { await this.page.keyboard.down(k); this.held.add(k); }
  }
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export interface Target { x: number; z: number }

/** Vozi stvarnim tipkama prema ciljnoj točki koju za svako stanje daje `aim`; vraća putanju. */
export async function drive(page: Page, aim: (s: Snap) => Target | null, o: { limit: number; maxSpeed: number; carve?: boolean; tick?: (s: Snap) => Promise<void> }): Promise<{ path: Snap[]; falls: number; below: number }> {
  const keys = new Keys(page);
  const path: Snap[] = [];
  const begin = Date.now();
  let falls = 0;
  let below = 0;
  let fallen = false;
  for (;;) {
    const s = await snap(page);
    path.push(s);
    below = Math.min(below, s.y - s.ground);
    const target = aim(s);
    if (!target || Date.now() - begin > o.limit * 1000) break;
    if (s.skierMode === 'fallen') {
      if (!fallen) falls += 1;
      fallen = true;
      await keys.set([]);
      await page.waitForTimeout(700);
      await page.keyboard.press('KeyT');
      continue;
    }
    fallen = false;
    const want: string[] = [];
    // Pozitivna razlika kuta znači da je cilj lijevo.
    const error = wrap(Math.atan2(-(target.x - s.x), -(target.z - s.z)) - (s.travel * 0.6 + s.travel * 0.4));
    if (error > 0.07) want.push('KeyA');
    if (error < -0.07) want.push('KeyD');
    if (s.speed > o.maxSpeed) want.push('KeyS');
    else if (s.speed < 4) want.push('KeyW');
    if (o.carve && Math.abs(error) > 0.07 && s.speed > 7) want.push('ShiftLeft');
    await keys.set(want);
    if (o.tick) await o.tick(s);
    await page.waitForTimeout(30);
  }
  await keys.set([]);
  return { path, falls, below };
}

/** Točka na osi staze ispred skijaša; null kad je staza gotova. */
export async function pisteAim(page: Page, id: string): Promise<(s: Snap) => Target | null> {
  const line = await page.evaluate((p) => window.bijeliRub?.mountain.pistes.find((q) => q.id === p)?.line ?? [], id);
  let at = 0;
  return (s) => {
    for (let k = at; k < Math.min(line.length, at + 12); k++) {
      const a = line[k]; const b = line[at];
      if (a && b && Math.hypot(a[0] - s.x, a[1] - s.z) < Math.hypot(b[0] - s.x, b[1] - s.z)) at = k;
    }
    if (at >= line.length - 4) return null;
    const next = line[Math.min(line.length - 1, at + 1 + Math.round((8 + s.speed * 1.1) / 12))];
    return next ? { x: next[0], z: next[1] } : null;
  };
}
