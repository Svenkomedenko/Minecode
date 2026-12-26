/** Dimenzije i vremenske konstante koje dijele svi moduli. */
export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 64;
export const CHUNK_AREA = CHUNK_SIZE * CHUNK_SIZE;
export const CHUNK_VOLUME = CHUNK_AREA * CHUNK_HEIGHT;

/** Trajanje punog ciklusa dana i noći u sekundama. */
export const DAY_LENGTH = 720;
/** Udjeli ciklusa (0 = zora, 0.25 = podne). Noć traje od NIGHT_START do NIGHT_END. */
export const NIGHT_START = 0.6;
export const NIGHT_END = 0.95;

export const HOTBAR_SIZE = 8;
export const INVENTORY_SIZE = 32; // mjesta 0..7 su traka za brzi odabir
export const MAX_STACK = 50;

export const MAX_HEALTH = 100;
export const MAX_FOOD = 100;

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HEIGHT = 1.75;
export const PLAYER_EYE = 1.58;
export const REACH = 5;

/** Ispod ove visine igrač je izgubljen u oluji. */
export const VOID_Y = -24;

/** Domet u kojem upaljeni svjetionik oživljava tlo i drži neprijatelje podalje. */
export const BEACON_RADIUS = 24;
/** Broj upaljenih svjetionika za glavni cilj igre. */
export const BEACON_GOAL = 5;
