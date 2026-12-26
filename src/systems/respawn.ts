import {
  B, IS_SOLID, type IEventBus, type IPlayer, type IWorld, type Vec3,
} from '../shared';
import { toVec } from './save';

const SEARCH = 6;
const SEARCH_Y = 4;

/** Tlo pod nogama i dva slobodna, suha bloka. */
function isSafeSpot(world: IWorld, x: number, y: number, z: number): boolean {
  if (!IS_SOLID[world.getBlock(x, y - 1, z)]) return false;
  const feet = world.getBlock(x, y, z);
  const head = world.getBlock(x, y + 1, z);
  return !IS_SOLID[feet] && !IS_SOLID[head] && feet !== B.WATER && head !== B.WATER;
}

function nearestSafeSpot(world: IWorld, x: number, y: number, z: number): Vec3 | null {
  let best: Vec3 | null = null;
  let bestD = Infinity;
  for (let dy = -SEARCH_Y; dy <= SEARCH_Y; dy++) {
    for (let dx = -SEARCH; dx <= SEARCH; dx++) {
      for (let dz = -SEARCH; dz <= SEARCH; dz++) {
        const d = dx * dx + dy * dy + dz * dz;
        if (d >= bestD || !isSafeSpot(world, x + dx, y + dy, z + dz)) continue;
        bestD = d;
        best = { x: x + dx + 0.5, y: y + dy, z: z + dz + 0.5 };
      }
    }
  }
  return best;
}

/** Mjesto povratka: sidro doma ako je zadano i još upotrebljivo, inače početna točka svijeta. */
export class HomePoint {
  /** Položaj bloka sidra. */
  anchor: Vec3 | null;
  private player: IPlayer | null = null;
  /** Odredište koje se još ne može provjeriti jer njegov chunk nije učitan. */
  private pending: Vec3 | null = null;
  private readonly off: () => void;

  constructor(private readonly world: IWorld, private readonly bus: IEventBus, saved: unknown) {
    this.anchor = toVec(saved);
    this.off = bus.on('block:use', ({ x, y, z, id }) => {
      if (id !== B.ANCHOR) return;
      this.anchor = { x, y, z };
      bus.emit('spawn:set', { x, y, z });
    });
  }

  attach(player: IPlayer): void {
    this.player = player;
  }

  returnPlayer(): void {
    if (this.anchor) this.go({ x: this.anchor.x + 0.5, y: this.anchor.y + 1, z: this.anchor.z + 0.5 });
    else this.go(this.world.findSpawn());
  }

  /** Dovršava povratak čim se odredište učita. */
  update(): void {
    if (this.pending) this.settle();
  }

  dispose(): void {
    this.off();
  }

  private go(target: Vec3): void {
    this.pending = target;
    this.player?.teleport(target);
    this.settle();
  }

  private settle(): void {
    const target = this.pending;
    if (!target || !this.world.isLoaded(target.x, target.z)) return;
    this.pending = null;
    const x = Math.floor(target.x);
    const y = Math.floor(target.y);
    const z = Math.floor(target.z);
    const a = this.anchor;
    const anchorGone = a !== null && this.world.getBlock(a.x, a.y, a.z) !== B.ANCHOR;
    const spot = anchorGone ? null : isSafeSpot(this.world, x, y, z) ? target : nearestSafeSpot(this.world, x, y, z);
    if (spot) {
      if (spot !== target) this.player?.teleport(spot);
      return;
    }
    if (a) {
      this.anchor = null;
      this.bus.emit('ui:toast', { text: 'Sidro doma više nije dostupno. Vraćeni ste na početak.', tone: 'bad' });
      this.go(this.world.findSpawn());
      return;
    }
    // Igrač je izmijenio cijelu okolicu početka: stati na vrh stupca ne ruši ništa što je sagradio.
    const top = this.world.surfaceY(x, z);
    if (top < 0) this.world.setBlock(x, y - 1, z, B.THATCH);
    this.player?.teleport({ x: target.x, y: top < 0 ? y : top + 1, z: target.z });
  }
}
