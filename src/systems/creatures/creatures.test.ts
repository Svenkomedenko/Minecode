import { describe, expect, it } from 'vitest';
import { B, DAY_LENGTH, I, NIGHT_END, NIGHT_START, type CreatureKind, type CreatureState } from '../../shared';
import { GROUND, emptySave, makeRig, record, type FakeWorld, type Rig } from '../testing';
import { hasLineOfSight, isSpacious } from './senses';
import { MAX_HOSTILE, MAX_PASSIVE } from './spawner';

const Y = GROUND + 1;
const NIGHT = (NIGHT_END - NIGHT_START) * DAY_LENGTH;
const atDusk = (day = 1): ReturnType<typeof emptySave> => emptySave({ time: NIGHT_START + 0.001, day });

/** Soba 3x3x2 oko igrača; zid od zavjese na jednoj strani. */
function shelter(w: FakeWorld): void {
  w.fill([-2, Y, -2], [2, Y + 2, 2], B.PLANKS);
  w.fill([-1, Y, -1], [1, Y + 1, 1], B.AIR);
  w.fill([2, Y, 0], [2, Y + 1, 0], B.CURTAIN);
}
const hostile = (r: Rig): CreatureState[] => r.sys.creatures.list.filter((c) => c.hostile);
const distance = (r: Rig, c: CreatureState): number =>
  Math.hypot(c.body.pos.x - r.player.body.pos.x, c.body.pos.z - r.player.body.pos.z);

/** Čeka prvo biće vrste i premješta ga na zadano mjesto. */
function summon(r: Rig, kind: CreatureKind, x: number, z: number): CreatureState {
  for (let i = 0; i < 400; i++) {
    const c = r.sys.creatures.list.find((k) => k.kind === kind);
    if (c) {
      Object.assign(c.body.pos, { x, y: Y + (kind === 'pahuljar' ? 0.6 : 0), z });
      return c;
    }
    r.run(0.5);
  }
  throw new Error(`Nije se pojavilo biće: ${kind}`);
}

describe('naseljavanje', () => {
  it('danju na otvorenom ima samo mirnih bića, unutar granica broja i udaljenosti', () => {
    const r = makeRig();
    const seen = new Set<number>();
    r.run(60, () => {
      for (const c of r.sys.creatures.list) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        expect(distance(r, c)).toBeGreaterThanOrEqual(13.5);
        expect(distance(r, c)).toBeLessThanOrEqual(41);
      }
    });
    expect(hostile(r)).toHaveLength(0);
    expect(r.sys.creatures.list.length).toBeGreaterThan(4);
    expect(r.sys.creatures.list.length).toBeLessThanOrEqual(MAX_PASSIVE);
  });

  it('noću dolaze neprijatelji do granice, a zorom nestaju', () => {
    const r = makeRig({ mode: 'creative', saved: atDusk(9) });
    r.run(60);
    expect(hostile(r).length).toBeGreaterThan(2);
    expect(hostile(r).length).toBeLessThanOrEqual(MAX_HOSTILE);
    r.run(NIGHT - 60 + 12);
    expect(r.sys.clock.isNight).toBe(false);
    expect(hostile(r)).toHaveLength(0);
  });

  it('daleka bića se uklanjaju', () => {
    const r = makeRig();
    r.run(20);
    const ids = new Set(r.sys.creatures.list.map((c) => c.id));
    r.player.teleport({ x: 400, y: Y, z: 400 });
    r.run(1);
    expect(r.sys.creatures.list.some((c) => ids.has(c.id))).toBe(false);
  });

  it('zapelo noćno biće ustupa mjesto novome', () => {
    const r = makeRig({ saved: atDusk(), mode: 'creative' });
    const c = summon(r, 'munjoskok', 25, 0);
    // Zatvoreno u kamenu ćeliju ne može ni vidjeti igrača ni doći do njega.
    r.world.fill([23, Y, -2], [27, Y + 3, 2], B.STORMSTONE);
    r.world.fill([24, Y, -1], [26, Y + 2, 1], B.AIR);
    r.run(30);
    expect(r.sys.creatures.list).toContain(c);
    r.run(60);
    expect(r.sys.creatures.list).not.toContain(c);
  });

  it('špiljska bića nastala danju ne zauzimaju mjesta noćnima', () => {
    // Prostrana dvorana ispod livade, dostupna i danju.
    const r = makeRig({ mode: 'creative', build: (w) => {
      w.island(4);
      w.fill([-40, GROUND - 14, -40], [40, GROUND - 1, 40], B.STORMSTONE);
      w.fill([-39, GROUND - 9, -39], [39, GROUND - 6, 39], B.AIR);
    } });
    r.run(DAY_LENGTH * (NIGHT_START - 0.1));
    expect(hostile(r).length).toBeGreaterThan(0);
    let surfaced = 0;
    r.run(NIGHT * 0.8, () => {
      surfaced = Math.max(surfaced, hostile(r).filter((c) => c.body.pos.y >= GROUND).length);
    });
    expect(surfaced).toBeGreaterThan(0);
  });

  it('munjoskok se javlja u velikoj špilji i danju, ali ne u maloj zatvorenoj sobi', () => {
    const cave = (size: number) => (w: FakeWorld): void => {
      w.island(4, B.STORMSTONE);
      w.fill([-60, GROUND, -60], [60, GROUND + 12, 60], B.STORMSTONE);
      w.fill([18, GROUND + 1, 0], [18 + size, GROUND + 3, size], B.AIR);
    };
    const big = makeRig({ build: cave(18), mode: 'creative' });
    big.run(200);
    expect(hostile(big).length).toBeGreaterThan(0);
    const small = makeRig({ build: cave(9), mode: 'creative' });
    small.run(200);
    expect(hostile(small)).toHaveLength(0);
    // Svjetiljka u špilji sprječava stvaranje.
    const lit = makeRig({
      mode: 'creative',
      build: (w) => {
        cave(18)(w);
        for (let x = 20; x <= 36; x += 5) for (let z = 2; z <= 18; z += 5) w.setBlock(x, GROUND + 1, z, B.LANTERN);
      },
    });
    lit.run(200);
    expect(hostile(lit)).toHaveLength(0);
  });

  it('bića ne padaju s malog otoka', () => {
    const r = makeRig({ build: (w) => w.island(2) });
    r.run(30);
    const before = r.sys.creatures.list.map((c) => c.id);
    expect(before.length).toBeGreaterThan(3);
    r.run(240, () => {
      for (const c of r.sys.creatures.list) expect(c.body.pos.y).toBeGreaterThan(GROUND);
    });
    expect(before.every((id) => r.sys.creatures.list.some((c) => c.id === id))).toBe(true);
  });
});

describe('noć', () => {
  it('na otvorenom ozljeđuje, i to uz vidljivu pripremu', () => {
    const r = makeRig({ saved: atDusk() });
    const hurt = record(r.bus, 'player:damaged');
    const attacks = record(r.bus, 'creature:attack');
    let peak = 0;
    r.run(NIGHT, () => {
      for (const c of hostile(r)) {
        peak = Math.max(peak, c.attack);
        expect(c.attack).toBeGreaterThanOrEqual(0);
      }
      if (r.sys.vitals.dead) r.sys.respawn();
    });
    const byCreatures = hurt.filter((h) => h.cause === 'creature' && h.health > 0);
    expect(byCreatures.length).toBeGreaterThan(3);
    for (const h of byCreatures) {
      expect(h.amount).toBeGreaterThanOrEqual(8);
      expect(h.amount).toBeLessThanOrEqual(16);
    }
    expect(peak).toBeGreaterThan(0.9);
    expect(attacks.length).toBeGreaterThan(0);
  });

  it('u zatvorenom skloništu sa zavjesom nema štete ni bića', () => {
    const r = makeRig({ saved: atDusk(9), build: (w) => { w.island(4); shelter(w); } });
    const hurt = record(r.bus, 'player:damaged');
    let met = 0;
    r.run(NIGHT, () => {
      for (const c of hostile(r)) {
        met = Math.max(met, 1);
        const { x, y, z } = c.body.pos;
        expect(Math.abs(x - 0.5) < 1.6 && Math.abs(z - 0.5) < 1.6 && y < Y + 2).toBe(false);
      }
    });
    expect(met).toBe(1);
    expect(hurt).toHaveLength(0);
  });

  it('uz svjetiljku je sigurno i bez zidova', () => {
    const r = makeRig({ saved: atDusk(9), build: (w) => { w.island(4); w.setBlock(2, Y, 0, B.LANTERN); } });
    const hurt = record(r.bus, 'player:damaged');
    r.run(NIGHT);
    expect(hurt).toHaveLength(0);
  });
});

describe('ponašanje', () => {
  it('udareni pahuljar bježi', () => {
    const r = makeRig({ mode: 'creative' });
    const c = summon(r, 'pahuljar', 3.5, 0.5);
    r.sys.creatures.hit(c.id, 5, { x: 1, y: 0, z: 0 });
    expect(c.hurtAge).toBe(0);
    r.run(3);
    expect(distance(r, c)).toBeGreaterThan(9);
  });

  it('mahovnjak se uvlači u oklop i tada trpi manju štetu', () => {
    const r = makeRig({ mode: 'creative' });
    const c = summon(r, 'mahovnjak', 3.5, 0.5);
    r.sys.creatures.hit(c.id, 10, { x: 1, y: 0, z: 0 });
    expect(c.health).toBe(c.maxHealth - 10);
    r.run(1);
    expect(c.attack).toBe(1);
    r.sys.creatures.hit(c.id, 10, { x: 1, y: 0, z: 0 });
    expect(c.health).toBe(c.maxHealth - 13);
    r.run(8);
    expect(c.attack).toBe(0);
  });

  it('smrt javlja događaj, uklanja biće i daje plijen', () => {
    const r = makeRig({ mode: 'creative' });
    const died = record(r.bus, 'creature:died');
    const c = summon(r, 'pahuljar', 3.5, 0.5);
    r.sys.creatures.hit(c.id, 999, { x: 0, y: 0, z: 1 });
    r.sys.creatures.hit(c.id, 999, { x: 0, y: 0, z: 1 });
    expect(died).toHaveLength(1);
    expect(r.sys.creatures.list).not.toContain(c);
    expect(r.sys.inventory.count(I.DOWN)).toBeGreaterThan(0);
  });

  it('munjoskok skače nakon pripreme, a udarac je prekida', () => {
    const r = makeRig({ saved: atDusk(9) });
    const c = summon(r, 'munjoskok', 5.5, 0.5);
    r.run(4, () => { if (c.attack > 0.3 && c.attack < 1) r.sys.creatures.hit(c.id, 1, { x: 1, y: 0, z: 0 }); });
    expect(c.hurtAge).toBeLessThan(100);
    const attacks = record(r.bus, 'creature:attack');
    r.run(6);
    expect(attacks.some((a) => a.id === c.id)).toBe(true);
  });

  it('maglenka isisava zdravlje iz blizine, a u krug svjetiljke ne ulazi', () => {
    const night = { saved: atDusk(9), build: (w: FakeWorld) => void w.island(4, B.WITHERED) };
    const r = makeRig(night);
    const c = summon(r, 'maglenka', 2, 0.5);
    const attacks = record(r.bus, 'creature:attack');
    let peak = 0;
    r.run(5, () => void (peak = Math.max(peak, c.attack)));
    expect(peak).toBeGreaterThan(0.9);
    expect(attacks.some((a) => a.id === c.id)).toBe(true);

    const lit = makeRig(night);
    lit.world.setBlock(0, Y, 2, B.LANTERN);
    const far = summon(lit, 'maglenka', 12, 0.5);
    lit.run(20, () => expect(Math.hypot(far.body.pos.x - 0.5, far.body.pos.z - 2.5)).toBeGreaterThan(8.5));
  });

  it('zraka pogađa najbliže biće', () => {
    const r = makeRig({ mode: 'creative' });
    const c = summon(r, 'mahovnjak', 0.5, -3.5);
    const eye = { x: 0.5, y: Y + 0.5, z: 0.5 };
    const hit = r.sys.creatures.raycast(eye, { x: 0, y: 0, z: -1 }, 5);
    expect(hit?.creature).toBe(c);
    expect(hit?.distance).toBeCloseTo(3.35, 1);
    expect(r.sys.creatures.raycast(eye, { x: 0, y: 0, z: 1 }, 5)).toBeNull();
    expect(r.sys.creatures.raycast(eye, { x: 0, y: 0, z: -1 }, 2)).toBeNull();
  });
});

describe('osjetila', () => {
  it('zavjesa i zid zaklanjaju, biljka ne', () => {
    const { world } = makeRig();
    const sees = (): boolean => hasLineOfSight(world, 0.5, Y + 0.5, 0.5, 6.5, Y + 0.5, 2.5);
    expect(sees()).toBe(true);
    world.setBlock(3, Y, 1, B.WINDGRASS);
    expect(sees()).toBe(true);
    world.setBlock(3, Y, 1, B.CURTAIN);
    expect(sees()).toBe(false);
  });

  it('razlikuje sklonište od otvorenog prostora', () => {
    const { world } = makeRig();
    expect(isSpacious(world, 0, Y, 0, 400)).toBe(true);
    shelter(world);
    expect(isSpacious(world, 0, Y, 0, 400)).toBe(false);
    world.setBlock(2, Y, 0, B.AIR);
    expect(isSpacious(world, 0, Y, 0, 400)).toBe(true);
  });
});
