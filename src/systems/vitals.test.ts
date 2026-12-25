import { describe, expect, it } from 'vitest';
import { B, DAY_LENGTH, I, NIGHT_END, NIGHT_START } from '../shared';
import { GROUND, emptySave, makeRig, record } from './testing';

/** Bez bića, da ne utječu na zdravlje. */
const barren = { build: (w: { island(r: number, s: number): unknown }): void => void w.island(3, B.GLASS_SAND) };

describe('sitost i zdravlje', () => {
  it('sitost u mirovanju traje oko 15 minuta, a trčanje je troši brže', () => {
    const idle = makeRig(barren);
    idle.run(60);
    const used = 100 - idle.sys.vitals.food;
    expect((100 / used) * 60).toBeGreaterThan(840);
    expect((100 / used) * 60).toBeLessThan(960);
    const run = makeRig(barren);
    run.player.sprinting = true;
    run.run(60);
    expect(100 - run.sys.vitals.food).toBeGreaterThan(used * 2);
    run.bus.emit('block:hit', { x: 0, y: 0, z: 0, id: B.LOAM });
    const before = run.sys.vitals.food;
    run.bus.emit('player:jump', {});
    expect(run.sys.vitals.food).toBeLessThan(before);
  });

  it('dobro nahranjen igrač ozdravljuje, a između 0 i 60 ne', () => {
    const fed = makeRig({ ...barren, saved: emptySave({ health: 50, food: 90 }) });
    fed.run(20);
    expect(fed.sys.vitals.health).toBeCloseTo(60, 0);
    const lean = makeRig({ ...barren, saved: emptySave({ health: 50, food: 40 }) });
    lean.run(20);
    expect(lean.sys.vitals.health).toBe(50);
  });

  it('glad oduzima zdravlje, ali ne ispod 10', () => {
    const { sys, run, bus } = makeRig({ ...barren, saved: emptySave({ health: 14, food: 0 }) });
    const died = record(bus, 'player:died');
    run(60);
    expect(sys.vitals.health).toBe(10);
    expect(died).toHaveLength(0);
  });

  it('jede hranu samo kad ima smisla', () => {
    const { sys, bus } = makeRig({ ...barren, saved: emptySave({ food: 50, health: 80 }) });
    const ate = record(bus, 'player:ate');
    sys.inventory.add(I.STEW, 3);
    bus.emit('item:use', { item: I.STEW, slot: 0 });
    expect([sys.vitals.food, sys.vitals.health, sys.inventory.count(I.STEW)]).toEqual([100, 98, 2]);
    bus.emit('item:use', { item: I.STEW, slot: 0 });
    expect([sys.vitals.health, sys.inventory.count(I.STEW)]).toEqual([100, 1]);
    bus.emit('item:use', { item: I.STEW, slot: 0 });
    expect(sys.inventory.count(I.STEW)).toBe(1);
    bus.emit('item:use', { item: I.STEW, slot: 5 });
    expect(ate).toHaveLength(2);
  });
});

describe('ozljede', () => {
  it('pad do 4 bloka i pad u vodu ne ozljeđuju', () => {
    const { sys, bus } = makeRig(barren);
    const land = (fall: number, inWater = false): void => bus.emit('player:land', { fall, block: B.LOAM, inWater });
    land(4);
    land(30, true);
    expect(sys.vitals.health).toBe(100);
    land(6);
    const small = 100 - sys.vitals.health;
    land(8);
    expect(100 - sys.vitals.health - small).toBeCloseTo(small * 2);
  });

  it('utapanje počinje nakon 15 sekundi, a zrak se vraća', () => {
    const { sys, player, run } = makeRig(barren);
    player.body.submerged = true;
    run(14.5);
    expect(sys.vitals.health).toBe(100);
    run(4);
    expect(sys.vitals.health).toBeLessThan(90);
    player.body.submerged = false;
    run(4);
    expect(sys.vitals.air).toBe(1);
  });

  it('nakon udarca bića slijedi kratka neranjivost', () => {
    const { sys, run } = makeRig(barren);
    sys.vitals.damage(10, 'creature');
    sys.vitals.damage(10, 'creature');
    expect(sys.vitals.health).toBe(90);
    run(1);
    sys.vitals.damage(10, 'creature');
    expect(sys.vitals.health).toBe(80);
  });

  it('umire točno jednom i vraća se bez gubitka ranca', () => {
    const { sys, bus, player } = makeRig({ ...barren, saved: emptySave({ food: 30 }) });
    const died = record(bus, 'player:died');
    const back = record(bus, 'player:respawned');
    sys.inventory.add(I.FIBER, 12);
    player.teleport({ x: 9, y: -30, z: 9 });
    bus.emit('player:void', {});
    bus.emit('player:void', {});
    sys.vitals.damage(5, 'fall');
    expect(died).toEqual([{ cause: 'void' }]);
    expect([sys.vitals.dead, player.frozen]).toEqual([true, true]);
    sys.respawn();
    expect([sys.vitals.dead, player.frozen, sys.vitals.health, sys.vitals.food]).toEqual([false, false, 100, 60]);
    expect(sys.inventory.count(I.FIBER)).toBe(12);
    expect(player.body.pos).toEqual({ x: 0.5, y: GROUND + 1, z: 0.5 });
    expect(back).toHaveLength(1);
  });

  it('kreativni način ne poznaje štetu ni glad', () => {
    const { sys, bus, player, run } = makeRig({ ...barren, mode: 'creative' });
    bus.emit('player:land', { fall: 40, block: B.LOAM, inWater: false });
    player.body.submerged = true;
    run(40);
    player.teleport({ x: 9, y: -30, z: 9 });
    bus.emit('player:void', {});
    expect([sys.vitals.health, sys.vitals.food, sys.vitals.dead]).toEqual([100, 100, false]);
    expect(player.body.pos.y).toBe(GROUND + 1);
  });
});

describe('mjesto povratka', () => {
  const kill = (r: ReturnType<typeof makeRig>): void => {
    r.sys.vitals.damage(1000, 'fall');
    r.sys.respawn();
  };

  it('vraća na sidro, a kad ga nema na početak', () => {
    const r = makeRig(barren);
    const set = record(r.bus, 'spawn:set');
    r.world.setBlock(20, GROUND + 1, 20, B.ANCHOR);
    r.bus.emit('block:use', { x: 20, y: GROUND + 1, z: 20, id: B.ANCHOR });
    expect(set).toHaveLength(1);
    kill(r);
    expect(r.player.body.pos).toEqual({ x: 20.5, y: GROUND + 2, z: 20.5 });
    r.world.setBlock(20, GROUND + 1, 20, B.AIR);
    kill(r);
    expect(r.player.body.pos).toEqual({ x: 0.5, y: GROUND + 1, z: 0.5 });
    expect(r.sys.serialize().spawn).toBeNull();
  });

  it('traži najbliže sigurno mjesto kad je ono iznad sidra zazidano', () => {
    const r = makeRig(barren);
    r.world.setBlock(20, GROUND + 1, 20, B.ANCHOR);
    r.world.setBlock(20, GROUND + 3, 20, B.PLANKS);
    r.bus.emit('block:use', { x: 20, y: GROUND + 1, z: 20, id: B.ANCHOR });
    kill(r);
    const p = r.player.body.pos;
    expect(p.y).toBe(GROUND + 1);
    expect(Math.hypot(p.x - 20.5, p.z - 20.5)).toBeCloseTo(1);
  });

  it('čeka učitavanje dalekog sidra prije provjere', () => {
    const r = makeRig(barren);
    r.world.setBlock(40, GROUND + 1, 40, B.ANCHOR);
    r.bus.emit('block:use', { x: 40, y: GROUND + 1, z: 40, id: B.ANCHOR });
    r.world.setBlock(40, GROUND + 1, 40, B.AIR);
    const blocks = r.world.unload(2, 2);
    kill(r);
    expect(r.player.body.pos.x).toBe(40.5);
    r.run(1);
    expect(r.player.body.pos.x).toBe(40.5);
    r.world.load(2, 2, blocks);
    r.run(0.1);
    expect(r.player.body.pos.x).toBe(0.5);
  });

  it('raskopan početak dobiva podlogu', () => {
    const r = makeRig(barren);
    r.world.fill([-8, 0, -8], [8, GROUND, 8], B.AIR);
    kill(r);
    expect(r.world.getBlock(0, GROUND, 0)).toBe(B.THATCH);
  });
});

describe('vrijeme', () => {
  it('novi svijet počinje ujutro; noć i dani javljaju se jednom po ciklusu', () => {
    const { sys, bus, run } = makeRig(barren);
    const dusk = record(bus, 'time:nightfall');
    const dawn = record(bus, 'time:dawn');
    expect(sys.clock.time).toBeLessThan(0.1);
    expect([sys.clock.isNight, sys.clock.day]).toEqual([false, 1]);
    run(DAY_LENGTH * (NIGHT_START - 0.02));
    expect([sys.clock.isNight, dusk.length]).toEqual([true, 1]);
    run(DAY_LENGTH * (NIGHT_END - NIGHT_START));
    expect([sys.clock.isNight, sys.clock.day]).toEqual([false, 2]);
    run(DAY_LENGTH);
    expect(dusk).toEqual([{ day: 1 }, { day: 2 }]);
    expect(dawn).toEqual([{ day: 2 }, { day: 3 }]);
  });
});
