import type { ActionName, SkiInput } from '../shared/contracts';

export type Intent = 'left' | 'right' | 'forward' | 'wedge' | 'edge' | 'jump' | 'hockey' | 'pole';

/**
 * Tipke se čitaju po položaju (`code`), pa raspored QWERTZ ne mijenja upravljanje.
 * Ctrl namjerno nije bočno kočenje: uz držanje tipke W preglednik bi zatvorio karticu.
 */
export const KEY_INTENTS: Readonly<Record<string, Intent>> = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'wedge', ArrowDown: 'wedge',
  ShiftLeft: 'edge', ShiftRight: 'edge', Space: 'jump', KeyQ: 'hockey', KeyX: 'hockey', KeyF: 'pole',
};

export const KEY_ACTIONS: Readonly<Record<string, readonly ActionName[]>> = {
  Escape: ['pause'], KeyP: ['pause'], KeyE: ['interact'], KeyC: ['camera'], KeyR: ['restart'],
  KeyT: ['recover'], Enter: ['recover', 'skip'], KeyV: ['lookBack'],
};

/** Standardni raspored gumba kontrolera (Gamepad API, mapping "standard"). */
export const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, r3: 11, up: 12, down: 13, left: 14, right: 15 } as const;

export const PAD_ACTIONS: readonly (readonly [number, readonly ActionName[]])[] = [
  [PAD.a, ['recover']], [PAD.b, ['skip']], [PAD.x, ['interact']], [PAD.y, ['camera']],
  [PAD.start, ['pause']], [PAD.back, ['restart']], [PAD.r3, ['lookBack']],
];

const RISE = 0.18;
const RELEASE = 0.12;

/** Digitalna tipka postaje osjećajem slična palici: punih 0,18 s do kraja, 0,12 s natrag. */
export function approach(current: number, target: number, dt: number): number {
  const growing = target !== 0 && Math.sign(target) !== -Math.sign(current) && Math.abs(target) > Math.abs(current);
  const step = dt / (growing ? RISE : RELEASE);
  const diff = target - current;
  if (Math.abs(diff) <= step) return target;
  const next = current + Math.sign(diff) * step;
  // Promjena strane najprije dolazi točno do nule, tek zatim raste sporijom brzinom.
  return current !== 0 && Math.sign(next) === -Math.sign(current) ? 0 : next;
}

/** Mrtva zona i krivulja: fini zavoji oko sredine, puni otklon na kraju. */
export function stickCurve(v: number, deadzone = 0.14, power = 1.6): number {
  const a = Math.abs(v);
  if (a <= deadzone) return 0;
  return Math.sign(v) * Math.min(1, (a - deadzone) / (0.98 - deadzone)) ** power;
}

export function smooth01(a: number, b: number, v: number): number {
  const x = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

/** „Naprijed“ je pri maloj brzini zamah štapovima, a pri većoj jaje. */
export function applyForward(out: SkiInput, amount: number, speed: number): void {
  const fast = smooth01(2.5, 5.5, speed);
  out.tuck = Math.max(out.tuck, amount * fast);
  if (amount > 0.3 && fast < 1) out.pole = Math.max(out.pole, 1);
}

/** Nagib uređaja u skretanje: mrtva zona 2°, puni otklon na 24°. */
export function tiltToSteer(beta: number, gamma: number, screenAngle: number): number {
  const deg = screenAngle === 90 ? beta : screenAngle === 270 || screenAngle === -90 ? -beta : gamma;
  const a = Math.abs(deg);
  return a < 2 ? 0 : Math.sign(deg) * Math.min(1, (a - 2) / 22);
}
