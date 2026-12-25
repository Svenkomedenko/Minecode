import {
  HOTBAR_SIZE, INVENTORY_SIZE, ITEMS, itemDef, type GameMode, type IEventBus, type IInventory, type ItemId,
  type ItemStack, type Recipe,
} from '../shared';

type Slot = ItemStack | null;

const KIND_ORDER = { tool: 0, food: 1, material: 2, block: 3 } as const;

/** Vraća ispravnu kopiju hrpe ili null; čuva ranac od oštećenih spremljenih podataka. */
function sanitize(value: unknown): Slot {
  if (typeof value !== 'object' || value === null) return null;
  const { item, count, durability } = value as Partial<Record<keyof ItemStack, unknown>>;
  if (typeof item !== 'number' || typeof count !== 'number' || !Number.isFinite(count)) return null;
  const def = ITEMS.get(item);
  const n = Math.floor(count);
  if (!def || n <= 0) return null;
  if (!def.tool) return { item, count: Math.min(n, def.maxStack) };
  const max = def.tool.durability;
  const left = typeof durability === 'number' && Number.isFinite(durability) ? Math.floor(durability) : max;
  return left <= 0 ? null : { item, count: 1, durability: Math.min(left, max) };
}

const isSlot = (slot: number): boolean => Number.isInteger(slot) && slot >= 0 && slot < INVENTORY_SIZE;
const isAmount = (count: number): boolean => Number.isInteger(count) && count > 0;

function countIn(slots: readonly Slot[], item: ItemId): number {
  let n = 0;
  for (const s of slots) if (s?.item === item) n += s.count;
  return n;
}

/** Dodaje na postojeće hrpe, zatim na prazna mjesta (traka ima najniže indekse). Vraća ostatak. */
function addTo(slots: Slot[], item: ItemId, count: number): number {
  const def = itemDef(item);
  let left = count;
  if (!def.tool) {
    for (const s of slots) {
      if (left === 0) return 0;
      if (s?.item !== item) continue;
      const n = Math.min(left, def.maxStack - s.count);
      s.count += n;
      left -= n;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i]) continue;
    const n = Math.min(left, def.maxStack);
    slots[i] = def.tool ? { item, count: n, durability: def.tool.durability } : { item, count: n };
    left -= n;
  }
  return left;
}

/** Uzima od kraja prema početku, da traka ostane puna što dulje. Pozivatelj jamči dovoljnu količinu. */
function takeFrom(slots: Slot[], item: ItemId, count: number): void {
  let left = count;
  for (let i = slots.length - 1; i >= 0 && left > 0; i--) {
    const s = slots[i];
    if (s?.item !== item) continue;
    const n = Math.min(left, s.count);
    s.count -= n;
    left -= n;
    if (s.count === 0) slots[i] = null;
  }
}

export class Inventory implements IInventory {
  private items: Slot[] = Array.from({ length: INVENTORY_SIZE }, () => null);
  private current = 0;

  constructor(private readonly bus: IEventBus, private readonly mode: GameMode) {}

  get slots(): readonly Slot[] {
    return this.items;
  }

  get selected(): number {
    return this.current;
  }

  held(): Slot {
    return this.items[this.current] ?? null;
  }

  select(slot: number): void {
    if (!Number.isInteger(slot) || slot < 0 || slot >= HOTBAR_SIZE || slot === this.current) return;
    this.current = slot;
    this.bus.emit('inventory:selected', { slot });
  }

  add(item: ItemId, count: number): number {
    if (!ITEMS.has(item) || !isAmount(count)) return 0;
    const left = addTo(this.items, item, count);
    if (left < count) {
      this.changed();
      this.bus.emit('item:gained', { item, count: count - left });
    }
    if (left > 0) this.bus.emit('inventory:full', { item });
    return left;
  }

  count(item: ItemId): number {
    return countIn(this.items, item);
  }

  remove(item: ItemId, count: number): boolean {
    if (!isAmount(count) || this.count(item) < count) return false;
    takeFrom(this.items, item, count);
    this.changed();
    return true;
  }

  removeAt(slot: number, count: number): boolean {
    const s = this.items[slot];
    if (!s || !isAmount(count) || s.count < count) return false;
    s.count -= count;
    if (s.count === 0) this.items[slot] = null;
    this.changed();
    return true;
  }

  move(from: number, to: number): void {
    if (!isSlot(from) || !isSlot(to) || from === to) return;
    const a = this.items[from] ?? null;
    const b = this.items[to] ?? null;
    if (!a) return;
    const def = itemDef(a.item);
    if (b && b.item === a.item && !def.tool && b.count < def.maxStack) {
      const n = Math.min(a.count, def.maxStack - b.count);
      b.count += n;
      a.count -= n;
      if (a.count === 0) this.items[from] = null;
    } else {
      this.items[from] = b;
      this.items[to] = a;
    }
    this.changed();
  }

  split(slot: number): void {
    const s = this.items[slot];
    const free = this.items.indexOf(null);
    if (!s || s.count < 2 || free < 0) return;
    const half = Math.floor(s.count / 2);
    s.count -= half;
    this.items[free] = { item: s.item, count: half };
    this.changed();
  }

  setSlot(slot: number, stack: Slot): void {
    if (!isSlot(slot)) return;
    this.items[slot] = sanitize(stack);
    this.changed();
  }

  wearHeld(amount: number): void {
    const s = this.held();
    const tool = s && ITEMS.get(s.item)?.tool;
    if (!s || !tool || this.mode === 'creative' || !(amount > 0)) return;
    s.durability = (s.durability ?? tool.durability) - amount;
    const broken = s.durability <= 0;
    if (broken) this.items[this.current] = null;
    this.changed();
    if (broken) this.bus.emit('tool:broken', { item: s.item });
  }

  sort(): void {
    const rest: ItemStack[] = [];
    for (let i = HOTBAR_SIZE; i < INVENTORY_SIZE; i++) {
      const s = this.items[i];
      if (!s) continue;
      const max = itemDef(s.item).maxStack;
      for (const r of rest) {
        if (r.item !== s.item || r.count >= max) continue;
        const n = Math.min(s.count, max - r.count);
        r.count += n;
        s.count -= n;
        if (s.count === 0) break;
      }
      if (s.count > 0) rest.push(s);
    }
    rest.sort((a, b) =>
      KIND_ORDER[itemDef(a.item).kind] - KIND_ORDER[itemDef(b.item).kind]
      || a.item - b.item || b.count - a.count || (b.durability ?? 0) - (a.durability ?? 0));
    for (let i = HOTBAR_SIZE; i < INVENTORY_SIZE; i++) this.items[i] = rest[i - HOTBAR_SIZE] ?? null;
    this.changed();
  }

  /** Zamjenjuje sastojke izlazom u cijelosti ili ne mijenja ništa. */
  exchange(inputs: Recipe['inputs'], output: Recipe['output']): 'ok' | 'missing' | 'full' {
    for (const i of inputs) if (this.count(i.item) < i.count) return 'missing';
    const next = this.items.map((s) => (s ? { ...s } : null));
    for (const i of inputs) takeFrom(next, i.item, i.count);
    if (addTo(next, output.item, output.count) > 0) return 'full';
    this.items = next;
    this.changed();
    return 'ok';
  }

  serialize(): Slot[] {
    return this.items.map((s) => (s ? { ...s } : null));
  }

  restore(slots: unknown, selected: unknown): void {
    const list: readonly unknown[] = Array.isArray(slots) ? slots : [];
    this.items = Array.from({ length: INVENTORY_SIZE }, (_, i) => sanitize(list[i]));
    this.current = typeof selected === 'number' && Number.isInteger(selected) && selected >= 0 && selected < HOTBAR_SIZE
      ? selected : 0;
  }

  private changed(): void {
    this.bus.emit('inventory:changed', {});
  }
}
