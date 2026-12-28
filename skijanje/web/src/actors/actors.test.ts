import { readFileSync } from 'node:fs';
import { Bone, BufferAttribute, BufferGeometry, Group, MeshBasicMaterial, Scene, Skeleton, SkinnedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import type { IMountain, LiftRide, SkierState, SkiPose } from '../shared/contracts';
import { createCrowd, createSkierActor, type ActorModels } from './index';
import { bone, BONE_COUNT, BONES, SHIN, THIGH } from './kostur';
import { SkierPose } from './pose';

const ski = (k: number): SkiPose => ({ pos: { x: 0.15 * k, y: 0, z: 0 }, heading: 0, edge: 0, load: 0.5 });
function state(o: Partial<SkierState> = {}): SkierState {
  return {
    mode: 'ski', pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: -(o.speed ?? 0) }, speed: 0, heading: 0, lean: 0, pitch: 0, roll: 0, normal: { x: 0, y: 1, z: 0 },
    tuck: 0, wedge: 0, crouch: 0, slip: 0, skid: 0, carve: 0, load: 1, surface: { groomed: 1, powder: 0, ice: 0, rock: 0, sdf: 9, lateral: 0 },
    airTime: 0, landing: 0, fallReason: null, fallTime: 0, polePhase: 0, left: ski(-1), right: ski(1), distance: 0, ...o,
  };
}
function run(o: Partial<SkierState>, ride: LiftRide | null = null, seconds = 2): SkierPose {
  const p = new SkierPose();
  const s = state(o);
  for (let i = 0; i < seconds * 60; i++) p.update(1 / 60, s, { first: false, ride });
  return p;
}
const at = (p: SkierPose, name: Parameters<typeof bone>[0]): [number, number, number] => {
  const j = bone(name) * 7;
  return [p.bones[j] ?? NaN, p.bones[j + 1] ?? NaN, p.bones[j + 2] ?? NaN];
};
const gap = (a: readonly number[], b: readonly number[]): number => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

const STATES: Record<string, Partial<SkierState>> = {
  mirno: {}, spust: { speed: 14 }, plug: { speed: 5, wedge: 1 }, zavoj: { speed: 16, lean: 0.8 }, cucanj: { speed: 25, tuck: 1 }, skok: { mode: 'air', airTime: 1, speed: 15 },
  pad: { mode: 'fallen' }, kotrljanje: { mode: 'fallen', speed: 12 }, udar: { speed: 12, load: 3, crouch: 1 }, odguraj: { speed: 2, polePhase: 0.4 },
};

describe('kostur', () => {
  it('odgovara mirnom položaju u modelu', () => {
    const j: unknown = JSON.parse(readFileSync(new URL('../../../shared/modeli/modeli.json', import.meta.url), 'utf8'));
    const list = (j as { skier: { bones: { name: string; rest: [number, number, number] }[] } }).skier.bones;
    expect(list.map((b) => b.name)).toEqual(BONES.map((b) => b[0]));
    list.forEach((b, i) => expect(gap(b.rest, BONES[i]?.slice(1) as number[])).toBeLessThan(1e-3));
  });
});

describe('položaj tijela', () => {
  for (const [name, o] of Object.entries(STATES)) {
    it(`${name}: konačne vrijednosti, udovi stalne duljine`, () => {
      const p = run(o);
      expect(p.bones.every(Number.isFinite)).toBe(true);
      for (const s of ['L', 'R'] as const) {
        expect(gap(at(p, `thigh${s}`), at(p, `shin${s}`))).toBeCloseTo(THIGH, 2);
        expect(gap(at(p, `shin${s}`), at(p, `foot${s}`))).toBeCloseTo(SHIN, 1);
        expect(gap(at(p, `upperArm${s}`), at(p, `foreArm${s}`))).toBeCloseTo(0.285, 2);
      }
      for (let b = 0; b < BONE_COUNT; b++) expect(Math.hypot(...p.bones.slice(b * 7 + 3, b * 7 + 7))).toBeCloseTo(1, 3);
    });
  }

  it('čučanj spušta glavu, a zavoj je naginje na unutarnju stranu', () => {
    const base = at(run({ speed: 14 }), 'head');
    expect(at(run({ speed: 14, tuck: 1 }), 'head')[1]).toBeLessThan(base[1] - 0.35);
    expect(at(run({ speed: 14, lean: 0.6 }), 'head')[0]).toBeGreaterThan(0.4);
    expect(at(run({ speed: 14, lean: -0.6 }), 'head')[0]).toBeLessThan(-0.4);
  });

  it('na sjedalu su kukovi iza stopala i 0,5 m iznad njih', () => {
    const ride: LiftRide = { phase: 'riding', lift: null, progress: 0.5, remaining: 5, feet: { x: 0, y: 0, z: 0 }, eye: { x: 0, y: 1, z: 0 }, heading: 0, seated: true };
    const h = at(run({ mode: 'lift' }, ride), 'pelvis');
    expect(h[1]).toBeCloseTo(0.585, 1); expect(h[2]).toBeCloseTo(0.52, 1);
  });

  it('pri kotrljanju ništa ne prolazi kroz snijeg', () => {
    const p = new SkierPose(); const s = state({ mode: 'fallen', speed: 10 });
    for (let i = 0; i < 180; i++) {
      p.update(1 / 60, s, { first: false, ride: null });
      for (let b = 0; b < BONE_COUNT; b++) if (i > 40) expect(p.bones[b * 7 + 1] ?? 0).toBeGreaterThan(-0.15);
    }
  });
});

function fakeModels(): { models: ActorModels; geometry: BufferGeometry } {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(12), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(12), 4));
  g.setIndex([0, 1, 2]);
  const root = new Group();
  for (let i = 0; i < 3; i++) {
    const m = new SkinnedMesh(g, new MeshBasicMaterial());
    m.name = `skier_lod${i}`; m.bind(new Skeleton([new Bone()])); root.add(m);
  }
  return { models: { scene: () => ({ root }) }, geometry: g };
}

describe('glumci', () => {
  it('mijenja pogled i pri oslobađanju ne dira zajedničku mrežu', () => {
    const { models, geometry } = fakeModels();
    let disposed = 0;
    geometry.addEventListener('dispose', () => { disposed++; });
    const scene = new Scene();
    const a = createSkierActor(models, { jacket: 1, accent: 2, trousers: 3, helmet: 4, lod: 0 });
    scene.add(a.object);
    const s = state({ pos: { x: 5, y: 6, z: 7 }, heading: 1 });
    a.update(1 / 60, s); a.update(1 / 60, s, 'first'); a.update(1 / 60, s, 'third');
    expect(a.object.position.toArray()).toEqual([5, 6, 7]);
    a.dispose();
    expect(scene.children).toHaveLength(0);
    expect(disposed).toBe(0);
  });

  it('publika rjeđe osvježava udaljene, a vrijeme im se ne gubi', () => {
    const { models } = fakeModels();
    const scene = new Scene(); const spent = [0, 0]; const calls = [0, 0]; let freed = 0;
    const mountain = { data: { size: 3072 } } as IMountain;
    const crowd = createCrowd(scene, mountain, models, (i) => ({
      state: state({ pos: { x: i * 300, y: 0, z: 0 } }), dispose: () => { freed++; },
      update(dt) { spent[i] = (spent[i] ?? 0) + dt; calls[i] = (calls[i] ?? 0) + 1; },
    }), 2);
    for (let i = 0; i < 400; i++) crowd.update(0.01, { x: 0, y: 0, z: 0 });
    expect(calls[0]).toBe(400); expect(calls[1]).toBeLessThan(110);
    expect(spent[1]).toBeGreaterThan(3.9);
    crowd.dispose();
    expect(freed).toBe(2); expect(scene.children).toHaveLength(0);
  });
});
