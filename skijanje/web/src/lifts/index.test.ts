import { MeshLambertMaterial, Scene } from 'three';
import { expect, it } from 'vitest';
import type { SkierState, SurfaceSample } from '../shared/contracts';
import { loadMountainNode } from '../world/node';
import { createLifts } from './index';

const mountain = loadMountainNode();
const surface: SurfaceSample = { groomed: 1, powder: 0, ice: 0, rock: 0, sdf: 5, lateral: 0 };

function skier(x: number, z: number, speed: number): SkierState {
  const pos = { x, y: mountain.height(x, z), z };
  const ski = { pos, heading: 0, edge: 0, load: 0.5 };
  return {
    mode: 'ski', pos, vel: { x: 0, y: 0, z: 0 }, speed, heading: 0, lean: 0, pitch: 0, roll: 0, normal: { x: 0, y: 1, z: 0 },
    tuck: 0, wedge: 0, crouch: 0, slip: 0, skid: 0, carve: 0, load: 1, surface, airTime: 0, landing: 0, fallReason: null, fallTime: 0,
    polePhase: 0, left: ski, right: ski, distance: 0,
  };
}

function create(): { scene: Scene; lifts: ReturnType<typeof createLifts> } {
  const scene = new Scene();
  // Bez modela lift mora voziti jednako; prikaz tada samo nema dijelova.
  return { scene, lifts: createLifts({ scene, mountain, models: { get: () => null, material: new MeshLambertMaterial() }, quality: 'auto' }) };
}

it('poruka i ukrcaj samo blizu ulaza i pri maloj brzini', () => {
  const { lifts } = create();
  for (const d of mountain.data.lifts) {
    const near = skier(d.queue.x + 2, d.queue.z + 2, 2);
    expect(lifts.prompt(near.pos, 2)?.lift.id).toBe(d.id);
    expect(lifts.prompt(near.pos, 12)).toBeNull();
    expect(lifts.requestBoard({ ...near, mode: 'fallen' })).toBe(false);
    expect(lifts.requestBoard(skier(d.queue.x + 60, d.queue.z, 2))).toBe(false);
    expect(lifts.requestBoard(near)).toBe(true);
    expect(lifts.prompt(near.pos, 2)).toBeNull();
    expect(lifts.requestBoard(near)).toBe(false);
    lifts.skip();
    expect(lifts.takeExit()).not.toBeNull();
    expect(lifts.takeExit()).toBeNull();
    expect(lifts.ride.phase).toBe('none');
  }
});

it('samostalni ukrcaj nakon odustajanja čeka da se igrač odmakne', () => {
  const { lifts } = create();
  const d = mountain.data.lifts[1]!;
  const mark = skier(d.board.x, d.board.z, 1);
  expect(lifts.autoBoard(skier(d.board.x, d.board.z, 6))).toBe(false);
  expect(lifts.autoBoard(mark)).toBe(true);
  lifts.cancel();
  expect(lifts.takeExit()).toBeNull();
  expect(lifts.autoBoard(mark)).toBe(false);
  expect(lifts.autoBoard(skier(d.board.x + 40, d.board.z, 1))).toBe(false);
  expect(lifts.autoBoard(mark)).toBe(true);
});

it('zvučna udaljenost i oslobađanje scene', () => {
  const { scene, lifts } = create();
  const t = mountain.data.lifts[0]!.towers[0]!;
  expect(lifts.nearestDistance({ x: t.x, y: t.y + t.height, z: t.z })).toBeCloseTo(0, 5);
  lifts.update(1 / 60, t);
  expect(scene.children.length).toBeGreaterThan(10);
  lifts.setNight(true);
  lifts.dispose();
  expect(scene.children.length).toBe(0);
});
