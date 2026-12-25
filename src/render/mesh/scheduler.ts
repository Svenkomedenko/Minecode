import { CHUNK_SIZE, IS_OPAQUE, LIGHT_LEVEL, toChunk, toLocal } from '../../shared';
import { ATTENUATION, MAX_LIGHT } from './light';

const OFFSET = 1 << 20;
/** Brojčani ključ chunka: bez stvaranja teksta u petljama po okviru. */
export const cellKey = (cx: number, cz: number): number => (cx + OFFSET) * (OFFSET * 2) + (cz + OFFSET);

export interface MeshTask {
  readonly cx: number;
  readonly cz: number;
  readonly version: number;
  readonly urgent: boolean;
  /** Mijenja se kad se chunk otpusti, pa se kasni rezultat prepoznaje i odbacuje. */
  readonly life: number;
}

interface Entry {
  cx: number;
  cz: number;
  life: number;
  /** Raste sa svakom promjenom koja traži novu mrežu. */
  version: number;
  /** Verzija zadnjeg prihvaćenog rezultata; 0 = još nema mreže. */
  done: number;
  busy: boolean;
  urgent: boolean;
  /** Susjedi (bitovi 3x3) do kojih bi svjetlo zadnjih izmjena moglo stići. */
  reach: number;
  border: Uint32Array | null;
}

const bit = (dx: number, dz: number): number => 1 << ((dz + 1) * 3 + dx + 1);

/**
 * Odlučuje koji se chunk izrađuje sljedeći. Bez three.js i workera, radi testova.
 * Posao se daje samo ako chunk i svih osam susjeda postoje.
 */
export class MeshScheduler {
  private readonly entries = new Map<number, Entry>();
  private readonly ring: { dx: number; dz: number }[] = [];
  private cx = 0;
  private cz = 0;
  private lives = 0;
  private idle = false;
  private pending = 0;

  constructor(private readonly isLoaded: (cx: number, cz: number) => boolean) {}

  /** Broj chunkova u vidokrugu koji čekaju mrežu ili se izrađuju. */
  get queueLength(): number {
    return this.pending;
  }

  setView(cx: number, cz: number, radius: number): void {
    if (this.ring.length !== (radius * 2 + 1) ** 2) {
      this.ring.length = 0;
      for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) this.ring.push({ dx, dz });
      this.ring.sort((a, b) => a.dx * a.dx + a.dz * a.dz - b.dx * b.dx - b.dz * b.dz);
      this.idle = false;
    }
    if (cx !== this.cx || cz !== this.cz) this.idle = false;
    this.cx = cx;
    this.cz = cz;
  }

  /** Učitan je novi chunk: neki od čekajućih možda sada imaju sve susjede. */
  chunkLoaded(): void {
    this.idle = false;
  }

  chunkUnloaded(cx: number, cz: number): void {
    this.entries.delete(cellKey(cx, cz));
    this.idle = false;
  }

  clear(): void {
    this.entries.clear();
    this.idle = false;
    this.pending = 0;
  }

  /** Pripada li rezultat još uvijek učitanom chunku. */
  isCurrent(task: MeshTask): boolean {
    return this.entries.get(cellKey(task.cx, task.cz))?.life === task.life;
  }

  /** Je li neka hitna mreža još u izradi; dotad se ostale hitne ne prikazuju, da na granici ne bljesne rupa. */
  hasUrgent(): boolean {
    for (const e of this.entries.values()) if (e.urgent) return true;
    return false;
  }

  blockChanged(x: number, y: number, z: number, prev: number, next: number): void {
    if (prev === next || y < 0) return;
    const cx = toChunk(x), cz = toChunk(z), lx = toLocal(x), lz = toLocal(z);
    const own = this.entries.get(cellKey(cx, cz));
    if (own) this.touch(own, true);
    const light = LIGHT_LEVEL[prev] !== LIGHT_LEVEL[next] || ATTENUATION[prev] !== ATTENUATION[next] || IS_OPAQUE[prev] !== IS_OPAQUE[next];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        const gx = dx === 0 ? 0 : dx < 0 ? lx : CHUNK_SIZE - 1 - lx;
        const gz = dz === 0 ? 0 : dz < 0 ? lz : CHUNK_SIZE - 1 - lz;
        const near = this.entries.get(cellKey(cx + dx, cz + dz));
        // Rub: susjedu se mijenjaju stranice i zasjenjenje uglova, i to u istom trenutku.
        if (gx === 0 && gz === 0) {
          if (near) this.touch(near, true);
        } else if (light && gx + gz < MAX_LIGHT) {
          // Bez ranijeg otiska ruba ne zna se je li se svjetlo promijenilo, pa se susjed osvježava.
          if (!own?.border) {
            if (near) this.touch(near, false);
          } else own.reach |= bit(dx, dz);
        }
      }
    this.idle = false;
  }

  /** Sljedeći posao ili null. Hitni idu prvi, zatim oni najbliži igraču. */
  take(): MeshTask | null {
    if (this.idle) return null;
    let best: Entry | null = null;
    let waiting = 0;
    for (const { dx, dz } of this.ring) {
      const x = this.cx + dx, z = this.cz + dz;
      let e = this.entries.get(cellKey(x, z));
      if (e && e.version === e.done) continue;
      if (!this.complete(x, z)) continue;
      if (!e) this.entries.set(cellKey(x, z), (e = { cx: x, cz: z, life: ++this.lives, version: 1, done: 0, busy: false, urgent: false, reach: 0, border: null }));
      waiting++;
      if (e.busy) continue;
      if (!best || (e.urgent && !best.urgent)) best = e;
    }
    this.pending = waiting;
    if (!best) {
      this.idle = true;
      return null;
    }
    best.busy = true;
    return { cx: best.cx, cz: best.cz, version: best.version, urgent: best.urgent, life: best.life };
  }

  /** Vraća false ako rezultat više ne vrijedi (chunk je u međuvremenu otpušten). */
  finish(task: MeshTask, border: Uint32Array): boolean {
    this.idle = false;
    const e = this.entries.get(cellKey(task.cx, task.cz));
    if (!e || !this.isCurrent(task)) return false;
    e.busy = false;
    e.done = task.version;
    if (e.version === e.done) e.urgent = false;
    if (e.border && e.reach) this.spreadLight(e, e.border, border);
    e.reach = 0;
    e.border = border;
    return true;
  }

  /** Posao nije uspio (pad workera) i vraća se u red. */
  release(task: MeshTask): void {
    const e = this.entries.get(cellKey(task.cx, task.cz));
    if (e && e.life === task.life) e.busy = false;
    this.idle = false;
  }

  /** Svjetlo u susjeda može ući samo kroz rub; ako je rub ostao isti, susjed se ne dira. */
  private spreadLight(e: Entry, before: Uint32Array, after: Uint32Array): void {
    const west = before[0] !== after[0], east = before[1] !== after[1];
    const north = before[2] !== after[2], south = before[3] !== after[3];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!(e.reach & bit(dx, dz))) continue;
        const crossed = (dx < 0 && west) || (dx > 0 && east) || (dz < 0 && north) || (dz > 0 && south);
        const near = crossed ? this.entries.get(cellKey(e.cx + dx, e.cz + dz)) : undefined;
        if (near) this.touch(near, false);
      }
  }

  private touch(e: Entry, urgent: boolean): void {
    e.version++;
    // Prva mreža nema što zamijeniti, pa nije hitna.
    if (urgent && e.done > 0) e.urgent = true;
  }

  private complete(cx: number, cz: number): boolean {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!this.isLoaded(cx + dx, cz + dz)) return false;
    return true;
  }
}
