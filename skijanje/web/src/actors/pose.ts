import type { LiftRide, SkierState, SkiPose } from '../shared/contracts';
import { ANKLE_Y, ANKLE_Z, ARM_X, ARM_Y, bone, BONE_COUNT, BONES, FOREARM, HAND, POLE, SHIN, THIGH, UPPER_ARM } from './kostur';
import {
  clamp, cross, dot, euler, fromAxes, lerp, mixTo, mul, nlerp, normalize, quat, type Quat, reject, set, smooth, transform, v3, type V3, wrapAngle,
} from './vektor';

/**
 * Položaj tijela iz stanja simulacije. Sve je u sustavu skijaša: ishodište na snijegu između skija,
 * x desno, y okomito gore, z natrag; korijen nosi samo položaj i smjer skija.
 *
 * Redoslijed: ciljne veličine stava -> kritično prigušene opruge -> zdjelica iznad oslonca -> trup -> noge i ruke inverznom kinematikom.
 */
const K = {
  knee: 0, ankle: 1, torso: 2, lean: 3, trunk: 4, twist: 5, headYaw: 6, headPitch: 7,
  lx: 8, ly: 9, lz: 10, rx: 11, ry: 12, rz: 13,
  // Smjer štapa od šake prema vrhu.
  lpx: 14, lpy: 15, lpz: 16, rpx: 17, rpy: 18, rpz: 19,
  elbow: 20, fall: 21, seat: 22, rise: 23, pitch: 24, tumble: 25, touch: 26,
} as const;
const COUNT = 27;

/** Brzine opruga (1/s): noge su brze jer upijaju teren, trup i glava miruju. */
const RATE = new Float64Array(COUNT).fill(9);
RATE[K.knee] = 13; RATE[K.ankle] = 13; RATE[K.torso] = 7; RATE[K.lean] = 14; RATE[K.trunk] = 9; RATE[K.twist] = 8;
RATE[K.headYaw] = 6; RATE[K.headPitch] = 6; RATE[K.elbow] = 7; RATE[K.seat] = 5; RATE[K.rise] = 10; RATE[K.pitch] = 12; RATE[K.touch] = 16;

const PELVIS = bone('pelvis'); const SPINE = bone('spine'); const CHEST = bone('chest'); const NECK = bone('neck'); const HEAD = bone('head');
interface Side { readonly k: -1 | 1; readonly upperArm: number; readonly foreArm: number; readonly hand: number; readonly thigh: number; readonly shin: number; readonly foot: number; readonly ski: number; readonly pole: number }
const LEFT: Side = {
  k: -1, upperArm: bone('upperArmL'), foreArm: bone('foreArmL'), hand: bone('handL'),
  thigh: bone('thighL'), shin: bone('shinL'), foot: bone('footL'), ski: bone('skiL'), pole: bone('poleL'),
};
const RIGHT: Side = {
  k: 1, upperArm: bone('upperArmR'), foreArm: bone('foreArmR'), hand: bone('handR'),
  thigh: bone('thighR'), shin: bone('shinR'), foot: bone('footR'), ski: bone('skiR'), pole: bone('poleR'),
};

const REACH = (THIGH + SHIN) * 0.992;
/** Visina zgloba kuka ispod zgloba zdjelice. */
const HIP_DROP = 0.025;
/** Trajanje uboda štapa pri ulasku u zavoj. */
const PLANT_TIME = 0.5;

/** Zakret kosti u odnosu na mirni položaj: osi mirnog položaja iste su kao kod `limb`, pa se samo poništavaju. */
function restInverse(dx: number, dy: number, dz: number, knee: boolean): Quat {
  const d = normalize(v3(dx, dy, dz));
  const y = v3(-d.x, -d.y, -d.z);
  const z = reject(v3(0, 0, 1), d, 0, 0, 1);
  const q = fromAxes(quat(), y, z);
  if (!knee && Math.abs(q.w) < 0) throw new Error('nedostižno');
  q.x = -q.x; q.y = -q.y; q.z = -q.z;
  return q;
}
