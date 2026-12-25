import { describe, expect, it } from 'vitest';
import { B, BLOCKS, I, ITEMS, itemDef, type Recipe, type Station } from '../shared';
import { SPECIES } from './creatures/species';
import { RECIPES } from './recipes';
import { GROUND, makeRig, record } from './testing';

const byId = (id: string): Recipe => RECIPES.find((r) => r.id === id)!;

/** Blokovi koje daje samo izrada; ne smiju se podrazumijevati u prirodi. */
const CRAFTED: readonly number[] = [
  B.PLANKS, B.STONE_TILES, B.CLAY_BRICKS, B.SKYGLASS, B.LANTERN, B.WORKSTUMP, B.HEARTH, B.ANCHOR, B.CURTAIN, B.THATCH,
  B.THUNDER_PLATE, B.WOVEN_TEAL, B.WOVEN_CORAL,
];

function reachable(natural: readonly number[]): Set<number> {
  const have = new Set<number>();
  for (;;) {
    const before = have.size;
    let pick = 0;
    for (const id of have) {
      const t = itemDef(id).tool;
      if (t?.kind === 'pick') pick = Math.max(pick, t.tier);
    }
    for (const id of natural) {
      const b = BLOCKS[id]!;
      if (b.minTier <= pick && Number.isFinite(b.hardness)) for (const d of b.drops) if (d.chance > 0) have.add(d.item);
    }
    for (const s of Object.values(SPECIES)) for (const d of s.drops) have.add(d.item);
    for (const r of RECIPES) {
      const station = r.station === null || have.has(r.station === 'hearth' ? B.HEARTH : B.WORKSTUMP);
      if (station && r.inputs.every((i) => have.has(i.item))) have.add(r.output.item);
    }
    if (have.size === before) return have;
  }
}

describe('recepti', () => {
  it('ima ih dovoljno, jedinstveni su i ispravni', () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(18);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
    expect(new Set(RECIPES.map((r) => r.output.item)).size).toBeGreaterThanOrEqual(15);
    for (const r of RECIPES) {
      expect(r.output.count).toBeLessThanOrEqual(itemDef(r.output.item).maxStack);
      expect(new Set(r.inputs.map((i) => i.item)).size).toBe(r.inputs.length);
      for (const i of r.inputs) expect(ITEMS.has(i.item) && i.count > 0).toBe(true);
    }
  });

  it('svi su izlazi i predmeti dostižni uz razine alata i postaje', () => {
    const natural = BLOCKS.map((b) => b.id).filter((id) => !CRAFTED.includes(id));
    const have = reachable(natural);
    for (const r of RECIPES) expect(have, r.id).toContain(r.output.item);
    for (const id of [...Object.values(I), ...CRAFTED]) expect(have, itemDef(id).name).toContain(id);
  });

  it('svaka vrsta drva sama je dovoljna za alat i postaju', () => {
    const logs = [B.TRUNK_WIND, B.TRUNK_EMBER, B.TRUNK_FROST, B.DEADWOOD];
    const rest = BLOCKS.map((b) => b.id).filter((id) => !CRAFTED.includes(id) && !(logs as number[]).includes(id));
    for (const log of logs) expect(reachable([...rest, log])).toContain(I.BEACON_CORE);
  });

  it('prvi svjetionik stane u zalihe zajamčene oko početka', () => {
    const cost = new Map<number, number>();
    const need = (item: number, count: number): void => {
      const r = RECIPES.find((x) => x.output.item === item);
      if (!r) {
        cost.set(item, (cost.get(item) ?? 0) + count);
        return;
      }
      const times = Math.ceil(count / r.output.count);
      for (const i of r.inputs) need(i.item, i.count * times);
    };
    for (const item of [B.HEARTH, I.BEACON_CORE, I.PICK_THUNDER]) need(item, 1);
    expect(cost.get(I.SPARK)).toBeLessThanOrEqual(4);
    expect(cost.get(I.RAW_THUNDER)).toBeLessThanOrEqual(12);
    expect(cost.get(I.EMBER)).toBeLessThanOrEqual(12);
    expect(cost.get(B.GLASS_SAND)).toBeLessThanOrEqual(12);
    expect(cost.get(B.CLOUD_CLAY)).toBeLessThanOrEqual(12);
  });
});

describe('izrada', () => {
  const stations = (s: ReadonlySet<Station>): Station[] => [...s].sort();

  it('prepoznaje postaje u dometu, i nakon postavljanja i uklanjanja', () => {
    const { world, player, sys, run } = makeRig();
    expect(stations(sys.crafting.nearbyStations())).toEqual([]);
    world.setBlock(3, GROUND + 1, 0, B.WORKSTUMP);
    world.setBlock(-14, GROUND + 1, 0, B.HEARTH);
    run(0.6);
    expect(stations(sys.crafting.nearbyStations())).toEqual(['workstump']);
    player.teleport({ x: -11, y: GROUND + 1, z: 0.5 });
    run(0.6);
    expect(stations(sys.crafting.nearbyStations())).toEqual(['hearth']);
    world.setBlock(-14, GROUND + 1, 0, B.AIR);
    run(0.6);
    expect(stations(sys.crafting.nearbyStations())).toEqual([]);
  });

  it('traži sastojke i postaju te troši točno koliko treba', () => {
    const { bus, world, sys } = makeRig();
    const done = record(bus, 'craft:done');
    const pick = byId('pick_wood');
    sys.inventory.add(I.HANDLE, 1);
    sys.inventory.add(B.PLANKS, 6);
    sys.inventory.add(I.FIBER, 1);
    expect(sys.crafting.craft(pick)).toBe(false);
    world.setBlock(1, GROUND + 1, 1, B.WORKSTUMP);
    expect(sys.crafting.craft(pick)).toBe(true);
    expect([I.HANDLE, B.PLANKS, I.FIBER, I.PICK_WOOD].map((i) => sys.inventory.count(i))).toEqual([0, 2, 0, 1]);
    expect(done).toEqual([{ recipe: 'pick_wood', item: I.PICK_WOOD, count: 1 }]);
    expect(sys.crafting.craft(pick)).toBe(false);
  });

  it('odbija izradu koja ne stane i ništa ne gubi', () => {
    const { bus, sys } = makeRig();
    const toast = record(bus, 'ui:toast');
    for (let i = 0; i < 32; i++) sys.inventory.setSlot(i, { item: B.LOAM, count: 50 });
    sys.inventory.setSlot(0, { item: B.TRUNK_WIND, count: 50 });
    const before = JSON.stringify(sys.inventory.slots);
    expect(sys.crafting.craft(byId('planks_wind'))).toBe(false);
    expect(JSON.stringify(sys.inventory.slots)).toBe(before);
    expect(toast).toHaveLength(1);
    // Kad se utroši cijela hrpa, njezino mjesto prima izlaz.
    sys.inventory.setSlot(0, { item: B.TRUNK_WIND, count: 2 });
    expect(sys.crafting.craft(byId('planks_wind'))).toBe(true);
    expect(sys.inventory.slots[0]).toEqual({ item: B.PLANKS, count: 5 });
  });

  it('u kreativnom načinu ne troši', () => {
    const { sys } = makeRig({ mode: 'creative' });
    expect(sys.crafting.craft(byId('beacon_core'))).toBe(true);
    expect(sys.inventory.count(I.BEACON_CORE)).toBe(1);
  });
});
