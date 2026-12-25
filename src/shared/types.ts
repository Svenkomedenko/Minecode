import type { ItemId } from './items';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GameMode = 'survival' | 'creative';
/** Postaja potrebna za recept; null = izrada iz ruke. */
export type Station = 'workstump' | 'hearth';
export type DamageCause = 'fall' | 'void' | 'hunger' | 'drown' | 'creature';

/** pahuljar i mahovnjak su mirni; munjoskok i maglenka su neprijateljski. */
export type CreatureKind = 'pahuljar' | 'mahovnjak' | 'munjoskok' | 'maglenka';

export interface ItemStack {
  item: ItemId;
  count: number;
  /** Preostala izdržljivost alata. */
  durability?: number;
}

/** Tijelo s osno poravnatim okvirom; pos je sredina dna. */
export interface Body {
  pos: Vec3;
  vel: Vec3;
  width: number;
  height: number;
  onGround: boolean;
  inWater: boolean;
  /** Glava je pod vodom. */
  submerged: boolean;
}

export interface BlockHit {
  x: number;
  y: number;
  z: number;
  id: number;
  /** Normala pogođene stranice. */
  nx: number;
  ny: number;
  nz: number;
  distance: number;
}

export interface CreatureState {
  readonly id: number;
  readonly kind: CreatureKind;
  readonly body: Body;
  yaw: number;
  health: number;
  readonly maxHealth: number;
  readonly hostile: boolean;
  /** Sekunde od zadnjeg udarca (za bljesak), veliki broj ako nije udaren. */
  hurtAge: number;
  /** 0..1 napredak napada, za animaciju. */
  attack: number;
  /** Sekunde od nastanka, za animaciju. */
  age: number;
}

export interface WorldMeta {
  id: string;
  name: string;
  seed: number;
  mode: GameMode;
  createdAt: number;
  playedAt: number;
  /** Ukupno vrijeme igranja u sekundama. */
  playTime: number;
  beaconsLit: number;
  day: number;
}

/** Sve osim izmjena blokova; blokove sprema svijet po chunkovima. */
export interface SaveState {
  version: 1;
  player: { pos: Vec3; yaw: number; pitch: number; flying: boolean };
  systems: SystemsSave;
}

export interface SystemsSave {
  time: number;
  day: number;
  health: number;
  food: number;
  selected: number;
  slots: (ItemStack | null)[];
  spawn: Vec3 | null;
  litBeacons: Vec3[];
}
