import type { BufferGeometry, Matrix4 } from 'three';
import { Euler, Vector3 } from 'three';
import type { CreatureKind, CreatureState } from '../shared';
import { ModelBuilder } from './modelBuilder';

/** Podaci za animaciju koje prikaz vodi uz stanje bića. */
export interface Motion {
  /** Faza hoda, raste s prijeđenim putem. */
  stride: number;
  /** 0..1 zaglađena brzina. */
  pace: number;
}

export interface CreatureModel {
  /** Mjere za koje je model nacrtan; prikaz ga rasteže na stvarno tijelo. */
  readonly width: number;
  readonly height: number;
  readonly transparent: boolean;
  build(): BufferGeometry;
  animate(bones: readonly Matrix4[], c: CreatureState, m: Motion): void;
}

const euler = new Euler();
const offset = new Vector3();

/** Zakret i pomak zgloba oko uporišta, bez alokacija. */
export function pose(m: Matrix4, px: number, py: number, pz: number, rx: number, ry: number, rz: number, dx = 0, dy = 0, dz = 0, sx = 1, sy = sx, sz = sx): void {
  m.makeRotationFromEuler(euler.set(rx, ry, rz));
  m.scale(offset.set(sx, sy, sz));
  offset.set(px, py, pz).applyMatrix4(m);
  m.setPosition(px - offset.x + dx, py - offset.y + dy, pz - offset.z + dz);
}

// ---------------------------------------------------------------- Pahuljar

const pahuljar: CreatureModel = {
  width: 0.8,
  height: 0.8,
  transparent: false,
  build() {
    const b = new ModelBuilder();
    const wool = '#fdf6ec', shade = '#c9b9dd';
    b.ball([0, 0.38, 0], [0.31, 0.29, 0.31], wool, { low: shade, detail: 2 });
    const tufts: [number, number, number, number][] = [
      [0.2, 0.5, 0.12, 0.16], [-0.2, 0.48, 0.14, 0.17], [0, 0.62, 0.05, 0.16], [0.24, 0.3, 0.1, 0.14], [-0.25, 0.3, 0.06, 0.14],
      [0.08, 0.3, 0.26, 0.17], [-0.1, 0.52, 0.25, 0.15], [0.02, 0.17, 0.02, 0.19], [0.17, 0.2, -0.12, 0.13], [-0.17, 0.2, -0.13, 0.13],
    ];
    for (const [x, y, z, r] of tufts) b.ball([x, y, z], [r, r * 0.92, r], wool, { low: shade });
    for (const s of [-1, 1]) {
      b.ball([s * 0.125, 0.42, -0.275], [0.05, 0.062, 0.035], '#1b2138');
      b.ball([s * 0.11, 0.445, -0.306], [0.016, 0.018, 0.01], '#ffffff', { glow: 0.6, detail: 0 });
      b.ball([s * 0.2, 0.345, -0.245], [0.045, 0.026, 0.02], '#f3a298');
      // Uši su jedra: jarbol i trokutasto platno.
      const bone = s < 0 ? 1 : 2;
      b.tube([s * 0.3, 0.74, 0.04], 0.012, 0.022, 0.5, '#8c6f86', { bone, rot: [0.1, 0, s * -0.55], sides: 5 });
      b.cone([s * 0.38, 0.72, 0.13], 0.21, 0.5, '#7fdcc8', { bone, rot: [0.35, s * 0.4, s * -0.55], sides: 3, flat: 0.18, low: '#2fa594' });
      b.ball([s * 0.42, 0.95, 0.065], [0.035, 0.035, 0.035], '#f0a63a', { bone, detail: 0, glow: 0.25 });
      b.ball([s * 0.1, 0.05, -0.03], [0.05, 0.06, 0.05], '#e79a80', { bone: 3 });
    }
    b.cone([0, 0.42, 0.4], 0.09, 0.28, wool, { bone: 4, rot: [1.9, 0, 0], low: shade });
    return b.build();
  },
  animate(bones, c, m) {
    const breath = Math.sin(c.age * 2.1);
    const flap = Math.sin(c.age * (2.4 + m.pace * 6)) * (0.13 + m.pace * 0.22);
    const lift = Math.sin(c.age * 1.3) * 0.035;
    pose(bones[0]!, 0, 0.38, 0, m.pace * -0.16, 0, Math.sin(c.age * 0.9) * 0.05, 0, lift, 0, 1 + breath * 0.02, 1 - breath * 0.025, 1 + breath * 0.02);
    pose(bones[1]!, -0.17, 0.55, 0, m.pace * 0.35, flap * 0.6, flap, 0, lift, 0);
    pose(bones[2]!, 0.17, 0.55, 0, m.pace * 0.35, -flap * 0.6, -flap, 0, lift, 0);
    pose(bones[3]!, 0, 0.14, 0, Math.sin(c.age * 3) * 0.2 + m.pace * 0.6, 0, 0, 0, lift, 0);
    pose(bones[4]!, 0, 0.42, 0.28, breath * 0.12, Math.sin(c.age * 1.7) * 0.3, 0, 0, lift, 0);
  },
};

// ---------------------------------------------------------------- Mahovnjak

const mahovnjak: CreatureModel = {
  width: 1.1,
  height: 0.9,
  transparent: false,
  build() {
    const b = new ModelBuilder();
    b.box([0, 0.33, 0.04], [0.62, 0.22, 0.86], '#a5806f', { low: '#6b4d50' });
    // Preklopljene ploče oklopa, svaka niža od prethodne.
    const plates: [number, number, number, number][] = [[0.36, 0.5, 0.8, 0.3], [0.1, 0.57, 0.92, 0.36], [-0.2, 0.53, 0.84, 0.34]];
    for (const [z, y, w, d] of plates) {
      b.box([0, y - 0.05, z], [w, 0.34, d + 0.06], '#7d86aa', { low: '#454b70', taper: 0.7 });
      for (const s of [-1, 1]) b.cone([s * w * 0.49, y - 0.17, z], 0.07, 0.17, '#c9cfe0', { rot: [0, 0, s * -1.9], sides: 4, low: '#8a92b4' });
    }
    const moss: [number, number, number, number][] = [
      [0, 0.75, 0.1, 0.27], [0.2, 0.7, 0.3, 0.18], [-0.2, 0.7, 0.32, 0.19], [0.18, 0.72, -0.12, 0.2], [-0.21, 0.72, -0.14, 0.19], [0, 0.68, -0.29, 0.16],
    ];
    for (const [x, y, z, r] of moss) b.ball([x, y, z], [r, r * 0.42, r], '#5cd0b0', { low: '#1e8580' });
    b.tube([0.12, 0.86, 0.12], 0.012, 0.016, 0.16, '#2f8f7f', { rot: [0, 0, -0.2], sides: 4 }).ball([0.135, 0.95, 0.12], [0.045, 0.045, 0.045], '#f0a63a', { glow: 0.5 });
    b.tube([-0.13, 0.84, -0.02], 0.012, 0.016, 0.12, '#2f8f7f', { rot: [0.2, 0, 0.25], sides: 4 }).ball([-0.145, 0.91, -0.005], [0.036, 0.036, 0.036], '#ef6a5b', { glow: 0.4 });
    // Glava s klinastim nosom.
    b.box([0, 0.34, -0.52], [0.34, 0.26, 0.26], '#a5806f', { bone: 1, low: '#7d5c58', taper: 0.85 });
    b.box([0, 0.28, -0.69], [0.22, 0.13, 0.16], '#8e6a62', { bone: 1, taper: 0.75 });
    b.box([0, 0.485, -0.53], [0.36, 0.06, 0.28], '#6c7499', { bone: 1, taper: 0.8 });
    for (const s of [-1, 1]) {
      b.ball([s * 0.17, 0.375, -0.6], [0.03, 0.036, 0.036], '#1b2138', { bone: 1 });
      b.ball([s * 0.188, 0.39, -0.612], [0.011, 0.012, 0.012], '#ffffff', { bone: 1, glow: 0.6, detail: 0 });
    }
    const legs: [number, number][] = [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.34], [0.27, 0.34]];
    legs.forEach(([x, z], i) => {
      b.box([x, 0.13, z], [0.17, 0.26, 0.19], '#8e6a62', { bone: 2 + i, low: '#5a4148', taper: 0.85 });
      b.box([x, 0.03, z - 0.07], [0.18, 0.06, 0.1], '#d8d0c4', { bone: 2 + i });
    });
    b.cone([0, 0.3, 0.6], 0.1, 0.3, '#7d86aa', { bone: 6, rot: [1.75, 0, 0], sides: 4, low: '#454b70' });
    return b.build();
  },
  animate(bones, c, m) {
    const hide = c.attack, swing = Math.sin(m.stride * 4) * 0.45 * m.pace;
    const bob = Math.abs(Math.sin(m.stride * 4)) * 0.02 * m.pace;
    pose(bones[0]!, 0, 0.3, 0, 0, 0, Math.sin(m.stride * 4) * 0.03 * m.pace, 0, bob - hide * 0.17, 0);
    pose(bones[1]!, 0, 0.36, -0.36, Math.sin(c.age * 0.8) * 0.06 + 0.1 * m.pace, Math.sin(c.age * 0.5) * 0.2 * (1 - hide), 0, 0, bob - hide * 0.12, hide * 0.36, 1 - hide * 0.25);
    for (let i = 0; i < 4; i++) {
      const s = i === 0 || i === 3 ? 1 : -1;
      pose(bones[2 + i]!, 0, 0.28, i < 2 ? -0.27 : 0.34, swing * s * (1 - hide), 0, 0, 0, hide * 0.14, 0, 1 - hide * 0.35);
    }
    pose(bones[6]!, 0, 0.3, 0.46, -0.15 + hide * 0.6, Math.sin(c.age * 1.1) * 0.25, 0, 0, bob - hide * 0.1, -hide * 0.2);
  },
};

// ---------------------------------------------------------------- Munjoskok

const LEGS: readonly (readonly [side: number, z: number, spread: number])[] = [
  [-1, -0.16, 0.55], [1, -0.16, 0.55], [-1, 0.02, 0], [1, 0.02, 0], [-1, 0.2, -0.6], [1, 0.2, -0.6],
];

const munjoskok: CreatureModel = {
  width: 0.8,
  height: 0.9,
  transparent: false,
  build() {
    const b = new ModelBuilder();
    b.box([0, 0.46, 0.06], [0.27, 0.22, 0.44], '#3d4478', { low: '#1b2138', taper: 0.72 });
    b.box([0, 0.5, 0.36], [0.2, 0.18, 0.26], '#343a69', { low: '#1b2138', taper: 0.6, rot: [0.35, 0, 0] });
    b.cone([0, 0.56, 0.55], 0.07, 0.26, '#ffe45c', { rot: [1.2, 0, 0], sides: 4, glow: 0.9, low: '#7a5bb8' });
    // Munjevite pruge: cik-cak niz po bokovima i hrptu.
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++)
        b.box([s * 0.137, 0.47 + (i % 2 ? 0.035 : -0.035), -0.1 + i * 0.105], [0.03, 0.035, 0.14], '#ffe45c', { rot: [i % 2 ? 0.75 : -0.75, 0, 0], glow: 1 });
    for (let i = 0; i < 4; i++) b.cone([0, 0.63 - i * 0.012, -0.08 + i * 0.13], 0.045, 0.13, '#9fe0ee', { sides: 3, glow: 0.7, low: '#4f8f9c', rot: [0.4, 0, 0] });
    b.box([0, 0.47, -0.27], [0.24, 0.2, 0.2], '#454d86', { bone: 1, low: '#23294c', taper: 0.78 });
    for (const s of [-1, 1]) {
      b.box([s * 0.085, 0.5, -0.375], [0.075, 0.05, 0.03], '#ffb03a', { bone: 1, glow: 1, rot: [0, 0, s * -0.35] });
      b.cone([s * 0.05, 0.36, -0.37], 0.025, 0.11, '#cfd6ee', { bone: 1, rot: [2.8, 0, s * 0.25], sides: 4 });
      b.tube([s * 0.1, 0.68, -0.34], 0.008, 0.015, 0.3, '#454d86', { bone: 1, rot: [-0.5, 0, s * -0.35], sides: 4 });
      b.ball([s * 0.155, 0.82, -0.42], [0.028, 0.028, 0.028], '#9fe0ee', { bone: 1, glow: 1, detail: 0 });
    }
    LEGS.forEach(([s, z, spread], i) => {
      const bone = 2 + i, back = i >= 4 ? 1.18 : 1;
      const dz = -spread * 0.12;
      b.box([s * 0.22, 0.52 * back, z + dz * 0.5], [0.26, 0.055, 0.065], '#5a629e', { bone, rot: [0, 0, s * 0.62] });
      b.ball([s * 0.325, 0.6 * back, z + dz], [0.045, 0.045, 0.045], '#ffe45c', { bone, glow: 0.7, detail: 0 });
      b.cone([s * 0.365, 0.29 * back, z + dz * 1.3], 0.036, 0.6 * back, '#2a3060', { bone, rot: [0, 0, Math.PI + s * 0.13], sides: 4, low: '#5a629e' });
    });
    return b.build();
  },
  animate(bones, c, m) {
    const air = c.body.onGround ? 0 : 1;
    const crouch = air ? 0 : c.attack;
    const shake = crouch * Math.sin(c.age * 60) * 0.012;
    const drop = -crouch * 0.2;
    const tilt = air ? Math.max(-0.5, Math.min(0.5, c.body.vel.y * 0.06)) : crouch * 0.12;
    pose(bones[0]!, 0, 0.46, 0.1, tilt, 0, 0, shake, drop, 0);
    pose(bones[1]!, 0, 0.47, -0.16, tilt - crouch * 0.25, Math.sin(c.age * 1.6) * 0.18 * (1 - crouch), 0, shake, drop, 0);
    for (let i = 0; i < 6; i++) {
      const [s, z, spread] = LEGS[i]!;
      const phase = m.stride * 7 + (i % 2 === (i >> 1) % 2 ? 0 : Math.PI);
      const step = Math.sin(phase) * 0.4 * m.pace * (1 - air), up = Math.max(0, Math.cos(phase)) * 0.07 * m.pace * (1 - air);
      // U skoku se noge ispruže natrag, u čučnju rašire.
      pose(bones[2 + i]!, s * 0.1, 0.46, z, air * 0.8 * (i >= 4 ? 1.2 : 0.5), step * s + spread * 0.25 * s, s * (crouch * 0.34 - air * 0.25), 0, drop * 0.75 + up, 0);
    }
  },
};

// ---------------------------------------------------------------- Maglenka

const maglenka: CreatureModel = {
  width: 0.8,
  height: 1.5,
  transparent: true,
  build() {
    const b = new ModelBuilder();
    // Redoslijed je važan: oči i jezgra prije ogrtača, jer prozirni dijelovi pišu dubinu.
    for (const s of [-1, 1]) {
      b.box([s * 0.1, 1.17, -0.262], [0.1, 0.035, 0.03], '#fff0b0', { bone: 1, glow: 1, rot: [0, 0, s * 0.42] });
      b.ball([s * 0.1, 1.165, -0.25], [0.075, 0.05, 0.03], '#f0a63a', { bone: 1, glow: 0.8, alpha: 0.75 });
    }
    b.ball([0, 1.13, -0.05], [0.2, 0.23, 0.19], '#2a2650', { bone: 1, alpha: 0.95, detail: 2 });
    b.ball([0, 0.8, 0], [0.14, 0.22, 0.13], '#9fe0ee', { glow: 0.55, alpha: 0.5, low: '#7a5bb8' });
    b.tube([0, 0.72, 0], 0.15, 0.29, 0.72, '#6a5fa6', { alpha: 0.72, lowAlpha: 0.12, low: '#4a5a8c', sides: 9 });
    b.tube([0, 0.44, 0.02], 0.24, 0.12, 0.62, '#8f86c4', { bone: 4, alpha: 0.5, lowAlpha: 0, low: '#b9c9d6', sides: 8 });
    b.tube([0, 0.98, 0], 0.21, 0.36, 0.3, '#9a8fd0', { alpha: 0.8, lowAlpha: 0.35, low: '#6a5fa6', sides: 9 });
    // Kapuljača s vrhom povijenim unatrag.
    b.tube([0, 1.2, 0.03], 0.2, 0.27, 0.26, '#a79ddb', { bone: 1, alpha: 0.82, low: '#7a70b8', sides: 9, rot: [0.25, 0, 0] });
    b.cone([0, 1.4, 0.13], 0.21, 0.3, '#c4bdec', { bone: 1, alpha: 0.85, low: '#a79ddb', sides: 9, rot: [0.75, 0, 0] });
    for (const s of [-1, 1]) {
      const bone = s < 0 ? 2 : 3;
      b.cone([s * 0.36, 0.72, -0.05], 0.09, 0.56, '#a79ddb', { bone, rot: [0, 0, Math.PI - s * -0.22], sides: 6, alpha: 0.1, lowAlpha: 0.75 });
      b.cone([s * 0.44, 0.44, -0.08], 0.035, 0.2, '#d6f0f4', { bone, rot: [0.3, 0, Math.PI], sides: 5, alpha: 0.2, lowAlpha: 0.6, glow: 0.3 });
    }
    return b.build();
  },
  animate(bones, c, m) {
    const sway = Math.sin(c.age * 1.4), pull = c.attack;
    const lift = Math.sin(c.age * 1.1) * 0.04;
    const swell = 1 + pull * 0.12 + Math.sin(c.age * 2.6) * 0.02;
    pose(bones[0]!, 0, 1, 0, m.pace * -0.22, 0, sway * 0.05, 0, lift, 0, swell, 1, swell);
    pose(bones[1]!, 0, 1.05, 0, pull * -0.25 - m.pace * 0.1, sway * 0.08, sway * 0.06, 0, lift, -m.pace * 0.08);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      pose(bones[2 + k]!, s * 0.24, 0.98, 0, 0.25 + pull * 1.35 + Math.sin(c.age * 1.8 + k) * 0.12, 0, s * (0.1 + sway * s * 0.08 - pull * 0.25), 0, lift, 0);
    }
    pose(bones[4]!, 0, 0.75, 0, m.pace * 0.6 + Math.sin(c.age * 1.9) * 0.12, c.age * 0.5, Math.cos(c.age * 1.5) * 0.12, 0, lift, 0);
  },
};

export const CREATURE_MODELS: Readonly<Record<CreatureKind, CreatureModel>> = { pahuljar, mahovnjak, munjoskok, maglenka };
