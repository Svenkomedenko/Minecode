import { B, I, type Body, type CreatureKind, type CreatureState, type Drop, type Vec3 } from '../../shared';

export interface Species {
  readonly kind: CreatureKind;
  readonly hostile: boolean;
  readonly width: number;
  readonly height: number;
  readonly health: number;
  /** Mirni hod i trk (bijeg ili potjera), blokova u sekundi. */
  readonly walk: number;
  readonly run: number;
  /** Visina lebdenja nad tlom; 0 = hoda. */
  readonly hover: number;
  /** Koliko blokova ispod nogu smije biti tlo ispred bića (1 = samo ravno); Infinity = i preko praznine. */
  readonly maxDrop: number;
  readonly drops: readonly Drop[];
}

const drop = (item: number, min: number, max: number, chance = 1): Drop => ({ item, min, max, chance });

export const SPECIES: Readonly<Record<CreatureKind, Species>> = {
  pahuljar: {
    kind: 'pahuljar', hostile: false, width: 0.8, height: 0.8, health: 20, walk: 1.1, run: 4,
    hover: 0.6, maxDrop: 4, drops: [drop(I.DOWN, 1, 3)],
  },
  mahovnjak: {
    kind: 'mahovnjak', hostile: false, width: 1.1, height: 0.9, health: 45, walk: 0.8, run: 0.8,
    hover: 0, maxDrop: 2, drops: [drop(I.TUBER, 1, 3), drop(B.MOSS_TEAL, 1, 1, 0.35)],
  },
  munjoskok: {
    kind: 'munjoskok', hostile: true, width: 0.8, height: 0.9, health: 45, walk: 1.4, run: 3.3,
    hover: 0, maxDrop: 3, drops: [drop(I.EMBER, 1, 1, 0.6), drop(I.SPARK, 1, 1, 0.15)],
  },
  maglenka: {
    kind: 'maglenka', hostile: true, width: 0.8, height: 1.5, health: 35, walk: 0.9, run: 2.1,
    hover: 0.4, maxDrop: Infinity, drops: [drop(I.FOG_SILK, 1, 2)],
  },
};

/** walk: slobodno kretanje; windup: priprema skoka; leap: let prema igraču. */
export type Stance = 'walk' | 'windup' | 'leap';

/** Stanje bića zajedno s pamćenjem umjetne inteligencije. */
export class Creature implements CreatureState {
  readonly kind: CreatureKind;
  readonly hostile: boolean;
  readonly maxHealth: number;
  readonly body: Body;
  health: number;
  hurtAge = 1000;
  attack = 0;
  age = 0;

  stance: Stance = 'walk';
  /** Vrijeme do sljedeće odluke. */
  thinkIn: number;
  voiceIn: number;
  /** Željeni smjer (jedinični ili nula) i brzina. */
  dirX = 0;
  dirZ = 0;
  speed = 0;
  /** Visina na kojoj lebdeće biće želi biti. */
  hoverY: number;
  /** Koliko još drži sadašnju lutajuću odluku. */
  planFor = 0;
  /** Preostalo vrijeme bijega ili boravka u oklopu. */
  alarm = 0;
  /** Preostalo vrijeme odbacivanja, tijekom kojeg ne upravlja kretanjem. */
  stagger = 0;
  cooldown = 1;
  /** Vrijeme u trenutačnom stavu. */
  stanceAge = 0;
  struck = false;
  climb = 0;
  /** Uzastopni neuspjeli poskoci uz istu prepreku. */
  blocked = 0;
  /** Vidi li igrača i koliko je prošlo otkad ga je zadnji put vidjelo. */
  seesPlayer = false;
  unseenFor = 1000;
  readonly lastSeen: Vec3 = { x: 0, y: 0, z: 0 };
  /** Preostalo vrijeme do nestanka na danjem svjetlu. */
  fadeIn: number;
  gone = false;

  constructor(readonly id: number, readonly species: Species, pos: Vec3, public yaw: number, rnd: number, readonly fromCave = false) {
    this.kind = species.kind;
    this.hostile = species.hostile;
    this.health = this.maxHealth = species.health;
    this.body = {
      pos: { x: pos.x, y: pos.y + species.hover, z: pos.z },
      vel: { x: 0, y: 0, z: 0 },
      width: species.width, height: species.height, onGround: false, inWater: false, submerged: false,
    };
    this.hoverY = this.body.pos.y;
    // Slučajni pomaci raspoređuju odluke i glasanja bića po različitim okvirima.
    this.thinkIn = rnd * 0.3;
    this.voiceIn = 3 + rnd * 12;
    this.fadeIn = 1 + rnd * 5;
  }
}
