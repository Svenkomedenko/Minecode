import {
  B, BEACON_GOAL, BEACON_RADIUS, CHUNK_AREA, CHUNK_SIZE, I, toChunk,
  type GameMode, type IBeacons, type IEventBus, type IPlayer, type IWorld, type Vec3,
} from '../shared';
import type { Inventory } from './inventory';
import { Restoration } from './restoration';
import { toVec } from './save';

const SEARCH_RADII = [96, 192, 384] as const;
const SEARCH_EVERY = 2;
/** Kad ni najširi krug nema svjetionika, skupa se pretraga rjeđe ponavlja. */
const SEARCH_EVERY_EMPTY = 10;
/** Blizina u kojoj toplina svjetionika liječi. */
const WARMTH = 10;

export class Beacons implements IBeacons {
  readonly lit: Vec3[] = [];
  private readonly restoration: Restoration;
  private readonly offs: (() => void)[];
  private nearest: Vec3 | null = null;
  private searchIn = 0;

  constructor(
    private readonly world: IWorld,
    private readonly bus: IEventBus,
    private readonly inventory: Inventory,
    private readonly mode: GameMode,
    saved: unknown,
  ) {
    this.restoration = new Restoration(world, this.lit);
    for (const v of Array.isArray(saved) ? saved : []) {
      const p = toVec(v);
      if (p && !this.isLit(p.x, p.z)) this.lit.push(p);
    }
    for (const b of this.lit) {
      this.restoration.resume(b);
      this.reconcile(b);
    }
    this.offs = [
      bus.on('block:use', (e) => this.onUse(e.x, e.y, e.z, e.id)),
      bus.on('chunk:loaded', ({ cx, cz }) => this.onChunk(cx, cz)),
    ];
  }

  attach(player: IPlayer): void {
    this.restoration.attach(player);
  }

  update(dt: number): void {
    this.searchIn -= dt;
    this.restoration.update(dt);
  }

  isProtected(x: number, z: number): boolean {
    return this.isWithin(x, z, BEACON_RADIUS, 0, Infinity);
  }

  /** Je li točka dovoljno blizu upaljenog svjetionika da je toplina liječi. */
  warms(x: number, y: number, z: number): boolean {
    return this.isWithin(x, z, WARMTH, y, WARMTH);
  }

  nearestUnlit(x: number, z: number): Vec3 | null {
    if (this.searchIn > 0) return this.nearest;
    this.nearest = null;
    for (const radius of SEARCH_RADII) {
      let best = Infinity;
      for (const s of this.world.beaconSites(x, z, radius)) {
        const d = (s.x - x) ** 2 + (s.z - z) ** 2;
        if (d >= best || this.isLit(s.x, s.z)) continue;
        best = d;
        this.nearest = s;
      }
      if (this.nearest) break;
    }
    this.searchIn = this.nearest ? SEARCH_EVERY : SEARCH_EVERY_EMPTY;
    return this.nearest;
  }

  dispose(): void {
    for (const off of this.offs) off();
  }

  private isWithin(x: number, z: number, radius: number, y: number, height: number): boolean {
    for (const b of this.lit) {
      const dx = b.x + 0.5 - x;
      const dz = b.z + 0.5 - z;
      if (dx * dx + dz * dz <= radius * radius && Math.abs(b.y - y) <= height) return true;
    }
    return false;
  }

  private isLit(x: number, z: number): boolean {
    return this.lit.some((b) => b.x === x && b.z === z);
  }

  private onUse(x: number, y: number, z: number, id: number): void {
    if (id === B.BEACON_ON) {
      this.bus.emit('ui:toast', { text: 'Ovaj svjetionik već svijetli.', tone: 'info' });
      return;
    }
    if (id !== B.BEACON_OFF) return;
    if (this.mode === 'survival' && this.inventory.count(I.BEACON_CORE) === 0) {
      this.bus.emit('beacon:needsCore', {});
      return;
    }
    if (!this.world.setBlock(x, y, z, B.BEACON_ON)) return;
    if (this.mode === 'survival') this.inventory.remove(I.BEACON_CORE, 1);
    const beacon = { x, y, z };
    this.lit.push(beacon);
    this.searchIn = 0;
    this.restoration.startWave(beacon);
    this.bus.emit('beacon:lit', { x, y, z, total: this.lit.length });
    if (this.lit.length === BEACON_GOAL) this.bus.emit('beacon:goal', { total: this.lit.length });
  }

  /**
   * Blokovi i stanje spremaju se odvojeno, pa ih nagli prekid može razići.
   * Vrijedi ono što je dalje odmaklo: jednom upaljen svjetionik ostaje upaljen.
   */
  private onChunk(cx: number, cz: number): void {
    const chunk = this.world.getChunk(cx, cz);
    const i = chunk ? chunk.blocks.indexOf(B.BEACON_ON) : -1;
    if (i >= 0) {
      const x = cx * CHUNK_SIZE + (i % CHUNK_SIZE);
      const z = cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE);
      if (!this.isLit(x, z)) {
        const beacon = { x, y: Math.floor(i / CHUNK_AREA), z };
        this.lit.push(beacon);
        this.restoration.resume(beacon);
      }
    }
    for (const b of this.lit) if (toChunk(b.x) === cx && toChunk(b.z) === cz) this.reconcile(b);
    this.restoration.chunkLoaded(cx, cz);
  }

  private reconcile(b: Vec3): void {
    if (this.world.getBlock(b.x, b.y, b.z) === B.BEACON_OFF) this.world.setBlock(b.x, b.y, b.z, B.BEACON_ON);
  }
}
