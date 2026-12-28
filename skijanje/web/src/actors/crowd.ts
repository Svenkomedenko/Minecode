import type { Scene } from 'three';
import type { IMountain, SkierState, Vec3 } from '../shared/contracts';
import { type ActorModels, SkierFigure, type SuitColors } from './skier';

export interface CrowdDriver { readonly state: SkierState; update(dt: number): void; dispose?(): void }
export interface Crowd { update(dt: number, cameraPos: Vec3): void; dispose(): void }

const JACKETS = [0x1f6fb2, 0xe0a526, 0x2f8f5b, 0xc8452f, 0x7b4a9e, 0x24808a, 0xd96f9a, 0x2c3f66, 0x9bb63c, 0xe4e0d6] as const;
const TROUSERS = [0x20242c, 0x2b3a55, 0x4a4238, 0x6b2b2b, 0x30463c] as const;
const ACCENTS = [0xf4f1ea, 0x20242c, 0xf0c24a, 0xd8402a] as const;
const HELMETS = [0xf4f1ea, 0x1d2026, 0xc8452f, 0x2b3a55, 0x8d969e] as const;

/** Granice razina detalja i vidljivosti u metrima. */
const NEAR = 22; const MIDDLE = 75; const FAR = 420;

const pick = <T>(list: readonly [T, ...T[]], i: number): T => list[i % list.length] ?? list[0];

function suit(i: number): SuitColors {
  return { jacket: pick(JACKETS, i * 7 + 1), accent: pick(ACCENTS, i * 3 + (i >> 2)), trousers: pick(TROUSERS, i * 2 + (i >> 1)), helmet: pick(HELMETS, i * 3 + 1) };
}

interface Member { driver: CrowdDriver; figure: SkierFigure; wait: number; behind: number }

/** Ostali skijaši na stazi. Udaljeni se rjeđe osvježavaju i crtaju grubljom mrežom. */
export function createCrowd(scene: Scene, mountain: IMountain, models: ActorModels, make: (i: number) => CrowdDriver, count: number): Crowd {
  const members: Member[] = [];
  for (let i = 0; i < count; i++) {
    const figure = new SkierFigure(models, { ...suit(i), lod: 1 }, i + 1, [1, 2]);
    scene.add(figure.object);
    members.push({ driver: make(i), figure, wait: i % 4, behind: 0 });
  }
  const reach = Math.hypot(mountain.data.size, mountain.data.size);
  return {
    update(dt, cameraPos) {
      for (const m of members) {
        const s = m.driver.state;
        const d = Math.min(reach, Math.hypot(s.pos.x - cameraPos.x, s.pos.y - cameraPos.y, s.pos.z - cameraPos.z));
        const every = d < MIDDLE ? 1 : d < 180 ? 2 : 4;
        m.behind += dt;
        m.figure.object.visible = d < FAR;
        if (--m.wait > 0) continue;
        m.wait = every;
        m.driver.update(m.behind);
        if (d < FAR) {
          m.figure.setLod(d < NEAR * 2 ? 1 : 2);
          m.figure.update(m.behind, s);
        }
        m.behind = 0;
      }
    },
    dispose() {
      for (const m of members) { m.figure.dispose(); m.driver.dispose?.(); }
      members.length = 0;
    },
  };
}
