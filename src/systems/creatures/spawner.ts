import {
  B, IS_OPAQUE, type BlockId, type CreatureKind, type IWorld, type Rng, type Vec3,
} from '../../shared';
import { isSpacious, isUnderSky, isWall } from './senses';
import { SPECIES } from './species';

export const MAX_PASSIVE = 8;
export const MAX_HOSTILE = 6;
const MIN_DISTANCE = 14;
const MAX_DISTANCE = 40;
const MAX_HEIGHT_GAP = 24;
/** Dubina ispod površine od koje je svako zatvoreno mjesto mračno. */
const CAVE_DEPTH = 6;
/** Prostori manji od ovoga smatraju se skloništem, a ne špiljom. */
const CAVE_CELLS = 400;

const MEADOW: readonly BlockId[] = [B.MOSS_TEAL, B.MOSS_AMBER, B.MOSS_FROST];
const CAVE_FLOOR: readonly BlockId[] = [B.STORMSTONE, B.DEEPSTONE];
const NOT_GROUND: readonly BlockId[] = [B.TRUNK_WIND, B.TRUNK_EMBER, B.TRUNK_FROST, B.DEADWOOD];

/** Prve noći dolazi manje neprijatelja, da ih igrač s početnom opremom može podnijeti. */
export const hostileCap = (day: number): number => Math.min(MAX_HOSTILE, 2 + day);

export interface SpawnSite {
  readonly kind: CreatureKind;
  readonly pos: Vec3;
}

export class Spawner {
  constructor(
    private readonly world: IWorld,
    private readonly rng: Rng,
    /** Mjesto u krugu svjetiljke, ognjišta ili upaljenog svjetionika. */
    private readonly isLit: (x: number, y: number, z: number) => boolean,
  ) {}

  passive(near: Vec3): SpawnSite | null {
    const at = this.surface(near);
    if (!at || !MEADOW.includes(this.world.getBlock(at.x, at.y - 1, at.z))) return null;
    return this.site(this.rng() < 0.55 ? 'pahuljar' : 'mahovnjak', at);
  }

  /** Noću na otvorenom; maglenke radije nad ugaslim tlom. */
  nocturnal(near: Vec3): SpawnSite | null {
    const at = this.surface(near);
    if (!at) return null;
    const ground = this.world.getBlock(at.x, at.y - 1, at.z);
    if (!IS_OPAQUE[ground] || NOT_GROUND.includes(ground) || this.isLit(at.x + 0.5, at.y, at.z + 0.5)) return null;
    return this.site(this.rng() < (ground === B.WITHERED ? 0.7 : 0.25) ? 'maglenka' : 'munjoskok', at);
  }

  /** U mraku špilja, u bilo koje doba. */
  cave(near: Vec3): SpawnSite | null {
    const { x, z } = this.around(near);
    const surface = this.world.surfaceY(x, z);
    const y = Math.floor(near.y + (this.rng() - 0.5) * MAX_HEIGHT_GAP);
    if (y < 1 || y > surface - CAVE_DEPTH) return null;
    if (!CAVE_FLOOR.includes(this.world.getBlock(x, y - 1, z)) || this.isLit(x + 0.5, y, z + 0.5)) return null;
    const site = this.site('munjoskok', { x, y, z });
    return site && isSpacious(this.world, x, y, z, CAVE_CELLS) ? site : null;
  }

  private around(near: Vec3): { x: number; z: number } {
    const angle = this.rng() * Math.PI * 2;
    // Rub najmanjeg kruga pomaknut je za blok jer se koordinate zaokružuju.
    const d = MIN_DISTANCE + 1 + this.rng() * (MAX_DISTANCE - MIN_DISTANCE - 2);
    return { x: Math.floor(near.x + Math.sin(angle) * d), z: Math.floor(near.z + Math.cos(angle) * d) };
  }

  private surface(near: Vec3): Vec3 | null {
    const { x, z } = this.around(near);
    if (!this.world.isLoaded(x, z)) return null;
    const y = this.world.surfaceY(x, z) + 1;
    if (y < 1 || Math.abs(y - near.y) > MAX_HEIGHT_GAP || !isUnderSky(this.world, x, y, z)) return null;
    return { x, y, z };
  }

  /** Provjerava stane li tijelo na mjesto bez preklapanja sa zidovima. */
  private site(kind: CreatureKind, at: Vec3): SpawnSite | null {
    const r = SPECIES[kind].width / 2;
    for (let x = Math.floor(at.x + 0.5 - r); x <= Math.floor(at.x + 0.5 + r); x++) {
      for (let z = Math.floor(at.z + 0.5 - r); z <= Math.floor(at.z + 0.5 + r); z++) {
        if (isWall(this.world, x, at.y, z) || isWall(this.world, x, at.y + 1, z)) return null;
      }
    }
    return { kind, pos: { x: at.x + 0.5, y: at.y, z: at.z + 0.5 } };
  }
}
