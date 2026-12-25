// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { B, BLOCKS, EventBus, I, ITEMS, type GameMode, type ITextureSource, type IUI } from '../shared';
import { createIconProvider, createUI } from './index';
import { FakeApi, fakeSystems, fakeWorld, hudFrame, type FakeSystems } from './testing/fakes';

let root: HTMLElement;
let bus: EventBus;
let api: FakeApi;
let ui: IUI;
let systems: FakeSystems;

const q = <T extends HTMLElement = HTMLElement>(id: string): T => root.querySelector<T>(`[data-testid="${id}"]`)!;
const all = (id: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
const click = (id: string): void => q(id).click();
const shown = (id: string): boolean => !q(id).closest('[hidden]');
const flush = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
const key = (code: string, k = code): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { code, key: k, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e;
};
const startGame = (mode: GameMode = 'survival'): void => {
  ui.attach({ systems, mode, meta: fakeWorld('a', { mode }) });
  ui.show('game');
};

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = () => undefined;
  document.elementFromPoint = () => null;
  root = document.createElement('div');
  document.body.append(root);
  bus = new EventBus();
  api = new FakeApi();
  systems = fakeSystems(bus);
  ui = createUI({ root, api, bus, icons: { icon: (item) => `data:ikona-${item}` } });
  api.onStart = startGame;
  api.onLeave = () => ui.attach(null);
});

afterEach(() => {
  ui.dispose();
  root.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('zasloni', () => {
  it('vodi kroz izbornik i vraća se odakle je došao', () => {
    ui.show('menu');
    click('btn-settings');
    expect(ui.screen).toBe('settings');
    q('screen-settings').querySelector<HTMLElement>('[data-testid="btn-back"]')!.click();
    expect(ui.screen).toBe('menu');

    startGame();
    ui.show('pause');
    click('btn-pause-help');
    expect(ui.screen).toBe('help');
    key('Escape');
    expect(ui.screen).toBe('pause');
    key('Escape');
    expect(ui.screen).toBe('game');
  });

  it('pauzira i nastavlja igru točno jednom', () => {
    startGame();
    ui.show('pause');
    click('btn-pause-settings');
    ui.show('pause');
    click('btn-resume');
    expect(api.calls.filter((c) => c.startsWith('paused'))).toEqual(['paused:true', 'paused:false']);
  });

  it('nudi nastavak zadnjeg svijeta i učitava ga', async () => {
    api.worlds = [fakeWorld('stari', { playedAt: 1 }), fakeWorld('novi', { playedAt: 5, name: 'Bura', day: 4 })];
    ui.show('menu');
    await flush();
    expect(shown('btn-continue')).toBe(true);
    expect(q('btn-continue').textContent).toContain('Bura, 4. dan');
    click('btn-continue');
    expect(ui.screen).toBe('loading');
    await flush();
    expect(api.calls).toContain('load:novi');
    expect(ui.screen).toBe('game');
  });

  it('stvara svijet s upisanim podacima', async () => {
    ui.show('create');
    q<HTMLInputElement>('input-world-name').value = '  Moja luka ';
    q<HTMLInputElement>('input-seed').value = 'bura';
    q<HTMLInputElement>('mode-creative').click();
    click('btn-create');
    await flush();
    expect(api.calls).toContain('create:Moja luka:bura:creative');
    expect(ui.screen).toBe('game');
  });

  it('nakon neuspjelog stvaranja vraća obrazac s upisanim vrijednostima i omogućuje novi pokušaj', async () => {
    ui.show('create');
    q<HTMLInputElement>('input-world-name').value = 'Luka';
    api.fail = new Error('nema mjesta');
    click('btn-create');
    await flush();
    expect(ui.screen).toBe('create');
    expect(q('toasts').textContent).toContain('nema mjesta');
    expect(q<HTMLInputElement>('input-world-name').value).toBe('Luka');
    api.fail = null;
    click('btn-create');
    await flush();
    expect(ui.screen).toBe('game');
  });

  it('briše svijet tek nakon potvrde, a naziv prikazuje kao tekst', async () => {
    api.worlds = [fakeWorld('a', { name: '<img src=x>', playedAt: 2 }), fakeWorld('b', { playedAt: 1 })];
    ui.show('worlds');
    await flush();
    expect(all('world-item')).toHaveLength(2);
    expect(q('world-list').querySelector('img')).toBeNull();
    expect(q('world-list').textContent).toContain('<img src=x>');
    all('world-delete')[0]!.click();
    expect(api.calls).not.toContain('delete:a');
    all('world-delete-cancel')[0]!.click();
    all('world-delete')[0]!.click();
    all('world-delete-confirm')[0]!.click();
    await flush();
    expect(api.calls).toContain('delete:a');
    expect(all('world-item').map((n) => n.dataset.worldId)).toEqual(['b']);
  });

  it('pogrešku spremanja i izlaza prikazuje bez zaključavanja', async () => {
    startGame();
    ui.show('pause');
    api.fail = new Error('puno');
    click('btn-save');
    await flush();
    expect(q('toasts').textContent).toContain('Spremanje nije uspjelo');
    click('btn-quit');
    await flush();
    expect(ui.screen).toBe('pause');
    expect(q('screen-pause').hasAttribute('aria-busy')).toBe(false);
    api.fail = null;
    click('btn-quit');
    await flush();
    expect(ui.screen).toBe('menu');
  });

  it('nakon neuspjelog spremanja nudi izlaz bez spremanja', async () => {
    startGame();
    ui.show('pause');
    expect(shown('btn-quit-discard')).toBe(false);
    api.fail = new Error('nema prostora');
    click('btn-quit');
    await flush();
    expect(ui.screen).toBe('pause');
    click('btn-quit-discard');
    await flush();
    expect(ui.screen).toBe('menu');
  });

  it('postavke primjenjuje odmah', () => {
    ui.show('settings');
    const range = q<HTMLInputElement>('setting-viewDistance');
    range.value = '6';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    q<HTMLInputElement>('setting-showStats').click();
    q<HTMLInputElement>('setting-touchControls-on').click();
    expect(api.settings).toMatchObject({ viewDistance: 6, showStats: true, touchControls: 'on' });
    expect(q('hud-stats').hidden).toBe(false);
    expect(root.classList.contains('has-touch')).toBe(true);
  });

  it('smrt navodi uzrok, a povratak vodi u igru', () => {
    startGame();
    api.onRespawn = () => bus.emit('player:respawned', {});
    bus.emit('player:died', { cause: 'void' });
    expect(ui.screen).toBe('death');
    expect(q('death-cause').textContent).toContain('oluja');
    click('btn-respawn');
    expect(ui.screen).toBe('game');
  });

  it('zadržana tipka ne pritišće gumb zaslona koji se tek otvorio', () => {
    startGame();
    bus.emit('player:died', { cause: 'fall' });
    const held = new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true, bubbles: true, cancelable: true });
    q('btn-respawn').dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
  });

  it('uspravni položaj zaustavlja igru dok igrač ne okrene uređaj ili ne odluči nastaviti', () => {
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
    const box = document.createElement('div');
    const portrait = createUI({ root: box, api, bus: new EventBus(), icons: { icon: () => '' } });
    portrait.attach({ systems, mode: 'survival', meta: fakeWorld('p') });
    portrait.show('game');
    expect(portrait.screen).toBe('pause');
    box.querySelector<HTMLElement>('[data-testid="rotate-dismiss"]')!.click();
    portrait.show('game');
    expect(portrait.screen).toBe('game');
    portrait.dispose();
    vi.unstubAllGlobals();
  });

  it('skrivanje kartice pauzira igru', () => {
    startGame();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(ui.screen).toBe('pause');
  });
});

describe('ranac i izrada', () => {
  const open = (mode: GameMode = 'survival'): void => {
    startGame(mode);
    ui.show('inventory');
  };

  it('dodirom premješta, dvostrukim dodirom prebacuje u traku', () => {
    const inv = systems.inventory;
    inv.slots[8] = { item: B.PLANKS, count: 10 };
    inv.slots[9] = { item: B.PLANKS, count: 5 };
    open();
    click('slot-8');
    expect(q('item-info').textContent).toContain('Daske plutnice');
    click('slot-20');
    expect(inv.slots[20]).toEqual({ item: B.PLANKS, count: 10 });
    expect(q('slot-8').classList.contains('is-empty')).toBe(true);
    click('slot-9');
    click('slot-9');
    expect(inv.slots[0]).toEqual({ item: B.PLANKS, count: 5 });
  });

  it('povlačenjem premješta, a prekid povlačenja ne mijenja ništa', () => {
    const inv = systems.inventory;
    inv.slots[8] = { item: I.EMBER, count: 3 };
    open();
    const drag = (end: string): void => {
      const at = (type: string, x: number): PointerEvent => new PointerEvent(type, { bubbles: true, pointerId: 4, clientX: x, clientY: 10 });
      q('slot-8').dispatchEvent(at('pointerdown', 10));
      window.dispatchEvent(at('pointermove', 60));
      document.elementFromPoint = () => q('slot-3');
      window.dispatchEvent(at(end, 60));
    };
    drag('pointercancel');
    expect(inv.slots[8]).not.toBeNull();
    expect(root.querySelector('.mc-ghost')).toBeNull();
    drag('pointerup');
    expect(inv.slots[3]).toEqual({ item: I.EMBER, count: 3 });
    expect(root.querySelector('.mc-ghost')).toBeNull();
  });

  it('dijeli hrpu, slaže ranac i odbacuje tek nakon potvrde', () => {
    const inv = systems.inventory;
    inv.slots[8] = { item: I.FIBER, count: 9 };
    open();
    click('slot-8');
    click('btn-split');
    expect(inv.slots[8]!.count).toBe(5);
    click('btn-toss');
    expect(inv.slots[8]).not.toBeNull();
    click('btn-toss');
    expect(inv.slots[8]).toBeNull();
    inv.setSlot(30, { item: B.LOAM, count: 1 });
    click('btn-sort');
    expect(inv.slots[8]?.item).toBe(B.LOAM);
  });

  it('hranu iz ranca prijavljuje kao uporabu predmeta', () => {
    systems.inventory.slots[10] = { item: I.BERRIES, count: 2 };
    const eaten = vi.fn();
    bus.on('item:use', eaten);
    open();
    click('slot-10');
    click('btn-eat');
    expect(eaten).toHaveBeenCalledWith({ item: I.BERRIES, slot: 10 });
  });

  it('izrađuje jednom i pet puta te filtrira izvedivo', () => {
    systems.inventory.slots[8] = { item: B.TRUNK_WIND, count: 3 };
    open();
    const row = q('recipe-planks');
    row.querySelector('button')!.click();
    expect(row.textContent).toContain('3/1');
    row.querySelector<HTMLElement>('[data-testid="craft-one"]')!.click();
    expect(systems.inventory.count(B.PLANKS)).toBe(4);
    row.querySelector<HTMLElement>('[data-testid="craft-five"]')!.click();
    expect(systems.inventory.count(B.PLANKS)).toBe(12);
    expect(q('craft-status').textContent).toContain('8 × Daske plutnice');
    expect(row.querySelector<HTMLButtonElement>('[data-testid="craft-one"]')!.disabled).toBe(true);
    q('filter-craftable').click();
    expect(shown('recipe-workstump')).toBe(true);
    expect(shown('recipe-stew')).toBe(false);
  });

  it('postaja otvara izradu s istaknutim receptima na vrhu', () => {
    const station = vi.fn();
    bus.on('ui:station', station);
    startGame();
    bus.emit('block:use', { x: 0, y: 0, z: 0, id: B.HEARTH });
    expect(ui.screen).toBe('inventory');
    expect(station).toHaveBeenCalledWith({ station: 'hearth' });
    expect(q('recipe-list').firstElementChild).toBe(q('recipe-stew'));
    expect(q('craft-status').textContent).toContain('Olujno ognjište');
  });

  it('E zatvara ranac i pritisak ne stiže do igre', () => {
    open();
    const game = vi.fn();
    window.addEventListener('keydown', game);
    key('KeyE', 'e');
    window.removeEventListener('keydown', game);
    expect(ui.screen).toBe('game');
    expect(game).not.toHaveBeenCalled();
  });

  it('kreativna paleta puni odabrano mjesto trake', () => {
    open('creative');
    expect(shown('palette')).toBe(true);
    expect(q('recipe-list').closest('[hidden]')).not.toBeNull();
    click('slot-4');
    click('palette-lantern');
    expect(systems.inventory.slots[4]).toEqual({ item: B.LANTERN, count: 50 });
    click('palette-pick_thunder');
    expect(systems.inventory.slots[4]).toEqual({ item: I.PICK_THUNDER, count: 1, durability: 420 });
  });
});

describe('HUD', () => {
  it('prikazuje stanje i kompas, a u mirnom stanju ne dira DOM', async () => {
    startGame();
    const frame = hudFrame({ targetName: 'Olujnik' });
    ui.update(0.016, frame);
    expect(q('hud-health').textContent).toBe('82');
    expect(q('beacon-distance').textContent).toBe('100 m');
    expect(q('hud-label').textContent).toBe('Olujnik');
    const seen = vi.fn();
    const watch = new MutationObserver(seen);
    watch.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    for (let i = 0; i < 60; i++) ui.update(0.016, frame);
    await flush();
    watch.disconnect();
    expect(seen).not.toHaveBeenCalled();
  });

  it('zbraja dobivene predmete i prigušuje puni ranac', () => {
    startGame();
    bus.emit('item:gained', { item: I.FIBER, count: 2 });
    bus.emit('item:gained', { item: I.FIBER, count: 3 });
    expect(q('gained').textContent).toBe('+5 Biljno vlakno');
    bus.emit('inventory:full', { item: I.FIBER });
    bus.emit('inventory:full', { item: B.LOAM });
    expect(all('toast')).toHaveLength(1);
  });

  it('slavi pet svjetionika i zatim sam sklanja čestitku', () => {
    vi.useFakeTimers();
    startGame();
    bus.emit('beacon:goal', { total: 5 });
    expect(shown('goal-banner')).toBe(true);
    vi.advanceTimersByTime(11_000);
    expect(shown('goal-banner')).toBe(false);
  });

  it('upute prati i prikazuje samo jednom', () => {
    startGame();
    expect(shown('tutorial')).toBe(true);
    const frame = hudFrame();
    ui.update(0.1, frame);
    frame.pos.x = 5;
    ui.update(0.1, frame);
    ui.update(1, frame);
    expect(q('tutorial').textContent).toContain('gledajte');
    click('tutorial-close');
    ui.show('pause');
    ui.show('game');
    expect(shown('tutorial')).toBe(false);
  });
});

describe('gašenje', () => {
  it('uklanja DOM, pretplate i slušatelje', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const box = document.createElement('div');
    const ownBus = new EventBus();
    const extra = createUI({ root: box, api, bus: ownBus, icons: { icon: () => '' } });
    expect(ownBus.count()).toBeGreaterThan(10);
    extra.attach({ systems: fakeSystems(ownBus), mode: 'survival', meta: fakeWorld('x') });
    extra.show('game');
    ownBus.emit('ui:toast', { text: 'a', tone: 'info' });
    extra.dispose();
    expect(ownBus.count()).toBe(0);
    expect(box.childElementCount).toBe(0);
    expect(box.className).toBe('');
    expect(removed.mock.calls.length).toBe(added.mock.calls.length);
  });
});

describe('ikone', () => {
  it('bez platna daje zamjensku ikonu za svaki predmet i pamti je', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const textures: ITextureSource = { size: 16, pixels: () => new Uint8ClampedArray(1024) };
    const icons = createIconProvider(textures);
    for (const id of ITEMS.keys()) expect(icons.icon(id)).toMatch(/^data:image/);
    expect(icons.icon(B.PLANKS)).toBe(icons.icon(B.PLANKS));
    expect(icons.icon(B.PLANKS)).toContain(encodeURIComponent(BLOCKS[B.PLANKS]!.color));
  });
});
