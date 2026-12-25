import type { ISystems, SystemsDeps } from '../shared';
import { Beacons } from './beacons';
import { Clock } from './clock';
import { Crafting } from './crafting';
import { Creatures } from './creatures/creatures';
import { Inventory } from './inventory';
import { Landmarks } from './landmarks';
import { HomePoint } from './respawn';
import { Vitals } from './vitals';

export { RECIPES } from './recipes';

export function createSystems({ world, bus, physics, mode, saved }: SystemsDeps): ISystems {
  const inventory = new Inventory(bus, mode);
  const clock = new Clock(bus);
  if (saved) {
    inventory.restore(saved.slots, saved.selected);
    clock.restore(saved.time, saved.day);
  }
  const landmarks = new Landmarks(world, bus);
  const crafting = new Crafting(inventory, landmarks, bus, mode);
  const beacons = new Beacons(world, bus, inventory, mode, saved?.litBeacons);
  const vitals = new Vitals(bus, inventory, mode, (x, y, z) => beacons.warms(x, y, z));
  if (saved) vitals.restore(saved.health, saved.food);
  const home = new HomePoint(world, bus, saved?.spawn);
  const creatures = new Creatures({ world, bus, physics, mode, inventory, vitals, clock, beacons, landmarks });

  const respawn = (): void => {
    home.returnPlayer();
    vitals.revive();
    bus.emit('player:respawned', {});
  };
  // Igra spremljena nakon smrti nastavlja se povratkom, a ne zaslonom smrti.
  let reviveOnStart = vitals.dead;

  const offVoid = bus.on('player:void', () => {
    if (mode === 'creative') home.returnPlayer();
    else vitals.damage(vitals.health, 'void');
  });

  return {
    inventory,
    crafting,
    vitals,
    creatures,
    clock,
    beacons,
    attachPlayer(player) {
      crafting.attach(player);
      beacons.attach(player);
      vitals.attach(player);
      home.attach(player);
      creatures.attach(player);
    },
    update(dt) {
      if (reviveOnStart) {
        reviveOnStart = false;
        respawn();
      }
      clock.update(dt);
      vitals.update(dt);
      crafting.update(dt);
      creatures.update(dt);
      beacons.update(dt);
      home.update();
    },
    respawn,
    serialize: () => ({
      time: clock.time,
      day: clock.day,
      health: vitals.health,
      food: vitals.food,
      selected: inventory.selected,
      slots: inventory.serialize(),
      spawn: home.anchor && { ...home.anchor },
      litBeacons: beacons.lit.map((b) => ({ ...b })),
    }),
    dispose() {
      offVoid();
      home.dispose();
      vitals.dispose();
      beacons.dispose();
      landmarks.dispose();
      creatures.list.length = 0;
    },
  };
}
