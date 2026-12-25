import {
  B, BLOCKS, BLOCKS_CREATURES, CHUNK_SIZE, IS_SOLID,
  type BlockHit, type Body, type IBlockReader, type IPhysics, type Vec3,
} from '../shared';

/** Dopušteni dodir ploha; manji od svakog vidljivog pomaka, veći od pogreške zaokruživanja. */
const EPS = 1e-6;
/** Najveći pomak u jednom potkoraku; manji od polovice bloka da dijagonalno kretanje ne reže uglove. */
const MAX_SUBSTEP = 0.45;
const MAX_SUBSTEPS = 64;
const GROUND_PROBE = 1e-4;
const EDGE_STEP = 0.05;
/** Najdalje izvlačenje tijela iz bloka u jednom pozivu. */
const MAX_PUSH = 2;
/** Visina površine u najgornjem bloku vode. */
export const WATER_TOP = 0.9;
/** Udio visine tijela na kojem se mjeri je li glava pod vodom (1.58 / 1.75 za igrača). */
const HEAD_RATIO = 0.9;

type Axis = 0 | 1 | 2;

export const IS_LIQUID = Uint8Array.from(BLOCKS, (b) => (b.shape === 'liquid' ? 1 : 0));
export const IS_CROSS = Uint8Array.from(BLOCKS, (b) => (b.shape === 'cross' ? 1 : 0));

// Radno stanje jednog poziva. Fizika je sinkrona i ne poziva samu sebe,
// pa dijeljeni međuspremnici štede alokacije za svako tijelo u svakom okviru.
const lo = new Float64Array(3);
const hi = new Float64Array(3);
let reader: IBlockReader;
let solidTable: Uint8Array;
let allLoaded = true;

function solidAt(x: number, y: number, z: number): boolean {
  const id = reader.getBlock(x, y, z);
  return id !== B.AIR ? solidTable[id] === 1 : !allLoaded && !reader.isLoaded(x, z);
}

function setBounds(body: Body): void {
  const h = body.width / 2;
  lo[0] = body.pos.x - h;
  hi[0] = body.pos.x + h;
  lo[1] = body.pos.y;
  hi[1] = body.pos.y + body.height;
  lo[2] = body.pos.z - h;
  hi[2] = body.pos.z + h;
}

const firstCell = (axis: Axis): number => Math.floor(lo[axis]! + EPS);
const lastCell = (axis: Axis): number => Math.ceil(hi[axis]! - EPS) - 1;

/** Ima li čvrstog bloka u kvadru ćelija (granice uključene). */
function anySolid(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): boolean {
  for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) if (solidAt(x, y, z)) return true;
  return false;
}

/** Je li trenutačni okvir, pomaknut po jednoj osi, bez čvrstih blokova. */
function isFree(axis: Axis, by: number): boolean {
  lo[axis]! += by;
  hi[axis]! += by;
  const hit = anySolid(firstCell(0), lastCell(0), firstCell(1), lastCell(1), firstCell(2), lastCell(2));
  lo[axis]! -= by;
  hi[axis]! -= by;
  return !hit;
}

function layerSolid(axis: Axis, c: number): boolean {
  if (axis === 0) return anySolid(c, c, firstCell(1), lastCell(1), firstCell(2), lastCell(2));
  if (axis === 1) return anySolid(firstCell(0), lastCell(0), c, c, firstCell(2), lastCell(2));
  return anySolid(firstCell(0), lastCell(0), firstCell(1), lastCell(1), c, c);
}

/**
 * Dopušteni dio pomaka d po osi. Pregledava svaku ćeliju na putu, pa brzina ne može preskočiti blok.
 * Ćelije koje tijelo već preklapa ne zaustavljaju ga, da se iz njih može izaći.
 */
function sweep(axis: Axis, d: number): number {
  if (d > 0) {
    // Završna granica je stroža od početne: nakon zaokruživanja ćelija ne smije ispasti "već preklopljena".
    const end = Math.ceil(hi[axis]! + d - EPS / 2) - 1;
    for (let c = Math.ceil(hi[axis]! - EPS); c <= end; c++) if (layerSolid(axis, c)) return Math.max(0, c - hi[axis]!);
  } else if (d < 0) {
    const end = Math.floor(lo[axis]! + d + EPS / 2);
    for (let c = Math.floor(lo[axis]! + EPS) - 1; c >= end; c--) if (layerSolid(axis, c)) return Math.min(0, c + 1 - lo[axis]!);
  }
  return d;
}

function shift(body: Body, axis: Axis, d: number): void {
  if (d === 0) return;
  if (axis === 0) body.pos.x += d;
  else if (axis === 1) body.pos.y += d;
  else body.pos.z += d;
  setBounds(body);
}

function slide(body: Body, dx: number, dz: number, xFirst: boolean): void {
  if (xFirst) shift(body, 0, sweep(0, dx));
  shift(body, 2, sweep(2, dz));
  if (!xFirst) shift(body, 0, sweep(0, dx));
}

/** Izvlači tijelo iz bloka najkraćim putem do slobodnog mjesta. */
function pushOut(body: Body): void {
  let bestAxis: Axis = 1;
  let best = Infinity;
  for (let a = 0; a < 3; a++) {
    const axis = a as Axis;
    for (let c = firstCell(axis) + 1; c - lo[axis]! <= MAX_PUSH && c - lo[axis]! < Math.abs(best); c++)
      if (isFree(axis, c - lo[axis]!)) {
        best = c - lo[axis]!;
        bestAxis = axis;
        break;
      }
    for (let c = lastCell(axis); hi[axis]! - c <= MAX_PUSH && hi[axis]! - c < Math.abs(best); c--)
      if (isFree(axis, c - hi[axis]!)) {
        best = c - hi[axis]!;
        bestAxis = axis;
        break;
      }
  }
  if (best !== Infinity) shift(body, bestAxis, best);
}

/** Čvrst oslonac do najviše depth ispod tijela pomaknutog za dx, dz. */
function supported(dx: number, dz: number, depth: number): boolean {
  return anySolid(
    Math.floor(lo[0]! + dx + EPS), Math.ceil(hi[0]! + dx - EPS) - 1,
    Math.floor(lo[1]! - depth), Math.floor(lo[1]! + EPS) - 1,
    Math.floor(lo[2]! + dz + EPS), Math.ceil(hi[2]! + dz - EPS) - 1,
  );
}

const towardZero = (d: number): number => (Math.abs(d) <= EDGE_STEP ? 0 : d - Math.sign(d) * EDGE_STEP);

/** U većini okvira sve je oko tijela učitano, pa se provjera po bloku može preskočiti. */
function areaLoaded(world: IBlockReader, body: Body, margin: number): boolean {
  const r = body.width / 2 + margin;
  const x1 = Math.floor(body.pos.x + r);
  const z1 = Math.floor(body.pos.z + r);
  for (let x = Math.floor(body.pos.x - r); ; x = Math.min(x + CHUNK_SIZE, x1)) {
    for (let z = Math.floor(body.pos.z - r); ; z = Math.min(z + CHUNK_SIZE, z1)) {
      if (!world.isLoaded(x, z)) return false;
      if (z >= z1) break;
    }
    if (x >= x1) break;
  }
  return true;
}

export function liquidAt(world: IBlockReader, x: number, y: number, z: number): boolean {
  const bx = Math.floor(x);
  const by = Math.floor(y);
  const bz = Math.floor(z);
  if (IS_LIQUID[world.getBlock(bx, by, bz)] !== 1) return false;
  return y - by < WATER_TOP || IS_LIQUID[world.getBlock(bx, by + 1, bz)] === 1;
}

/** Bi li igračevo tijelo na zadanom mjestu bilo bez dodira s čvrstim blokovima. */
export function fitsAt(world: IBlockReader, body: Body, x: number, y: number, z: number): boolean {
  reader = world;
  solidTable = IS_SOLID;
  allLoaded = false;
  const h = body.width / 2;
  return !anySolid(
    Math.floor(x - h + EPS), Math.ceil(x + h - EPS) - 1,
    Math.floor(y + EPS), Math.ceil(y + body.height - EPS) - 1,
    Math.floor(z - h + EPS), Math.ceil(z + h - EPS) - 1,
  );
}

/** Čvrsti blok pod igračem (za zvuk koraka i pada) ili zrak. */
export function groundBlock(world: IBlockReader, body: Body): number {
  const y = Math.floor(body.pos.y - 0.01);
  const centre = world.getBlock(Math.floor(body.pos.x), y, Math.floor(body.pos.z));
  if (IS_SOLID[centre] === 1) return centre;
  const h = body.width / 2 - EPS;
  for (let i = 0; i < 4; i++) {
    const id = world.getBlock(
      Math.floor(body.pos.x + (i & 1 ? h : -h)), y, Math.floor(body.pos.z + (i & 2 ? h : -h)),
    );
    if (IS_SOLID[id] === 1) return id;
  }
  return B.AIR;
}

function moveBody(
  world: IBlockReader, body: Body, dt: number,
  opts?: { creature?: boolean; stepUp?: number; edgeGuard?: boolean },
): { hitX: boolean; hitY: boolean; hitZ: boolean } {
  const { pos, vel } = body;
  reader = world;
  solidTable = opts?.creature ? BLOCKS_CREATURES : IS_SOLID;

  if (!world.isLoaded(Math.floor(pos.x), Math.floor(pos.z))) {
    // Tlo ispod tijela nije poznato; mirovanje je jedino sigurno dok se chunk ne učita.
    vel.x = vel.y = vel.z = 0;
    body.onGround = true;
    body.inWater = body.submerged = false;
    return { hitX: true, hitY: true, hitZ: true };
  }

  const stepUp = opts?.stepUp ?? 0;
  let dx = vel.x * dt;
  let dy = vel.y * dt;
  let dz = vel.z * dt;
  allLoaded = areaLoaded(world, body, Math.max(Math.abs(dx), Math.abs(dz)) + MAX_PUSH);
  setBounds(body);
  if (!isFree(1, 0)) pushOut(body);

  const longest = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
  const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(longest / MAX_SUBSTEP)));
  dx /= steps;
  dy /= steps;
  dz /= steps;
  let hitX = false;
  let hitY = false;
  let hitZ = false;

  for (let i = 0; i < steps && (dx !== 0 || dy !== 0 || dz !== 0); i++) {
    if (dy !== 0) {
      const my = sweep(1, dy);
      shift(body, 1, my);
      if (my !== dy) {
        hitY = true;
        dy = 0;
      }
    }
    if (dx === 0 && dz === 0) continue;

    const grounded = vel.y <= 0 && supported(0, 0, GROUND_PROBE);
    if (opts?.edgeGuard && grounded) {
      const depth = stepUp + GROUND_PROBE;
      while (dx !== 0 && !supported(dx, 0, depth)) dx = towardZero(dx);
      while (dz !== 0 && !supported(0, dz, depth)) dz = towardZero(dz);
      while (dx !== 0 && dz !== 0 && !supported(dx, dz, depth)) {
        dx = towardZero(dx);
        dz = towardZero(dz);
      }
      if (dx === 0) vel.x = 0;
      if (dz === 0) vel.z = 0;
    }

    const sx = pos.x;
    const sy = pos.y;
    const sz = pos.z;
    const xFirst = Math.abs(dx) >= Math.abs(dz);
    slide(body, dx, dz, xFirst);

    if (stepUp > 0 && grounded && (pos.x !== sx + dx || pos.z !== sz + dz)) {
      const fx = pos.x;
      const fz = pos.z;
      pos.x = sx;
      pos.z = sz;
      setBounds(body);
      const up = sweep(1, stepUp);
      shift(body, 1, up);
      slide(body, dx, dz, xFirst);
      const gain = Math.abs(pos.x - sx) + Math.abs(pos.z - sz) - Math.abs(fx - sx) - Math.abs(fz - sz);
      if (gain > EPS) {
        shift(body, 1, sweep(1, -up));
      } else {
        pos.x = fx;
        pos.y = sy;
        pos.z = fz;
        setBounds(body);
      }
    }

    if (pos.x !== sx + dx) {
      hitX = true;
      dx = 0;
    }
    if (pos.z !== sz + dz) {
      hitZ = true;
      dz = 0;
    }
  }

  if (hitX) vel.x = 0;
  if (hitY) vel.y = 0;
  if (hitZ) vel.z = 0;
  body.onGround = vel.y <= 0 && supported(0, 0, GROUND_PROBE);
  body.inWater = liquidAt(world, pos.x, pos.y, pos.z) || liquidAt(world, pos.x, pos.y + body.height * 0.4, pos.z);
  body.submerged = liquidAt(world, pos.x, pos.y + body.height * HEAD_RATIO, pos.z);
  return { hitX, hitY, hitZ };
}

/**
 * Prolazak zrake kroz ćelije redom (DDA). throughPlants preskače biljke, da trava ne štiti biće iza sebe.
 */
export function castRay(world: IBlockReader, origin: Vec3, dir: Vec3, maxDistance: number, throughPlants: boolean): BlockHit | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len === 0) return null;
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const sx = Math.sign(dir.x);
  const sy = Math.sign(dir.y);
  const sz = Math.sign(dir.z);
  // Duljina zrake između dviju granica iste osi i udaljenost do prve granice.
  const ix = sx === 0 ? Infinity : Math.abs(len / dir.x);
  const iy = sy === 0 ? Infinity : Math.abs(len / dir.y);
  const iz = sz === 0 ? Infinity : Math.abs(len / dir.z);
  let tx = sx === 0 ? Infinity : (sx > 0 ? x + 1 - origin.x : origin.x - x) * ix;
  let ty = sy === 0 ? Infinity : (sy > 0 ? y + 1 - origin.y : origin.y - y) * iy;
  let tz = sz === 0 ? Infinity : (sz > 0 ? z + 1 - origin.z : origin.z - z) * iz;
  // Kad zraka počinje u bloku, stranica je ona kroz koju bi ušla da je počela ranije:
  // os s najbližom granicom iza ishodišta.
  const bx = sx === 0 ? Infinity : ix - tx;
  const by = sy === 0 ? Infinity : iy - ty;
  const bz = sz === 0 ? Infinity : iz - tz;
  let axis: Axis = bx <= by && bx <= bz ? 0 : by <= bz ? 1 : 2;
  let t = 0;
  while (t <= maxDistance) {
    const id = world.getBlock(x, y, z);
    if (id !== B.AIR && IS_LIQUID[id] !== 1 && !(throughPlants && IS_CROSS[id] === 1))
      return {
        x, y, z, id,
        nx: axis === 0 ? -sx : 0,
        ny: axis === 1 ? -sy : 0,
        nz: axis === 2 ? -sz : 0,
        distance: t,
      };
    if (tx <= ty && tx <= tz) {
      x += sx;
      t = tx;
      tx += ix;
      axis = 0;
    } else if (ty <= tz) {
      y += sy;
      t = ty;
      ty += iy;
      axis = 1;
    } else {
      z += sz;
      t = tz;
      tz += iz;
      axis = 2;
    }
  }
  return null;
}

export const physics: IPhysics = {
  moveBody,
  raycast: (world, origin, dir, maxDistance) => castRay(world, origin, dir, maxDistance, false),
  overlapsBlock(body, x, y, z) {
    const { pos, height } = body;
    const h = body.width / 2 - EPS;
    return pos.x + h > x && pos.x - h < x + 1
      && pos.y + height - EPS > y && pos.y + EPS < y + 1
      && pos.z + h > z && pos.z - h < z + 1;
  },
};
