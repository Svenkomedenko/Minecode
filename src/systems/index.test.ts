import { describe, expect, it } from 'vitest';
import { B, EventBus, I } from '../shared';
import { createSystems } from './index';
import { FakeWorld, GROUND, emptySave, fakePhysics, makeRig } from './testing';

describe('sustavi', () => {
  it('spremaju i vraćaju cijelo stanje', () => {
    const r = makeRig();
    r.sys.inventory.add(I.PICK_STONE, 1);
    r.sys.inventory.wearHeld(3);
    r.sys.inventory.add(B.LOAM, 70);
    r.sys.inventory.select(2);
    r.world.setBlock(4, GROUND + 1, 4, B.ANCHOR);
    r.bus.emit('block:use', { x: 4, y: GROUND + 1, z: 4, id: B.ANCHOR });
    r.sys.vitals.damage(33, 'fall');
    r.run(30);
    const saved = r.sys.serialize();
    const back = makeRig({ saved: JSON.parse(JSON.stringify(saved)) });
    expect(back.sys.serialize()).toEqual(saved);
    // Spremljeno stanje ne smije dijeliti hrpe sa živim rancem.
    r.sys.inventory.remove(B.LOAM, 70);
    expect(saved.slots[1]?.count).toBe(50);
  });

  it('podnose oštećeno spremljeno stanje', () => {
    const broken = JSON.parse('{"time":"x","day":-3,"health":null,"food":1e9,"selected":99,"slots":{},"spawn":{"x":1},"litBeacons":[{},null]}');
    const { sys, run } = makeRig({ saved: broken });
    expect(sys.serialize()).toMatchObject({ day: 1, health: 100, food: 100, selected: 0, spawn: null, litBeacons: [] });
    run(1);
  });

  it('igra spremljena nakon smrti nastavlja se povratkom', () => {
    const { sys, player, run } = makeRig({ saved: emptySave({ health: 0 }) });
    player.teleport({ x: 30, y: -50, z: 0 });
    run(0.1);
    expect([sys.vitals.dead, sys.vitals.health, player.frozen, player.body.pos.x]).toEqual([false, 100, false, 0.5]);
  });

  it('pri gašenju otpuštaju sve pretplate', () => {
    const bus = new EventBus();
    bus.on('ui:click', () => {});
    const sys = createSystems({ world: new FakeWorld(bus).island(1), bus, physics: fakePhysics, mode: 'survival', saved: null });
    expect(bus.count()).toBeGreaterThan(1);
    sys.dispose();
    expect(bus.count()).toBe(1);
  });
});
