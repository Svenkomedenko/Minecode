/** Oblik datoteke shared/planina/planina.json. Mjere u metrima i radijanima. */
export type PisteColor = 'green' | 'blue' | 'red' | 'black';
export type LiftKind = 'chair' | 'gondola' | 'tbar';
export type RaceKind = 'slalom' | 'giant' | 'downhill';

export interface LocalizedName { hr: string; en: string }

export interface PisteData {
  id: string;
  number: number;
  name: LocalizedName;
  color: PisteColor;
  /** Os staze od vrha prema dnu, gusto uzorkovana (oko 12 m): x, z, širina. */
  line: [number, number, number][];
  length: number;
  drop: number;
  /** Prosječni i najveći nagib u stupnjevima. */
  avgSlope: number;
  maxSlope: number;
  floodlit: boolean;
}

export interface PosePoint { x: number; y: number; z: number; heading: number }

export interface LiftTower { x: number; y: number; z: number; height: number; heading: number }

export interface LiftData {
  id: string;
  kind: LiftKind;
  name: LocalizedName;
  /** Zatvorena putanja užeta [x, y, z]; počinje na mjestu ukrcaja, ide uz planinu, oko gornjeg kotača i natrag. */
  loop: [number, number, number][];
  /** Dužina luka od ukrcaja do iskrcaja po `loop`. */
  unloadAt: number;
  loopLength: number;
  lineSpeed: number;
  stationSpeed: number;
  /** Razmak nosača po užetu; loopLength je cjelobrojni višekratnik. */
  spacing: number;
  seats: number;
  /** Polumjer okretnog kotača = pola razmaka dvaju užadi. */
  bullwheelRadius: number;
  towers: LiftTower[];
  bottomStation: PosePoint;
  topStation: PosePoint;
  /** Ulaz u red, mjesto ukrcaja i mjesto na kojem igrač nakon iskrcaja nastavlja skijati. */
  queue: PosePoint;
  board: PosePoint;
  exit: PosePoint;
}

export interface GateData {
  x: number; y: number; z: number;
  /** Smjer prolaska kroz vrata. */
  heading: number;
  /** Razmak unutarnje i vanjske motke. */
  width: number;
  color: 'red' | 'blue';
  /** Strana skretanja oko unutarnje motke: +1 desno, -1 lijevo. Unutarnja je motka na toj strani. */
  turn: 1 | -1;
}

export interface RaceData {
  id: string;
  kind: RaceKind;
  name: LocalizedName;
  pisteId: string;
  start: PosePoint;
  finish: PosePoint & { width: number };
  gates: GateData[];
  /** Indeksi vrata na kojima se mjeri prolazno vrijeme. */
  splits: number[];
  /** Sekunde za medalje; ugađa se prema izmjerenim vožnjama. */
  medals: { gold: number; silver: number; bronze: number };
  missPenalty: number;
}

/** Skakaonica: zalet duljine `length` do ruba visine `height`; `heading` je smjer vožnje, (x, z) sredina ruba. */
export interface KickerData { x: number; y: number; z: number; heading: number; length: number; width: number; height: number }

/** Područje grba: visina = amp * sin * sin unutar elipse, uz mekan rub. */
export interface MogulField { x: number; z: number; rx: number; rz: number; rot: number; amp: number; wavelength: number }

export type PropKind =
  | 'hut' | 'restaurant' | 'liftBottomChair' | 'liftTopChair' | 'liftBottomGondola' | 'liftTopGondola'
  | 'liftBottomTbar' | 'liftTopTbar' | 'startHouse' | 'finishArch' | 'groomer' | 'snowGun' | 'floodlight'
  | 'pisteMarker' | 'signBoard' | 'bench' | 'skiRack' | 'summitCross' | 'patrolHut' | 'fence' | 'hayMat';

export interface PropData {
  kind: PropKind;
  x: number; y: number; z: number;
  heading: number;
  scale: number;
  /** Npr. id staze za oznake, ili boja. */
  tag?: string;
}

/** Zaštitna mreža kao lomljena crta po terenu. */
export interface NetData { kind: 'A' | 'B'; points: [number, number, number][] }

export interface MountainData {
  version: number;
  size: number;
  cells: number;
  minHeight: number;
  heightScale: number;
  farSize: number;
  farCells: number;
  farMinHeight: number;
  farHeightScale: number;
  pistes: PisteData[];
  lifts: LiftData[];
  races: RaceData[];
  kickers: KickerData[];
  moguls: MogulField[];
  props: PropData[];
  nets: NetData[];
  /** Mjesta početka slobodne vožnje. */
  spawns: (PosePoint & { id: string; name: LocalizedName; pisteId: string })[];
  tutorial: { start: PosePoint; end: PosePoint };
  /** Granica skijališta; izvan nje igra igrača vraća na stazu. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}
