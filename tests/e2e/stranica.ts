import type { GameTestApi } from '../../src/game/Game';

export type Blok = readonly [x: number, y: number, z: number];

/** Pomoćnici koji se izvršavaju u stranici: priprema terena, položaja i pogleda. */
export interface Pomoc {
  /** Ravan pod od zadanog bloka i čist zrak iznad njega; vraća y poda. */
  ravnica(x: number, z: number, r: number, blok: number): number;
  /** Najbliži blokovi neke od zadanih vrsta u učitanom svijetu. */
  nadi(ids: readonly number[], x: number, z: number, r: number): Blok[];
  /** Usmjerava pogled na točku u svijetu. */
  gledaj(x: number, y: number, z: number): void;
  /** Smješta igrača na sigurno mjesto s kojeg nišani zadani blok; false ako takvog mjesta nema. */
  prilaz(x: number, y: number, z: number): boolean;
  /** Ubrzava igru dok uvjet ne bude ispunjen; vraća je li ispunjen. */
  dok(uvjet: () => boolean, sekundi: number): boolean;
}

declare global {
  interface Window {
    pomoc?: Pomoc;
  }
}

/** Funkcija se prenosi u stranicu kao tekst, zato mora biti samostalna. */
export function instaliraj(): void {
  const api = (): GameTestApi => {
    if (!window.minecodeTest) throw new Error('Igra nije otvorena uz ?test.');
    return window.minecodeTest;
  };
  const igra = (): NonNullable<ReturnType<GameTestApi['session']>> => {
    const s = api().session();
    if (!s) throw new Error('Svijet nije pokrenut.');
    return s;
  };
  const REACH = 5;
  const EYE = 1.58;

  const pomoc: Pomoc = {
    ravnica(x, z, r, blok) {
      const { world } = igra();
      const y = Math.max(30, Math.min(52, world.surfaceY(x, z)));
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          world.setBlock(x + dx, y, z + dz, blok);
          for (let h = y + 1; h < 64; h++) world.setBlock(x + dx, h, z + dz, 0);
        }
      return y;
    },
    nadi(ids, x, z, r) {
      const { world } = igra();
      const out: Blok[] = [];
      for (let bx = Math.floor(x) - r; bx <= x + r; bx++)
        for (let bz = Math.floor(z) - r; bz <= z + r; bz++) {
          if (!world.isLoaded(bx, bz)) continue;
          for (let y = 0; y < 64; y++) if (ids.includes(world.getBlock(bx, y, bz))) out.push([bx, y, bz]);
        }
      const d = (b: Blok): number => (b[0] - x) ** 2 + (b[2] - z) ** 2;
      return out.sort((a, b) => d(a) - d(b) || a[1] - b[1]);
    },
    gledaj(x, y, z) {
      const { player } = igra();
      const dx = x - player.body.pos.x;
      const dy = y - (player.body.pos.y + EYE);
      const dz = z - player.body.pos.z;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
    prilaz(x, y, z) {
      const { world, player } = igra();
      const slobodno = (bx: number, by: number, bz: number): boolean => {
        const id = world.getBlock(bx, by, bz);
        return id === 0 || (id >= 34 && id <= 38);
      };
      const mjesta: { x: number; y: number; z: number; d: number }[] = [];
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++)
          for (let dy = -3; dy <= 3; dy++) {
            const px = x + dx, py = y + dy, pz = z + dz;
            if ((dx === 0 && dz === 0) || slobodno(px, py - 1, pz) || world.getBlock(px, py - 1, pz) === 19) continue;
            if (!slobodno(px, py, pz) || !slobodno(px, py + 1, pz)) continue;
            mjesta.push({ x: px + 0.5, y: py, z: pz + 0.5, d: Math.hypot(dx, dy - 1, dz) });
          }
      mjesta.sort((a, b) => a.d - b.d);
      for (const m of mjesta) {
        if (m.d > REACH) break;
        player.teleport(m);
        pomoc.gledaj(x + 0.5, y + 0.5, z + 0.5);
        api().step(1 / 30);
        const t = player.target;
        if (t && t.x === x && t.y === y && t.z === z) return true;
      }
      return false;
    },
    dok(uvjet, sekundi) {
      for (let t = 0; t < sekundi && api().session(); t += 0.1) {
        if (uvjet()) return true;
        api().step(0.1);
      }
      return uvjet();
    },
  };
  window.pomoc = pomoc;
}
