import { BLOCK_INFO, HOTBAR_SIZE, INVENTORY_SIZE, itemDef, type GameMode, type IInventory, type ItemStack } from '../../shared';
import { el, setText, type Cleanup } from '../dom';
import { button, type UiContext } from '../context';
import { SlotView } from './slot';

const DRAG_START = 8;
const DOUBLE_TAP_MS = 380;

interface Drag {
  pointer: number;
  from: number;
  x: number;
  y: number;
  ghost: HTMLImageElement | null;
}

/** Ciljano mjesto za brzi premještaj: najprije ista hrpa s mjestom, zatim prazno mjesto. */
export function quickTarget(inv: IInventory, from: number): number {
  const stack = inv.slots[from];
  if (!stack) return -1;
  const toBar = from >= HOTBAR_SIZE;
  const start = toBar ? 0 : HOTBAR_SIZE;
  const end = toBar ? HOTBAR_SIZE : INVENTORY_SIZE;
  const max = itemDef(stack.item).maxStack;
  let empty = -1;
  for (let i = start; i < end; i++) {
    const s = inv.slots[i];
    if (!s) empty = empty < 0 ? i : empty;
    else if (s.item === stack.item && s.count < max) return i;
  }
  return empty >= 0 ? empty : toBar ? inv.selected : -1;
}

/** Ranac s trakom: dodir ili povlačenje premješta, dvostruki dodir prebacuje u traku i natrag. */
export class PackPanel {
  readonly root: HTMLElement;
  private readonly slots: SlotView[] = [];
  private readonly title = el('strong', { class: 'mc-info__name' });
  private readonly text = el('span', { class: 'mc-info__text' });
  private readonly actions: { split: HTMLButtonElement; swap: HTMLButtonElement; eat: HTMLButtonElement; toss: HTMLButtonElement };
  private inventory: IInventory | null = null;
  private mode: GameMode = 'survival';
  private selected = -1;
  private lastTap = { slot: -1, at: 0 };
  private drag: Drag | null = null;
  private tossArmed = false;

  constructor(private readonly ctx: UiContext, cleanup: Cleanup) {
    for (let i = 0; i < INVENTORY_SIZE; i++) {
      this.slots.push(new SlotView(i, `slot-${i}`, ctx.icons, i < HOTBAR_SIZE ? `Traka ${i + 1}` : `Ranac ${i - HOTBAR_SIZE + 1}`));
    }
    const grid = el('div', { class: 'mc-pack__grid', testid: 'pack-grid', attrs: { role: 'group', 'aria-label': 'Ranac' } }, ...this.slots.slice(HOTBAR_SIZE).map((s) => s.root));
    const bar = el('div', { class: 'mc-pack__grid mc-pack__bar', attrs: { role: 'group', 'aria-label': 'Traka za brzi odabir' } }, ...this.slots.slice(0, HOTBAR_SIZE).map((s) => s.root));
    this.actions = {
      eat: button({ label: 'Pojedi', testid: 'btn-eat', icon: 'bowl', iconOnly: true, onClick: () => this.eat() }),
      split: button({ label: 'Podijeli', testid: 'btn-split', icon: 'split', iconOnly: true, onClick: () => this.withSelected((inv, i) => inv.split(i)) }),
      swap: button({ label: 'Prebaci u traku ili ranac', testid: 'btn-quick-move', icon: 'swap', iconOnly: true, onClick: () => this.quickMove(this.selected) }),
      toss: button({ label: 'Odbaci', testid: 'btn-toss', icon: 'toss', iconOnly: true, onClick: () => this.toss() }),
    };
    const info = el('div', { class: 'mc-info', testid: 'item-info' },
      el('div', { class: 'mc-info__body', attrs: { 'aria-live': 'polite' } }, this.title, this.text),
      this.actions.eat, this.actions.split, this.actions.swap, this.actions.toss,
      button({ label: 'Složi', testid: 'btn-sort', icon: 'sort', iconOnly: true, onClick: () => this.sort() }));
    this.root = el('div', { class: 'mc-pack' }, grid, bar, info);

    // Dodir i miš obrađuju se na pointerup, jer preglednik nakon brzog povlačenja zna progutati click.
    // Ovdje ostaju samo tipkovnica i pomoćna tehnologija (detail = 0).
    this.root.addEventListener('click', (e) => {
      if (e.detail === 0) this.tap(slotFrom(e.target));
    });
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    cleanup.listen<PointerEvent>(window, 'pointermove', (e) => this.onMove(e));
    cleanup.listen<PointerEvent>(window, 'pointerup', (e) => this.onUp(e));
    cleanup.listen<PointerEvent>(window, 'pointercancel', (e) => { if (e.pointerId === this.drag?.pointer) this.endDrag(); });
  }

  attach(inventory: IInventory | null, mode: GameMode): void {
    this.inventory = inventory;
    this.mode = mode;
    this.reset();
  }

  /** Poništava odabir i započeto povlačenje. */
  reset(): void {
    this.endDrag();
    this.selected = -1;
    this.lastTap.slot = -1;
    this.refresh();
  }

  refresh(): void {
    const inv = this.inventory;
    if (!inv) return;
    if (this.selected >= 0 && !inv.slots[this.selected]) this.selected = -1;
    for (const s of this.slots) {
      s.set(inv.slots[s.index] ?? null);
      s.root.classList.toggle('is-picked', s.index === this.selected);
      s.root.classList.toggle('is-held', s.index === inv.selected);
      s.root.setAttribute('aria-pressed', String(s.index === this.selected));
    }
    this.describe(this.selected >= 0 ? inv.slots[this.selected] ?? null : null);
  }

  private describe(stack: ItemStack | null): void {
    this.tossArmed = false;
    this.actions.toss.classList.remove('mc-btn--danger');
    const def = stack ? itemDef(stack.item) : null;
    this.actions.split.disabled = !stack || stack.count < 2;
    this.actions.swap.disabled = !stack;
    this.actions.toss.disabled = !stack;
    this.actions.eat.hidden = !def?.food || this.mode === 'creative';
    if (!stack || !def) {
      setText(this.title, 'Ranac');
      setText(this.text, this.mode === 'creative' ? 'Odaberite mjesto u traci, zatim predmet desno.' : 'Dodirnite predmet, zatim novo mjesto.');
      return;
    }
    setText(this.title, def.name);
    const info = def.info || (BLOCK_INFO[def.id] ?? 'Blok za gradnju.');
    const wear = def.tool ? ` Izdržljivost ${stack.durability ?? def.tool.durability}/${def.tool.durability}.` : '';
    const food = def.food ? ` Sitost +${def.food.food}${def.food.health ? `, snaga +${def.food.health}` : ''}.` : '';
    setText(this.text, `${info}${wear}${food}`);
  }

  private withSelected(action: (inv: IInventory, slot: number) => void): void {
    if (!this.inventory || this.selected < 0) return;
    action(this.inventory, this.selected);
    this.refresh();
  }

  private quickMove(slot: number): void {
    const inv = this.inventory;
    if (!inv) return;
    const to = quickTarget(inv, slot);
    if (to < 0) {
      if (inv.slots[slot]) this.ctx.toast('U rancu nema slobodnog mjesta.', 'info');
      return;
    }
    inv.move(slot, to);
    this.selected = -1;
    this.refresh();
  }

  private eat(): void {
    this.withSelected((inv, slot) => {
      const stack = inv.slots[slot];
      if (stack) this.ctx.bus.emit('item:use', { item: stack.item, slot });
    });
  }

  private sort(): void {
    this.inventory?.sort();
    this.reset();
  }

  /** Odbacivanje je nepovratno, stoga u preživljavanju traži drugi dodir. */
  private toss(): void {
    if (this.selected < 0) return;
    if (this.mode === 'survival' && !this.tossArmed) {
      this.tossArmed = true;
      this.actions.toss.classList.add('mc-btn--danger');
      setText(this.text, 'Predmet se trajno gubi. Dodirnite još jednom za potvrdu.');
      return;
    }
    this.withSelected((inv, slot) => inv.setSlot(slot, null));
  }

  private tap(slot: number): void {
    const inv = this.inventory;
    if (slot < 0 || !inv) return;
    const now = performance.now();
    const double = this.lastTap.slot === slot && now - this.lastTap.at < DOUBLE_TAP_MS;
    this.lastTap = { slot: -1, at: 0 };
    if (double && inv.slots[slot]) {
      this.quickMove(slot);
      return;
    }
    if (this.selected >= 0 && this.selected !== slot) {
      inv.move(this.selected, slot);
      this.selected = -1;
    } else if (this.selected === slot) {
      this.selected = -1;
    } else {
      if (slot < HOTBAR_SIZE) inv.select(slot);
      this.selected = inv.slots[slot] ? slot : -1;
      this.lastTap = { slot, at: now };
    }
    this.refresh();
  }

  private onDown(e: PointerEvent): void {
    if (this.drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const from = slotFrom(e.target);
    if (from >= 0) this.drag = { pointer: e.pointerId, from, x: e.clientX, y: e.clientY, ghost: null };
  }

  private onMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_START) return;
      const stack = this.inventory?.slots[d.from];
      if (!stack) return;
      d.ghost = el('img', { class: 'mc-ghost', attrs: { alt: '', src: this.ctx.icons.icon(stack.item) } });
      this.root.append(d.ghost);
      this.slots[d.from]!.root.classList.add('is-dragged');
    }
    d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -70%)`;
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const dragged = d.ghost !== null;
    this.endDrag();
    const to = slotFrom(document.elementFromPoint(e.clientX, e.clientY));
    if (!dragged) {
      if (to === d.from) this.tap(to);
      return;
    }
    if (to >= 0 && to !== d.from) {
      this.inventory?.move(d.from, to);
      this.selected = -1;
    }
    this.refresh();
  }

  private endDrag(): void {
    if (!this.drag) return;
    this.drag.ghost?.remove();
    this.slots[this.drag.from]!.root.classList.remove('is-dragged');
    this.drag = null;
  }
}

function slotFrom(target: EventTarget | null): number {
  const node = target instanceof Element ? target.closest<HTMLElement>('[data-slot]') : null;
  return node ? Number(node.dataset.slot) : -1;
}
