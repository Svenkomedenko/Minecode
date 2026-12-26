import { describe, expect, it } from 'vitest';
import { B, BEACON_GOAL, BEACON_RADIUS, I, chunkKey, toChunk } from '../shared';
import { GROUND, emptySave, makeRig, record, type FakeWorld } from './testing';

const Y = GROUND + 1;
const withered = (w: FakeWorld): void => {
  w.island(4, B.WITHERED);
  w.setBlock(0, Y, 0, B.BEACON_OFF);
  // Dva suha stabla, jedno na rubu chunka.
  w.fill([8, Y, 8], [8, Y + 4, 8], B.DEADWOOD);
  w.fill([15, Y, -5], [15, Y + 3, -5], B.DEADWOOD);
  w.sites = [{ x: 0, y: Y, z: 0 }, { x: 50, y: Y, z: 0 }, { x: 300, y: Y, z: 0 }];
};
const use = (r: ReturnType<typeof makeRig>, id: number = B.BEACON_OFF): void =>
  r.bus.emit('block:use', { x: 0, y: Y, z: 0, id });

function witheredInReach(w: FakeWorld): number {
  let n = 0;
  for (let x = -BEACON_RADIUS; x <= BEACON_RADIUS; x++) {
    for (let z = -BEACON_RADIUS; z <= BEACON_RADIUS; z++) {
      if (x * x + z * z <= BEACON_RADIUS ** 2 && w.getBlock(x, GROUND, z) === B.WITHERED) n++;
    }
  }
  return n;
}

describe('svjetionici', () => {
  it('bez Srca se ne pale, sa Srcem se pale jednom', () => {
    const r = makeRig({ build: withered });
    const needs = record(r.bus, 'beacon:needsCore');
    const lit = record(r.bus, 'beacon:lit');
    use(r);
    expect([needs.length, r.world.getBlock(0, Y, 0)]).toEqual([1, B.BEACON_OFF]);
    r.sys.inventory.add(I.BEACON_CORE, 2);
    use(r);
    use(r, B.BEACON_ON);
    expect(r.world.getBlock(0, Y, 0)).toBe(B.BEACON_ON);
    expect(lit).toEqual([{ x: 0, y: Y, z: 0, total: 1 }]);
    expect(r.sys.inventory.count(I.BEACON_CORE)).toBe(1);
    expect([r.sys.beacons.isProtected(10, 10), r.sys.beacons.isProtected(30, 0)]).toEqual([true, false]);
  });

  it('val oživljava tlo, stabla i biljke unutar 8 sekundi, svaki chunk u malo okvira', () => {
    const r = makeRig({ build: withered, mode: 'creative' });
    r.player.teleport({ x: 1.5, y: Y, z: 1.5 });
    const frames = new Map<string, Set<number>>();
    let frame = 0;
    let busiest = 0;
    let last = 0;
    r.bus.on('block:changed', ({ x, z }) => {
      const key = chunkKey(toChunk(x), toChunk(z));
      frames.set(key, (frames.get(key) ?? new Set()).add(frame));
    });
    use(r);
    last = r.world.edits;
    const watch = (): void => {
      frame++;
      busiest = Math.max(busiest, r.world.edits - last);
      last = r.world.edits;
    };
    r.run(2, watch);
    expect(witheredInReach(r.world)).toBeGreaterThan(200);
    r.run(6, watch);
    expect(witheredInReach(r.world)).toBe(0);
    expect(r.world.getBlock(5, GROUND, 5)).toBe(B.MOSS_TEAL);
    expect(r.world.getBlock(-5, GROUND, 5)).toBe(B.MOSS_AMBER);
    expect(r.world.getBlock(26, GROUND, 0)).toBe(B.WITHERED);
    expect(r.world.count(B.DEADWOOD)).toBe(0);
    expect(r.world.getBlock(8, Y + 6, 8)).toBe(B.LEAF_WIND);
    expect(r.world.getBlock(16, Y + 3, -5)).toBe(B.LEAF_WIND);
    expect(r.world.count(B.WINDGRASS) + r.world.count(B.CLOUDBERRY)).toBeGreaterThan(50);
    expect(busiest).toBeLessThanOrEqual(160);
    for (const f of frames.values()) expect(f.size).toBeLessThanOrEqual(7);
  });

  it('prekinuti val dovršava se nakon ponovnog učitavanja igre', () => {
    const r = makeRig({ build: withered });
    r.sys.inventory.add(I.BEACON_CORE, 1);
    use(r);
    r.run(0.1);
    const left = witheredInReach(r.world);
    expect(left).toBeGreaterThan(0);
    const saved = JSON.parse(JSON.stringify(r.sys.serialize()));
    r.sys.dispose();
    const again = makeRig({ saved, build: (w) => r.world.chunks.forEach((c, k) => w.chunks.set(k, c)) });
    expect(again.sys.beacons.lit).toEqual([{ x: 0, y: Y, z: 0 }]);
    again.run(3);
    expect(witheredInReach(again.world)).toBe(0);
    expect(again.world.count(B.DEADWOOD)).toBe(0);
    expect(again.world.getBlock(8, Y + 6, 8)).toBe(B.LEAF_WIND);
  });

  it('chunk otpušten usred vala dovršava se kad se vrati', () => {
    const r = makeRig({ build: withered, mode: 'creative' });
    use(r);
    const blocks = r.world.unload(1, 0);
    r.run(9);
    // Susjedi čekaju zbog krošanja, a sam chunk nije učitan.
    r.world.load(1, 0, blocks);
    r.run(3);
    expect(witheredInReach(r.world)).toBe(0);
  });

  it('usklađuje stanje i blokove nakon nagloga prekida', () => {
    const ahead = makeRig({ build: withered, saved: emptySave({ litBeacons: [{ x: 0, y: Y, z: 0 }] }) });
    expect(ahead.world.getBlock(0, Y, 0)).toBe(B.BEACON_ON);
    const behind = makeRig({ build: withered });
    const blocks = behind.world.unload(0, 0);
    blocks[blocks.indexOf(B.BEACON_OFF)] = B.BEACON_ON;
    behind.world.load(0, 0, blocks);
    expect(behind.sys.beacons.lit).toEqual([{ x: 0, y: Y, z: 0 }]);
    // Chunkovi oko igrača učitani su prije sustava i za njih ne stiže chunk:loaded.
    const early = makeRig({ build: (w) => {
      withered(w);
      w.setBlock(0, Y, 0, B.BEACON_ON);
    } });
    expect(early.sys.beacons.lit).toEqual([{ x: 0, y: Y, z: 0 }]);
  });

  it('kompas pokazuje najbliži neupaljeni i širi potragu', () => {
    const r = makeRig({ build: withered, mode: 'creative' });
    expect(r.sys.beacons.nearestUnlit(0, 0)?.x).toBe(0);
    use(r);
    expect(r.sys.beacons.nearestUnlit(0, 0)?.x).toBe(50);
    r.world.sites = [r.world.sites[2]!];
    r.run(2.5);
    expect(r.sys.beacons.nearestUnlit(0, 0)?.x).toBe(300);
  });

  it('peti svjetionik ispunjava cilj, a blizina liječi', () => {
    const four = Array.from({ length: BEACON_GOAL - 1 }, (_, i) => ({ x: 500 * (i + 1), y: Y, z: 0 }));
    const r = makeRig({ build: withered, saved: emptySave({ litBeacons: four, health: 40, food: 30 }) });
    const goal = record(r.bus, 'beacon:goal');
    r.sys.inventory.add(I.BEACON_CORE, 1);
    use(r);
    expect(goal).toEqual([{ total: BEACON_GOAL }]);
    r.player.teleport({ x: 3.5, y: Y, z: 0.5 });
    r.run(10);
    expect(r.sys.vitals.health).toBeGreaterThan(45);
  });
});
