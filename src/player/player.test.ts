import { describe, expect, it } from 'vitest';
import { B, EventBus, I, IS_SOLID, itemDef, mulberry32, type GameMode, type InputFrame } from '../shared';
import { createPlayer } from './index';
import { TestCreatures, TestInventory, TestWorld, input, record } from './testWorld';

const DOWN = -Math.PI / 2;

function setup(world: TestWorld, mode: GameMode = 'survival', pos = { x: 0.5, y: 1, z: 0.5 }) {
  const bus = new EventBus();
  const inventory = new TestInventory();
  const creatures = new TestCreatures();
  const player = createPlayer({ world, bus, inventory, creatures, mode });
  player.teleport(pos);
  const run = (seconds: number, patch: Partial<InputFrame> = {}, dt = 1 / 60): void => {
    for (let i = 0; i < Math.round(seconds / dt); i++) player.update(dt, input(patch));
  };
  return { world, bus, inventory, creatures, player, run };
}

const floor = (id: number = B.STORMSTONE): TestWorld => new TestWorld().fill(-40, 40, 0, 0, -40, 40, id);

describe('kretanje', () => {
  it('hoda oko 4.4 i trči oko 6.4 blokova u sekundi, jednako pri 30 i 60 FPS', () => {
    for (const dt of [1 / 60, 1 / 30, 0.1]) {
      const { player, run } = setup(floor());
      run(1, { moveZ: 1 }, dt);
      const z = player.body.pos.z;
      run(2, { moveZ: 1 }, dt);
      expect((z - player.body.pos.z) / 2).toBeCloseTo(4.4, 1);
      expect(player.sprinting).toBe(false);
      run(1, { moveZ: 1, sprint: true }, dt);
      const s = player.body.pos.z;
      run(1, { moveZ: 1, sprint: true }, dt);
      expect(s - player.body.pos.z).toBeCloseTo(6.4, 1);
      expect(player.sprinting).toBe(true);
      run(0.6, {}, dt);
      expect(Math.hypot(player.body.vel.x, player.body.vel.z)).toBeLessThan(0.05);
    }
  });

  it('smjerovi prate yaw, a dijagonala nije brža', () => {
    const { player, run } = setup(floor());
    player.yaw = Math.PI / 2;
    run(2, { moveZ: 1 });
    expect(player.body.pos.x).toBeLessThan(-6);
    expect(player.body.pos.z).toBeCloseTo(0.5, 5);
    player.teleport({ x: 0.5, y: 1, z: 0.5 });
    player.yaw = 0;
    run(2, { moveX: 1, moveZ: 1 });
    expect(player.body.pos.x).toBeGreaterThan(3);
    expect(player.body.pos.z).toBeLessThan(-3);
    expect(Math.hypot(player.body.vel.x, player.body.vel.z)).toBeCloseTo(4.4, 2);
  });

  it('pogled: desno smanjuje yaw, pitch je ograničen', () => {
    const { player } = setup(floor());
    player.update(0.016, input({ lookX: 0.5, lookY: 9 }));
    expect(player.yaw).toBeCloseTo(-0.5, 6);
    expect(player.pitch).toBeLessThan(Math.PI / 2);
    expect(player.pitch).toBeGreaterThan(1.5);
  });

  it.each([1 / 120, 1 / 60, 1 / 30, 0.1])('skok je visok oko 1.25 i prelazi 1, a ne 2 bloka (dt %f)', (dt) => {
    const { player, run, bus } = setup(floor());
    const jumps = record(bus, 'player:jump');
    const lands = record(bus, 'player:land');
    run(dt, {}, dt);
    let top = 0;
    for (let t = 0; t < 1; t += dt) {
      player.update(dt, input({ jump: t === 0 }));
      top = Math.max(top, player.body.pos.y - 1);
    }
    expect(top).toBeGreaterThan(1.1);
    expect(top).toBeLessThan(1.26);
    expect(jumps).toHaveLength(1);
    expect(lands).toHaveLength(1);
    expect(lands[0]!.fall).toBeCloseTo(1.25, 1);

    const one = setup(floor().fill(-40, 40, 1, 1, -40, -3, B.LOAM));
    one.run(2, { moveZ: 1, jump: true }, dt);
    expect(one.player.body.pos.z).toBeLessThan(-3);
    const two = setup(floor().fill(-40, 40, 1, 2, -40, -3, B.LOAM));
    two.run(3, { moveZ: 1, jump: true, sprint: true }, dt);
    expect(two.player.body.pos.z).toBeCloseTo(-1.7, 5);
  });

  it('držanje skoka ponavlja skok', () => {
    const { run, bus } = setup(floor());
    const jumps = record(bus, 'player:jump');
    run(2, { jump: true });
    expect(jumps.length).toBeGreaterThanOrEqual(3);
  });

  it('dopušta skok malo nakon ruba i pritisak malo prije doskoka', () => {
    const late = setup(new TestWorld().fill(0, 0, 10, 10, 0, 0, B.LOAM), 'survival', { x: 0.5, y: 11, z: 0.5 });
    const jumps = record(late.bus, 'player:jump');
    late.run(0.05);
    while (late.player.body.onGround) late.player.update(1 / 60, input({ moveZ: 1 }));
    late.run(0.05, { moveZ: 1 });
    late.player.update(1 / 60, input({ jump: true }));
    late.run(0.5, { jump: true });
    expect(jumps).toHaveLength(1);

    const early = setup(floor(), 'survival', { x: 0.5, y: 3, z: 0.5 });
    const again = record(early.bus, 'player:jump');
    while (early.player.body.pos.y > 1.5) early.player.update(1 / 60, input());
    early.player.update(1 / 60, input({ jump: true }));
    early.run(0.3);
    expect(again).toHaveLength(1);
  });

  it('automatski skok radi samo na zahtjev i samo za visinu 1', () => {
    const wall = (h: number): TestWorld => floor().fill(-40, 40, 1, h, -8, -3, B.LOAM);
    const off = setup(wall(1));
    off.run(2, { moveZ: 1 });
    expect(off.player.body.pos.y).toBe(1);
    const on = setup(wall(1));
    let highest = 0;
    for (let i = 0; i < 75; i++) {
      const before = on.player.body.pos.y;
      on.player.update(1 / 60, input({ moveZ: 1, autoJump: true }));
      highest = Math.max(highest, on.player.body.pos.y - before);
    }
    expect(on.player.body.pos.y).toBe(2);
    expect(highest).toBeLessThan(0.15);
    const high = setup(wall(2));
    const jumps = record(high.bus, 'player:jump');
    high.run(2, { moveZ: 1, autoJump: true });
    expect(jumps).toHaveLength(0);
    // Niski strop: skok ne bi uspio, pa se ni ne pokušava.
    const low = setup(wall(1).fill(-5, 5, 3, 3, -8, 5, B.LOAM));
    const lowJumps = record(low.bus, 'player:jump');
    low.run(1, { moveZ: 1, autoJump: true });
    expect(lowJumps).toHaveLength(0);
  });

  it('javlja stvarnu visinu pada, a voda je poništava', () => {
    const dry = setup(floor(), 'survival', { x: 0.5, y: 21, z: 0.5 });
    const lands = record(dry.bus, 'player:land');
    dry.run(3, {}, 0.1);
    expect(lands).toHaveLength(1);
    expect(lands[0]!.fall).toBeCloseTo(20, 5);
    expect(lands[0]!.block).toBe(B.STORMSTONE);

    for (const depth of [1, 3]) {
      const wet = setup(floor().fill(-5, 5, 1, depth, -5, 5, B.WATER), 'survival', { x: 0.5, y: 25, z: 0.5 });
      const wetLands = record(wet.bus, 'player:land');
      const splashes = record(wet.bus, 'player:splash');
      wet.run(4);
      expect(wetLands.every((l) => l.fall < 1)).toBe(true);
      expect(splashes).toEqual([{ entering: true }]);
    }
  });

  it('teleport usred pada briše brzinu i visinu', () => {
    const { player, run, bus } = setup(floor(), 'survival', { x: 0.5, y: 40, z: 0.5 });
    const lands = record(bus, 'player:land');
    run(1);
    player.teleport({ x: 3.5, y: 2, z: 3.5 });
    expect(player.body.vel).toEqual({ x: 0, y: 0, z: 0 });
    run(1);
    expect(lands[0]!.fall).toBeCloseTo(1, 5);
  });

  it('javlja prazninu jednom do teleportiranja', () => {
    const { player, run, bus } = setup(new TestWorld(), 'survival', { x: 0.5, y: 5, z: 0.5 });
    const voids = record(bus, 'player:void');
    run(8);
    expect(voids).toHaveLength(1);
    player.teleport({ x: 0.5, y: 0, z: 0.5 });
    run(4);
    expect(voids).toHaveLength(2);
  });

  it('koraci slijede prijeđeni put', () => {
    const { player, run, bus } = setup(floor());
    const steps = record(bus, 'player:step');
    run(3, { moveZ: 1 });
    expect(steps).toHaveLength(Math.floor((0.5 - player.body.pos.z) / 2.1));
    expect(steps[0]).toEqual({ block: B.STORMSTONE, sprinting: false });
    const n = steps.length;
    run(2);
    expect(steps).toHaveLength(n);
  });

  it('oprezan hod ne pada s ruba', () => {
    const { player, run } = setup(new TestWorld().fill(-1, 1, 0, 0, -1, 1, B.LOAM));
    run(4, { moveZ: 1, moveX: 0.7, descend: true });
    expect(player.body.pos.y).toBe(1);
    run(1, { moveZ: 1 });
    expect(player.body.pos.y).toBeLessThan(0);
  });

  it('u nasumičnom terenu nikad nije u bloku', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const rnd = mulberry32(seed);
      const w = new TestWorld();
      for (let x = -14; x <= 14; x++)
        for (let z = -14; z <= 14; z++) {
          const wall = Math.abs(x) === 14 || Math.abs(z) === 14;
          w.fill(x, x, 0, wall ? 12 : Math.floor(rnd() * 3), z, z, B.LOAM);
          if (!wall && rnd() < 0.2) w.put(x, 4, z, B.LOAM);
          if (!wall && rnd() < 0.2 && w.getBlock(x, 1, z) === B.AIR) w.fill(x, x, 1, 2, z, z, B.WATER);
        }
      const { player } = setup(w, seed % 2 ? 'survival' : 'creative', { x: 0.5, y: 6, z: 0.5 });
      let cmd = input();
      for (let i = 0; i < 2000; i++) {
        if (i % 15 === 0)
          cmd = input({
            moveX: rnd() * 2 - 1, moveZ: rnd() * 2 - 0.5, lookX: (rnd() - 0.5) * 0.3, jump: rnd() < 0.4, autoJump: rnd() < 0.5,
            sprint: rnd() < 0.5, descend: rnd() < 0.2, toggleFly: rnd() < 0.02,
          });
        player.update([1 / 144, 1 / 60, 1 / 30, 0.1][Math.floor(rnd() * 4)]!, cmd);
        const { pos } = player.body;
        for (const ox of [-0.29999, 0.29999])
          for (const oz of [-0.29999, 0.29999])
            for (const oy of [1e-5, 0.9, 1.74999])
              expect(IS_SOLID[w.getBlock(Math.floor(pos.x + ox), Math.floor(pos.y + oy), Math.floor(pos.z + oz))]).toBe(0);
      }
    }
  });
});

describe('voda i let', () => {
  /** Jezero dubine 4 s obalom na -Z strani; bank je visina obale iznad gornjeg bloka vode. */
  const lake = (bank: number): TestWorld =>
    floor().fill(-10, 10, 1, 4 + bank, -10, 10, B.STORMSTONE).fill(-3, 3, 1, 4, -3, 3, B.WATER).fill(-3, 3, 5, 9, -3, 3, B.AIR);

  it('pluta s glavom iznad vode i ne podrhtava', () => {
    const { player, run } = setup(lake(0), 'survival', { x: 0.5, y: 2, z: 0.5 });
    run(6);
    expect(player.body.submerged).toBe(false);
    expect(player.body.inWater).toBe(true);
    const y = player.body.pos.y;
    run(1);
    expect(player.body.pos.y).toBeCloseTo(y, 3);
  });

  it('pliva sporije, roni i izranja', () => {
    const { player, run } = setup(lake(0), 'survival', { x: 0.5, y: 3.5, z: 2.5 });
    run(1, { moveZ: 1 });
    expect(2.5 - player.body.pos.z).toBeLessThan(2.7);
    run(1.5, { descend: true });
    expect(player.body.pos.y).toBeLessThan(1.6);
    expect(player.body.submerged).toBe(true);
    run(2, { jump: true });
    expect(player.body.submerged).toBe(false);
  });

  it.each([0, 1])('izlazi na obalu visine %i skokom i automatski', (bank) => {
    for (const patch of [{ jump: true }, { autoJump: true }])
      for (const dt of [1 / 60, 1 / 30]) {
        const { player, run } = setup(lake(bank), 'survival', { x: 0.5, y: 3.5, z: 0.5 });
        for (let t = 0; t < 4 && player.body.pos.z > -4; t += dt) run(dt, { moveZ: 1, ...patch }, dt);
        run(0.5, {}, dt);
        expect(player.body.pos.z).toBeLessThan(-4);
        expect(player.body.pos.y).toBe(5 + bank);
      }
  });

  it('ne iskače na obalu visine 2', () => {
    const { player, run } = setup(lake(2), 'survival', { x: 0.5, y: 3.5, z: 0.5 });
    run(4, { moveZ: 1, jump: true });
    expect(player.body.pos.y).toBeLessThan(5);
  });

  it('let postoji samo u kreativnom načinu, a slijetanje ga gasi', () => {
    const s = setup(floor());
    s.player.update(1 / 60, input({ toggleFly: true }));
    expect(s.player.flying).toBe(false);

    const { player, run, bus } = setup(floor(), 'creative');
    const lands = record(bus, 'player:land');
    run(0.1);
    player.update(1 / 60, input({ toggleFly: true }));
    run(0.5);
    expect(player.flying).toBe(true);
    run(1, { jump: true });
    const y = player.body.pos.y;
    expect(y).toBeGreaterThan(6);
    run(1);
    const hover = player.body.pos.y;
    run(1);
    expect(player.body.pos.y).toBeCloseTo(hover, 2);
    run(3, { descend: true });
    expect(player.flying).toBe(false);
    expect(player.body.pos.y).toBe(1);
    expect(lands).toHaveLength(0);
  });
});

describe('kopanje', () => {
  const digTime = (id: number, held?: number): { time: number; s: ReturnType<typeof setup> } => {
    const s = setup(floor(id));
    if (held !== undefined) s.inventory.setSlot(0, { item: held, count: 1 });
    s.player.pitch = DOWN;
    let time = 0;
    while (s.world.getBlock(0, 0, 0) === id && time < 60) {
      s.player.update(1 / 60, input({ primary: true }));
      time += 1 / 60;
    }
    return { time, s };
  };

  it('trajanje slijedi tvrdoću, vrstu i razinu alata', () => {
    expect(digTime(B.LOAM).time).toBeCloseTo(0.8, 1);
    expect(digTime(B.LOAM, I.SHOVEL_STONE).time).toBeCloseTo(0.2, 1);
    expect(digTime(B.LOAM, I.PICK_STONE).time).toBeCloseTo(0.8, 1);
    expect(digTime(B.STORMSTONE).time).toBeCloseTo(9.6, 1);
    expect(digTime(B.STORMSTONE, I.PICK_WOOD).time).toBeCloseTo(3.2 / 2.2, 1);
    expect(digTime(B.STORMSTONE, I.AXE_WOOD).time).toBeCloseTo(9.6, 1);
    expect(digTime(B.ORE_THUNDER, I.PICK_WOOD).time).toBeCloseTo((4 / 2.2) * 3, 1);
  });

  it('plijen traži razinu alata, a alat se troši', () => {
    const bare = digTime(B.STORMSTONE).s;
    expect(bare.inventory.count(B.STORMSTONE)).toBe(0);
    const pick = digTime(B.STORMSTONE, I.PICK_WOOD).s;
    expect(pick.inventory.count(B.STORMSTONE)).toBe(1);
    expect(pick.inventory.worn).toBe(1);
    expect(digTime(B.ORE_THUNDER, I.PICK_WOOD).s.inventory.count(I.RAW_THUNDER)).toBe(0);
    expect(digTime(B.ORE_THUNDER, I.PICK_STONE).s.inventory.count(I.RAW_THUNDER)).toBe(1);
  });

  it('neuništivi blok ostaje, u oba načina', () => {
    for (const mode of ['survival', 'creative'] as const) {
      const s = setup(floor(B.BEACON_OFF), mode);
      s.player.pitch = DOWN;
      s.run(3, { primary: true });
      expect(s.world.getBlock(0, 0, 0)).toBe(B.BEACON_OFF);
      expect(s.player.breakProgress).toBe(0);
    }
  });

  it('šalje udarce oko 4 puta u sekundi i jedan završetak', () => {
    const s = setup(floor(B.TRUNK_WIND));
    const hits = record(s.bus, 'block:hit');
    const broken = record(s.bus, 'block:broken');
    s.player.pitch = DOWN;
    s.run(1.9, { primary: true });
    expect(hits.length).toBeGreaterThanOrEqual(7);
    expect(hits.length).toBeLessThanOrEqual(9);
    expect(broken).toHaveLength(0);
    expect(s.player.breakProgress).toBeCloseTo(0.95, 1);
    s.run(0.12, { primary: true });
    expect(broken).toEqual([{ x: 0, y: 0, z: 0, id: B.TRUNK_WIND }]);
  });

  it('napredak se poništava otpuštanjem, promjenom cilja i alata', () => {
    const s = setup(floor(B.TRUNK_WIND));
    s.player.pitch = DOWN;
    s.run(1, { primary: true });
    s.player.update(1 / 60, input());
    expect(s.player.breakProgress).toBe(0);
    s.run(1, { primary: true });
    s.player.update(1 / 60, input({ primary: true, hotbarSelect: 3 }));
    expect(s.player.breakProgress).toBeLessThan(0.05);
    s.run(1, { primary: true });
    s.player.update(1 / 60, input({ primary: true, lookY: 0.7 }));
    expect(s.player.target).not.toMatchObject({ x: 0, y: 0, z: 0 });
    expect(s.player.breakProgress).toBeLessThan(0.05);
  });

  it('biljka iznad iskopanog bloka pada uz svoj plijen', () => {
    const s = setup(floor(B.LOAM).put(0, 1, -2, B.CLOUDBERRY));
    const broken = record(s.bus, 'block:broken');
    s.world.put(0, 0, -1, B.AIR);
    s.player.pitch = -0.95;
    // Kroz udubinu se cilja bok bloka ispod biljke.
    s.run(0.1);
    expect(s.player.target).toMatchObject({ x: 0, y: 0, z: -2 });
    s.run(1, { primary: true });
    expect(broken.map((b) => b.id)).toEqual([B.LOAM, B.CLOUDBERRY]);
    expect(s.world.getBlock(0, 1, -2)).toBe(B.AIR);
    expect(s.inventory.count(I.BERRIES)).toBeGreaterThan(0);
  });

  it('u kreativnom načinu ruši odmah, uz razmak i bez plijena', () => {
    const s = setup(new TestWorld().fill(-2, 2, 0, 20, -2, 2, B.ANCIENT), 'creative', { x: 0.5, y: 21, z: 0.5 });
    const broken = record(s.bus, 'block:broken');
    s.player.pitch = DOWN;
    s.player.update(1 / 60, input({ primary: true }));
    expect(broken).toHaveLength(1);
    s.run(1, { primary: true });
    expect(broken.length).toBeGreaterThanOrEqual(4);
    expect(broken.length).toBeLessThanOrEqual(6);
    expect(s.inventory.count(B.ANCIENT)).toBe(0);
    expect(s.inventory.worn).toBe(0);
  });
});

describe('udarac', () => {
  it('pogađa biće ispred bloka uz razmak i štetu alata', () => {
    const s = setup(floor().fill(-3, 3, 1, 3, -4, -4, B.LEAF_WIND));
    const c = s.creatures.spawn(0.5, 1.2, -1.5);
    const attacks = record(s.bus, 'player:attack');
    s.player.pitch = -0.2;
    s.run(1, { primary: true });
    expect(s.creatures.hits).toEqual(Array.from({ length: 3 }, () => ({ id: c.id, damage: 5 })));
    expect(attacks).toHaveLength(3);
    s.inventory.setSlot(0, { item: I.SPEAR_STONE, count: 1 });
    s.run(0.5, { primary: true });
    expect(s.creatures.hits.at(-1)!.damage).toBe(itemDef(I.SPEAR_STONE).tool!.damage);
    expect(s.inventory.worn).toBe(1);
    // Biće nestane: zid iza njega ne smije se početi kopati odmah.
    s.creatures.list.length = 0;
    s.player.update(1 / 60, input({ primary: true }));
    expect(s.player.breakProgress).toBe(0);
    s.run(0.4, { primary: true });
    expect(s.world.getBlock(0, 2, -4)).toBe(B.LEAF_WIND);
  });

  it('biće iza bloka je zaklonjeno, a iza trave nije', () => {
    const wall = setup(floor().fill(-3, 3, 1, 3, -2, -2, B.LOAM));
    wall.creatures.spawn(0.5, 1.8, -2.5);
    wall.run(0.2, { primary: true });
    expect(wall.creatures.hits).toHaveLength(0);
    const grass = setup(floor().fill(-3, 3, 1, 3, -2, -2, B.WINDGRASS));
    grass.creatures.spawn(0.5, 1.8, -2);
    grass.run(0.2, { primary: true });
    expect(grass.creatures.hits).toHaveLength(1);
  });

  it('zamah u prazno javlja se jednom po pritisku', () => {
    const s = setup(floor());
    const attacks = record(s.bus, 'player:attack');
    s.player.pitch = 1;
    s.run(1, { primary: true });
    expect(attacks).toEqual([{ hit: false }]);
  });
});

describe('uporaba i postavljanje', () => {
  const withBlocks = (w: TestWorld, id: number, mode: GameMode = 'survival', count = 20) => {
    const s = setup(w, mode);
    s.inventory.setSlot(0, { item: id, count });
    return s;
  };

  it('postavlja uz normalu, troši predmet i ponavlja pri držanju', () => {
    const s = withBlocks(floor(), B.PLANKS);
    const placed = record(s.bus, 'block:placed');
    s.player.pitch = -0.6;
    s.player.update(1 / 60, input({ secondary: true }));
    expect(placed).toEqual([{ x: 0, y: 1, z: -2, id: B.PLANKS }]);
    expect(s.inventory.count(B.PLANKS)).toBe(19);
    s.run(0.15, { secondary: true });
    expect(placed).toHaveLength(1);
    s.run(0.1, { secondary: true });
    expect(placed).toHaveLength(2);
  });

  it('u kreativnom načinu ne troši', () => {
    const s = withBlocks(floor(), B.PLANKS, 'creative');
    s.player.pitch = -0.6;
    s.player.update(1 / 60, input({ secondary: true }));
    expect(s.world.getBlock(0, 1, -2)).toBe(B.PLANKS);
    expect(s.inventory.count(B.PLANKS)).toBe(20);
  });

  it('ne postavlja u igrača (osim zavjese) ni u biće', () => {
    const s = withBlocks(floor(), B.PLANKS);
    s.player.pitch = DOWN;
    s.run(0.3, { secondary: true });
    expect(s.world.getBlock(0, 1, 0)).toBe(B.AIR);
    s.inventory.setSlot(0, { item: B.CURTAIN, count: 1 });
    s.run(0.1, { secondary: true });
    expect(s.world.getBlock(0, 1, 0)).toBe(B.CURTAIN);

    const c = withBlocks(floor(), B.PLANKS);
    c.creatures.spawn(0.5, 1, -1.5);
    c.player.pitch = -0.6;
    c.run(0.3, { secondary: true });
    expect(c.world.getBlock(0, 1, -2)).toBe(B.AIR);
  });

  it('skokom i držanjem gradi stup pod sobom', () => {
    const s = withBlocks(floor(), B.PLANKS);
    s.player.pitch = DOWN;
    s.run(5, { jump: true, secondary: true }, 1 / 30);
    expect(s.player.body.pos.y).toBeGreaterThan(5);
  });

  it('biljku pred sobom prepisuje, a sadi samo na odgovarajuće tlo', () => {
    const over = withBlocks(floor(B.LOAM).put(0, 1, -2, B.WINDGRASS), B.PLANKS);
    over.player.pitch = -0.4;
    over.player.update(1 / 60, input({ secondary: true }));
    expect(over.world.getBlock(0, 1, -2)).toBe(B.PLANKS);

    const plant = (soil: number, id: number): number => {
      const s = withBlocks(floor(soil), id);
      s.player.pitch = -0.6;
      s.player.update(1 / 60, input({ secondary: true }));
      return s.world.getBlock(0, 1, -2);
    };
    expect(plant(B.LOAM, B.FROSTBELL)).toBe(B.FROSTBELL);
    expect(plant(B.WITHERED, B.WINDGRASS)).toBe(B.WINDGRASS);
    expect(plant(B.STORMSTONE, B.FROSTBELL)).toBe(B.AIR);
    expect(plant(B.STORMSTONE, B.GLOWCAP)).toBe(B.GLOWCAP);
    expect(plant(B.PLANKS, B.GLOWCAP)).toBe(B.AIR);
  });

  it('ne postavlja izvan visine svijeta ni u neučitani chunk', () => {
    const top = setup(new TestWorld().fill(-5, 5, 63, 63, -5, 5, B.LOAM), 'survival', { x: 0.5, y: 64, z: 0.5 });
    top.inventory.setSlot(0, { item: B.PLANKS, count: 5 });
    top.player.pitch = -0.6;
    top.run(0.3, { secondary: true });
    expect(top.inventory.count(B.PLANKS)).toBe(5);
    const edge = withBlocks(floor(), B.PLANKS);
    edge.player.teleport({ x: 0.5, y: 1, z: 0.5 });
    edge.world.fill(-3, 3, 0, 0, -3, -1, B.AIR);
    edge.world.unloaded.add('0,-1');
    edge.player.pitch = -0.9;
    edge.run(0.3, { secondary: true });
    expect(edge.inventory.count(B.PLANKS)).toBe(20);
  });

  it('gradi most pred sobom kad zraka ništa ne pogodi', () => {
    for (const [yaw, x, z] of [[0, 0, -1], [Math.PI / 2, -1, 0], [Math.PI, 0, 1], [-Math.PI / 2, 1, 0]] as const) {
      const s = withBlocks(new TestWorld().put(0, 5, 0, B.LOAM), B.PLANKS);
      s.player.teleport({ x: 0.5, y: 6, z: 0.5 });
      s.player.yaw = yaw;
      s.run(0.1);
      s.player.pitch = -0.3;
      s.run(0.1, { secondary: true });
      expect(s.world.getBlock(x, 5, z)).toBe(B.AIR);
      s.player.pitch = -0.6;
      expect(s.player.target).toBeNull();
      s.run(0.1, { secondary: true });
      expect(s.world.getBlock(x, 5, z)).toBe(B.PLANKS);
    }
  });

  it('hodom i držanjem gradnje prelazi prazninu', () => {
    const s = withBlocks(new TestWorld().put(0, 5, 0, B.LOAM), B.PLANKS);
    s.player.teleport({ x: 0.5, y: 6, z: 0.5 });
    s.player.pitch = -0.7;
    s.run(5, { moveZ: 1, descend: true, secondary: true }, 1 / 30);
    expect(s.player.body.pos.y).toBe(6);
    expect(s.player.body.pos.z).toBeLessThan(-4);
  });

  it('interaktivni blok reagira na pritisak i ne ponavlja se', () => {
    const s = withBlocks(floor().put(0, 1, -2, B.WORKSTUMP), B.PLANKS);
    const uses = record(s.bus, 'block:use');
    s.player.pitch = -0.4;
    s.run(1, { secondary: true });
    expect(uses).toEqual([{ x: 0, y: 1, z: -2, id: B.WORKSTUMP }]);
    expect(s.inventory.count(B.PLANKS)).toBe(20);
    s.run(0.1);
    s.run(0.1, { secondary: true });
    expect(uses).toHaveLength(2);
    s.run(0.1);
    s.run(0.1, { secondary: true, descend: true });
    expect(uses).toHaveLength(2);
    expect(s.inventory.count(B.PLANKS)).toBe(19);
  });

  it('hrana reagira na pritisak i svaku sekundu držanja', () => {
    const s = withBlocks(floor(), I.BERRIES);
    const uses = record(s.bus, 'item:use');
    s.run(0.9, { secondary: true });
    expect(uses).toEqual([{ item: I.BERRIES, slot: 0 }]);
    s.run(0.2, { secondary: true });
    expect(uses).toHaveLength(2);
    expect(s.inventory.count(I.BERRIES)).toBe(20);
  });
});

describe('stanje igrača', () => {
  it('frozen zaustavlja unos i kopanje, ali ne i gravitaciju', () => {
    const s = setup(floor(B.TRUNK_WIND));
    s.player.pitch = DOWN;
    s.run(1, { primary: true });
    s.player.frozen = true;
    s.run(1, { moveZ: 1, lookX: 1, primary: true, hotbarSelect: 4 });
    expect(s.player.breakProgress).toBe(0);
    expect(s.player.yaw).toBe(0);
    expect(s.inventory.selected).toBe(0);
    expect(s.player.body.pos.z).toBeCloseTo(0.5, 6);
    s.player.teleport({ x: 0.5, y: 5, z: 0.5 });
    s.run(1);
    expect(s.player.body.pos.y).toBe(1);
  });

  it('serialize i restore vraćaju položaj, pogled i let', () => {
    const s = setup(floor(), 'creative');
    s.player.restore({ pos: { x: 4, y: 9, z: -3 }, yaw: 1, pitch: -0.5, flying: true });
    expect(s.player.serialize()).toEqual({ pos: { x: 4, y: 9, z: -3 }, yaw: 1, pitch: -0.5, flying: true });
    expect(s.player.eye.y).toBeCloseTo(10.58, 6);
    const survival = setup(floor());
    survival.player.restore({ pos: { x: 4, y: 9, z: -3 }, yaw: 1, pitch: 0, flying: true });
    expect(survival.player.flying).toBe(false);
  });

  it('kotačić kruži po traci', () => {
    const s = setup(floor());
    s.player.update(1 / 60, input({ hotbarStep: -1 }));
    expect(s.inventory.selected).toBe(7);
    s.player.update(1 / 60, input({ hotbarStep: 2 }));
    expect(s.inventory.selected).toBe(1);
    s.player.update(1 / 60, input({ hotbarSelect: 5 }));
    expect(s.inventory.selected).toBe(5);
  });

  it('dispose ne ostavlja pretplate', () => {
    const s = setup(floor());
    const before = s.bus.count();
    s.player.dispose();
    expect(s.bus.count()).toBe(before);
  });
});

describe('cilj na mjestu dodira', () => {
  // Pogled je vodoravan, a dodir je dolje desno: pogađa pod na (1, 0, -2).
  const aim = { x: 0.5, y: -1 };

  it('držanje kopa blok pod prstom, a ne na sredini zaslona', () => {
    const s = setup(floor(B.LOAM));
    s.run(3, { primary: true, aim });
    expect(s.world.getBlock(1, 0, -2)).toBe(B.AIR);
  });

  it('kratak dodir postavlja jedan blok na dodirnutu plohu', () => {
    const s = setup(floor());
    s.inventory.slots[0] = { item: B.PLANKS, count: 5 };
    s.player.update(1 / 60, input({ secondary: true, aim }));
    s.run(0.5);
    expect(s.world.getBlock(1, 1, -2)).toBe(B.PLANKS);
    expect(s.inventory.slots[0]!.count).toBe(4);
  });

  it('smjer prati okret pogleda', () => {
    const s = setup(floor(B.LOAM));
    s.player.yaw = Math.PI / 2;
    s.run(3, { primary: true, aim });
    expect(s.world.getBlock(-2, 0, -1)).toBe(B.AIR);
  });

  it('kratak dodir bića je udarac i ne gradi iza njega', () => {
    const s = setup(floor());
    s.inventory.slots[0] = { item: B.PLANKS, count: 5 };
    s.creatures.spawn(0.5, 1.8, -1.5);
    s.player.update(1 / 60, input({ secondary: true, aim: { x: 0, y: 0 } }));
    expect(s.creatures.hits).toHaveLength(1);
    expect(s.inventory.slots[0]!.count).toBe(5);
  });
});
