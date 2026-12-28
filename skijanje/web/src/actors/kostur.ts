/** Kosti skijaša i njihovi mirni položaji; isti redoslijed i brojke kao u tools/modeli/skijas.py (provjerava test). */
export const BONES = [
  ['pelvis', 0, 1.03, 0], ['spine', 0, 1.13, 0.005], ['chest', 0, 1.29, 0.01], ['neck', 0, 1.52, 0.012], ['head', 0, 1.62, 0],
  ['upperArmL', -0.185, 1.465, 0.005], ['foreArmL', -0.3683, 1.2467, 0.005], ['handL', -0.5322, 1.0514, 0.005],
  ['thighL', -0.095, 1.005, 0], ['shinL', -0.1, 0.565, -0.012], ['footL', -0.105, 0.145, 0.03],
  ['upperArmR', 0.185, 1.465, 0.005], ['foreArmR', 0.3683, 1.2467, 0.005], ['handR', 0.5322, 1.0514, 0.005],
  ['thighR', 0.095, 1.005, 0], ['shinR', 0.1, 0.565, -0.012], ['footR', 0.105, 0.145, 0.03],
  ['skiL', -0.105, 0, 0], ['poleL', -0.5869, 0.9863, 0.005], ['skiR', 0.105, 0, 0], ['poleR', 0.5869, 0.9863, 0.005],
] as const;

export type BoneName = (typeof BONES)[number][0];
export const BONE_COUNT = BONES.length;
export const bone = (name: BoneName): number => BONES.findIndex((b) => b[0] === name);

/** Duljine udova i visine iz mirnog položaja. */
export const THIGH = Math.hypot(0.005, 0.44, 0.012);
export const SHIN = Math.hypot(0.005, 0.42, 0.042);
export const UPPER_ARM = 0.285;
export const FOREARM = 0.255;
export const HAND = 0.085;
export const POLE = 1.13;
export const ANKLE_Y = 0.145;
export const ANKLE_Z = 0.03;
/** Smjer ruke u mirnom položaju: x prema van, y dolje. */
export const ARM_X = 0.643;
export const ARM_Y = 0.766;
