import { describe, expect, it } from 'vitest';
import { B, EventBus, HOTBAR_SIZE, I, INVENTORY_SIZE, itemDef, mulberry32 } from '../shared';
import { Inventory } from './inventory';
import { record } from './testing';

const KNOWN_ITEMS = [B.LOAM, B.PLANKS, I.FIBER, I.BERRIES, I.PICK_WOOD, I.SPEAR_THUNDER];

const make = (): { bus: EventBus; inv: Inventory } => {
  const bus = new EventBus();
  return { bus, inv: new Inventory(bus, 'survival') };
};

describe('ranac', () => {
  it('puni najprije postojeće hrpe, zatim traku, pa ostatak', () => {
    const { inv, bus } = make();
    const gained = record(bus, 'item:gained');
    inv.setSlot(12, { item: B.LOAM, count: 45 });
    expect(inv.add(B.LOAM, 10)).toBe(0);
    expect(inv.slots[12]?.count).toBe(50);
    expect(inv.slots[0]).toEqual({ item: B.LOAM, count: 5 });
    expect(gained).toEqual([{ item: B.LOAM, count: 10 }]);
  });

  it('vraća ostatak i javlja pun ranac', () => {
    const { inv, bus } = make();
    const full = record(bus, 'inventory:full');
    expect(inv.add(B.LOAM, INVENTORY_SIZE * 50 + 7)).toBe(7);
    expect(full).toHaveLength(1);
    expect(inv.count(B.LOAM)).toBe(INVENTORY_SIZE * 50);
  });

  it('alati se ne slažu i čuvaju izdržljivost pri premještanju', () => {
    const { inv } = make();
    inv.add(I.PICK_WOOD, 2);
    expect(inv.slots[0]).toEqual({ item: I.PICK_WOOD, count: 1, durability: 60 });
    inv.wearHeld(13);
    inv.move(0, 1);
    expect([inv.slots[0]?.durability, inv.slots[1]?.durability]).toEqual([60, 47]);
  });

  it('istrošen alat nestaje i javlja se', () => {
    const { inv, bus } = make();
    const broken = record(bus, 'tool:broken');
    inv.add(I.PICK_WOOD, 1);
    inv.wearHeld(59);
    expect(broken).toHaveLength(0);
    inv.wearHeld(1);
    expect(inv.held()).toBeNull();
    expect(broken).toEqual([{ item: I.PICK_WOOD }]);
  });

  it('premješta uz spajanje i zamjenu, dijeli hrpu', () => {
    const { inv } = make();
    inv.setSlot(0, { item: B.LOAM, count: 40 });
    inv.setSlot(1, { item: B.LOAM, count: 30 });
    inv.setSlot(2, { item: I.FIBER, count: 5 });
    inv.move(0, 1);
    expect([inv.slots[0]?.count, inv.slots[1]?.count]).toEqual([20, 50]);
    inv.move(0, 2);
    expect(inv.slots[0]).toEqual({ item: I.FIBER, count: 5 });
    inv.split(0);
    expect([inv.slots[0]?.count, inv.slots[3]]).toEqual([3, { item: I.FIBER, count: 2 }]);
  });

  it('uklanja sve ili ništa', () => {
    const { inv } = make();
    inv.add(I.FIBER, 60);
    expect(inv.remove(I.FIBER, 61)).toBe(false);
    expect(inv.count(I.FIBER)).toBe(60);
    expect(inv.remove(I.FIBER, 55)).toBe(true);
    expect(inv.count(I.FIBER)).toBe(5);
    expect(inv.removeAt(0, -1)).toBe(false);
    expect(inv.removeAt(0, 6)).toBe(false);
  });

  it('razvrstava bez diranja trake', () => {
    const { inv } = make();
    inv.setSlot(0, { item: B.PLANKS, count: 3 });
    inv.setSlot(10, { item: B.PLANKS, count: 30 });
    inv.setSlot(20, { item: B.PLANKS, count: 30 });
    inv.setSlot(31, { item: I.PICK_WOOD, count: 1, durability: 9 });
    inv.sort();
    expect(inv.slots[0]).toEqual({ item: B.PLANKS, count: 3 });
    expect(inv.slots.slice(HOTBAR_SIZE, HOTBAR_SIZE + 4)).toEqual([
      { item: I.PICK_WOOD, count: 1, durability: 9 }, { item: B.PLANKS, count: 50 }, { item: B.PLANKS, count: 10 }, null,
    ]);
  });

  it('nakon slučajnih radnji čuva sve količine', () => {
    const { inv } = make();
    const rng = mulberry32(99);
    const expected = new Map<number, number>();
    const change = (item: number, n: number): void => void expected.set(item, (expected.get(item) ?? 0) + n);
    const at = (): number => Math.floor(rng() * (INVENTORY_SIZE + 2)) - 1;
    for (let i = 0; i < 6000; i++) {
      const item = KNOWN_ITEMS[Math.floor(rng() * KNOWN_ITEMS.length)]!;
      const n = 1 + Math.floor(rng() * 70);
      switch (Math.floor(rng() * 7)) {
        case 0: change(item, n - inv.add(item, n)); break;
        case 1: if (inv.remove(item, n)) change(item, -n); break;
        case 2: {
          const slot = at();
          const s = inv.slots[slot];
          const id = s?.item;
          if (inv.removeAt(slot, n) && id !== undefined) change(id, -n);
          break;
        }
        case 3: inv.split(at()); break;
        case 4: inv.sort(); break;
        case 5: {
          const inputs = [{ item, count: n }];
          if (inv.exchange(inputs, { item: B.THATCH, count: 9 }) === 'ok') {
            change(item, -n);
            change(B.THATCH, 9);
          }
          break;
        }
        default: inv.move(at(), at());
      }
      expect(inv.slots).toHaveLength(INVENTORY_SIZE);
      for (const s of inv.slots) {
        if (!s) continue;
        expect(s.count > 0 && s.count <= itemDef(s.item).maxStack).toBe(true);
        expect(itemDef(s.item).tool !== undefined).toBe(s.durability !== undefined);
      }
      for (const [id, total] of expected) expect(inv.count(id)).toBe(total);
    }
  });

  it('sprema, vraća i odbacuje neispravne podatke', () => {
    const { inv } = make();
    inv.add(I.PICK_WOOD, 1);
    inv.wearHeld(5);
    inv.add(B.LOAM, 7);
    inv.select(3);
    const other = make().inv;
    other.restore(JSON.parse(JSON.stringify(inv.serialize())), inv.selected);
    expect(other.slots).toEqual(inv.slots);
    expect(other.selected).toBe(3);

    other.restore([
      { item: 9999, count: 3 }, { item: B.LOAM, count: -4 }, { item: B.LOAM, count: 900 }, 'x', { item: I.PICK_WOOD, count: 5, durability: 1e9 },
      { item: B.LOAM, count: NaN }, { item: I.PICK_WOOD, count: 1, durability: 0 },
    ], 77);
    expect(other.slots.filter(Boolean)).toEqual([{ item: B.LOAM, count: 50 }, { item: I.PICK_WOOD, count: 1, durability: 60 }]);
    expect(other.slots).toHaveLength(INVENTORY_SIZE);
    expect(other.selected).toBe(0);
    other.restore(null, undefined);
    expect(other.slots.every((s) => s === null)).toBe(true);
  });
});
