import {
  BEACON_GOAL, BIOMES, HOTBAR_SIZE, itemDef, type GameMode, type HudFrame, type IEventBus, type IIconProvider, type IInventory, type ISystems,
} from '../../shared';
import { el, fromMarkup, setText, type Cleanup } from '../dom';
import { glyph } from '../glyphs';
import { SlotView } from '../inventory/slot';
import type { Toasts } from './feed';
import { GainedFeed } from './feed';
import { Compass } from './compass';
import { VitalsGauge } from './vitals';

const NAME_SECONDS = 1.6;
const STATS_SECONDS = 0.25;
const FULL_PAUSE_MS = 5000;

const AIM = '<svg class="mc-aim" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3v6M27.3 22.5l-5.2-3M4.7 22.5l5.2-3"/><circle cx="16" cy="16" r="1.8"/></svg>';

export class Hud {
  readonly root: HTMLElement;
  /** Crveni rub ostaje iznad svih zaslona, da se šteta vidi i uz otvoren ranac. */
  readonly hurt = el('div', { class: 'mc-hurt', attrs: { 'aria-hidden': 'true' } });
  private readonly vitals = new VitalsGauge();
  private readonly compass = new Compass();
  private readonly gained: GainedFeed;
  private readonly slots: SlotView[] = [];
  private readonly label = el('p', { class: 'mc-label', testid: 'hud-label' });
  private readonly stats = el('p', { class: 'mc-stats', testid: 'hud-stats' });
  private readonly saved = el('p', { class: 'mc-saved', testid: 'hud-saved' }, glyph('quill'), 'Zapisano u dnevnik');
  private readonly feast = el('div', { class: 'mc-feast', testid: 'goal-banner', attrs: { role: 'status' } });
  private inventory: IInventory | null = null;
  private nameLeft = 0;
  private statsLeft = 0;
  private showStats = false;
  private fullAt = -Infinity;
  private savedTimer: ReturnType<typeof setTimeout> | undefined;
  private feastTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly bus: IEventBus, icons: IIconProvider, private readonly toasts: Toasts, onSelect: (slot: number) => void, private readonly cleanup: Cleanup) {
    this.gained = new GainedFeed(icons, cleanup);
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const slot = new SlotView(i, `hotbar-${i}`, icons, `Mjesto ${i + 1}`);
      slot.root.tabIndex = -1;
      slot.root.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        onSelect(i);
      });
      slot.root.append(el('span', { class: 'mc-slot__key', attrs: { 'aria-hidden': 'true' } }, String(i + 1)));
      this.slots.push(slot);
    }
    this.saved.hidden = true;
    this.feast.hidden = true;
    this.stats.hidden = true;
    this.root = el('div', { class: 'mc-hud', testid: 'hud' },
      el('div', { class: 'mc-hud__left' }, this.vitals.root, this.stats, this.saved, this.gained.root),
      this.compass.root, fromMarkup(AIM), this.feast,
      el('div', { class: 'mc-hud__bottom' }, this.label,
        el('div', { class: 'mc-hotbar', testid: 'hotbar', attrs: { role: 'group', 'aria-label': 'Traka za brzi odabir' } }, ...this.slots.map((s) => s.root))));
    this.subscribe();
    cleanup.add(() => {
      clearTimeout(this.savedTimer);
      clearTimeout(this.feastTimer);
    });
  }

  private subscribe(): void {
    const { bus, toasts } = this;
    const on: IEventBus['on'] = (name, handler) => {
      const off = bus.on(name, handler);
      this.cleanup.add(off);
      return off;
    };
    on('inventory:changed', () => this.refreshSlots());
    on('inventory:selected', () => {
      this.refreshSlots();
      this.announceHeld();
    });
    on('item:gained', (e) => this.gained.show(e.item, e.count));
    on('inventory:full', (e) => {
      const now = performance.now();
      if (now - this.fullAt < FULL_PAUSE_MS) return;
      this.fullAt = now;
      toasts.show(`Ranac je pun: ${itemDef(e.item).name} ne stane.`, 'bad');
    });
    on('tool:broken', (e) => toasts.show(`Istrošilo se: ${itemDef(e.item).name}.`, 'bad'));
    on('beacon:lit', (e) => {
      // Zadnji svjetionik slavi se zasebno.
      if (e.total !== BEACON_GOAL) toasts.show(`Svjetionik gori! Život se vraća (${e.total}/${BEACON_GOAL}).`, 'good');
    });
    on('beacon:needsCore', () => toasts.show('Svjetionik traži Srce svjetionika. Izradite ga na postaji.', 'info'));
    on('spawn:set', () => toasts.show('Sidro je bačeno: ovdje se vraćate.', 'good'));
    on('time:nightfall', () => toasts.show('Pada noć. Potražite zaklon ili svjetlo.', 'info'));
    on('time:dawn', (e) => toasts.show(`Sviće ${e.day}. dan.`, 'info'));
    on('player:damaged', () => this.flashHurt());
    on('beacon:goal', (e) => this.celebrate(e.total));
    on('game:saved', (e) => {
      if (!e.auto) toasts.show('Igra je spremljena.', 'good');
      this.saved.hidden = false;
      clearTimeout(this.savedTimer);
      this.savedTimer = setTimeout(() => { this.saved.hidden = true; }, 2200);
    });
  }

  attach(session: { systems: ISystems; mode: GameMode } | null): void {
    const s = session?.systems ?? null;
    this.inventory = s?.inventory ?? null;
    this.vitals.attach(s?.vitals ?? null, s?.clock ?? null, session?.mode === 'survival');
    this.compass.attach(s?.beacons ?? null);
    this.gained.clear();
    this.feast.hidden = true;
    this.refreshSlots();
  }

  setStats(on: boolean): void {
    this.showStats = on;
    this.stats.hidden = !on;
    this.statsLeft = 0;
  }

  update(dt: number, hud: HudFrame): void {
    this.vitals.update(hud.air);
    this.compass.update(dt, hud.pos, hud.yaw);
    if (this.nameLeft > 0) this.nameLeft -= dt;
    if (this.nameLeft <= 0) setText(this.label, hud.targetName ?? '');
    if (!this.showStats) return;
    this.statsLeft -= dt;
    if (this.statsLeft > 0) return;
    this.statsLeft = STATS_SECONDS;
    const { pos, stats } = hud;
    setText(this.stats, `${Math.round(hud.fps)} FPS · Crtanja: ${stats.drawCalls} · Trokuti: ${Math.round(stats.triangles / 1000)} tis.\n${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)} · ${BIOMES[hud.biome].name}`);
  }

  private refreshSlots(): void {
    const inv = this.inventory;
    for (const s of this.slots) {
      s.set(inv?.slots[s.index] ?? null);
      s.root.classList.toggle('is-held', s.index === inv?.selected);
    }
  }

  private announceHeld(): void {
    const held = this.inventory?.held();
    this.nameLeft = held ? NAME_SECONDS : 0;
    if (held) setText(this.label, itemDef(held.item).name);
  }

  /** Dvije jednake animacije naizmjence, jer se ista klasa ne pokreće ponovno. */
  private flashHurt(): void {
    const b = this.hurt.classList.contains('is-a');
    this.hurt.classList.toggle('is-a', !b);
    this.hurt.classList.toggle('is-b', b);
  }

  private celebrate(total: number): void {
    this.toasts.clear();
    this.feast.replaceChildren(glyph('tower'), el('strong', {}, `${total} svjetionika ponovno gori`), el('span', {}, 'Otočje diše. Put je Vaš, a svijet ostaje otvoren.'));
    this.feast.hidden = false;
    clearTimeout(this.feastTimer);
    this.feastTimer = setTimeout(() => { this.feast.hidden = true; }, 10_000);
  }
}
