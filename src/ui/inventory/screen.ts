import type { GameMode, ISystems, Station } from '../../shared';
import { el, setText, type Cleanup } from '../dom';
import { button, type Screen, type UiContext } from '../context';
import { CraftPanel } from './craft';
import { PackPanel } from './pack';
import { PalettePanel } from './palette';

export interface InventoryScreen extends Screen {
  attach(systems: ISystems | null, mode: GameMode): void;
  /** Sljedeće otvaranje ističe recepte ove postaje. */
  prepareStation(station: Station): void;
}

export function createInventoryScreen(ctx: UiContext, cleanup: Cleanup): InventoryScreen {
  const pack = new PackPanel(ctx, cleanup);
  const craft = new CraftPanel(ctx);
  const palette = new PalettePanel(ctx);
  const side = el('h2', { class: 'mc-title' }, 'Izrada');
  const root = el('section', { class: 'mc-screen mc-screen--page', testid: 'screen-inventory', attrs: { 'aria-label': 'Ranac' } },
    el('div', { class: 'mc-log mc-log--split' },
      el('div', { class: 'mc-split__left' }, pack.root),
      el('div', { class: 'mc-split__right' },
        el('header', { class: 'mc-log__head' }, side, craft.filterToggle,
          button({ label: 'Zatvori', testid: 'btn-close-inventory', icon: 'close', iconOnly: true, kind: 'quiet', onClick: () => ctx.go('game') })),
        craft.root, palette.root)));
  let active = false;
  let creative = false;
  let station: Station | null = null;

  const refresh = (): void => {
    if (!active) return;
    pack.refresh();
    if (!creative) craft.refresh();
  };
  cleanup.add(ctx.bus.on('inventory:changed', refresh));
  cleanup.add(ctx.bus.on('inventory:selected', refresh));

  return {
    root,
    attach(systems, mode) {
      creative = mode === 'creative';
      station = null;
      setText(side, creative ? 'Svi predmeti' : 'Izrada');
      craft.root.hidden = craft.filterToggle.hidden = creative;
      palette.root.hidden = !creative;
      pack.attach(systems?.inventory ?? null, mode);
      craft.attach(systems && !creative ? { inventory: systems.inventory, crafting: systems.crafting } : null);
      palette.attach(systems?.inventory ?? null);
    },
    prepareStation(s) {
      station = s;
    },
    enter() {
      active = true;
      pack.reset();
      craft.open(station);
      station = null;
    },
    leave() {
      active = false;
      pack.reset();
    },
  };
}
