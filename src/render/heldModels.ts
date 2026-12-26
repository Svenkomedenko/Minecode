import type { BufferAttribute, BufferGeometry } from 'three';
import { I, blockDef, itemDef, type BlockId, type ItemDef, type ItemId, type ToolStats } from '../shared';
import { packedGeometry } from './chunkView';
import { DIR_CROSS, FACES, UNITS, packA, packB } from './mesh/format';
import { ModelBuilder } from './modelBuilder';
import { BLOCK_LAYERS } from './textures/keys';

/** Jedan blok u istom zapisu vrhova kao i svijet; biljka je križ od četiri plohe. */
export function blockGeometry(id: BlockId, index: BufferAttribute): BufferGeometry {
  const words: number[] = [];
  if (blockDef(id).shape === 'cross') {
    const layer = BLOCK_LAYERS[id * 3 + 1]!;
    for (const [xa, za, xb, zb] of [[0, 0, UNITS, UNITS], [UNITS, UNITS, 0, 0], [0, UNITS, UNITS, 0], [UNITS, 0, 0, UNITS]] as const)
      for (const [x, z, u, v] of [[xa, za, 0, 0], [xa, za, 0, 1], [xb, zb, 1, 1], [xb, zb, 1, 0]] as const)
        words.push(packA(x, v ? 0 : UNITS, z, DIR_CROSS), packB(layer, u, v, 3, 30, 0, 0));
    return packedGeometry(Uint32Array.from(words), index);
  }
  FACES.forEach((f, dir) => {
    const layer = BLOCK_LAYERS[id * 3 + (dir === 2 ? 0 : dir === 3 ? 2 : 1)]!;
    for (const [u, v] of [[0, 0], [0, 1], [1, 1], [1, 0]] as const) {
      const p = [0, 0, 0];
      p[f.axis] = f.sign > 0 ? UNITS : 0;
      p[f.a] = (f.aSign > 0 ? u : 1 - u) * UNITS;
      p[f.b] = (f.bSign > 0 ? 1 - v : v) * UNITS;
      words.push(packA(p[0]!, p[1]!, p[2]!, dir), packB(layer, u, v, 3, 30, 0, 0));
    }
  });
  return packedGeometry(Uint32Array.from(words), index);
}

const WRAP = '#ef6a5b', HANDLE = '#8a5c44', HANDLE_LOW = '#5a3a38';

function darker(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number): string => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, '0');
  return `#${c(16)}${c(8)}${c(0)}`;
}

/** Alat stoji uspravno; drška mu je oko ishodišta, a oštrica gleda prema -Z. */
function tool(b: ModelBuilder, t: ToolStats, color: string): void {
  const low = darker(color, 0.55), light = t.tier === 3 ? '#d8fbf4' : darker(color, 1);
  const glow = t.tier === 3 ? 0.35 : 0;
  const length = t.kind === 'spear' ? 1.25 : 0.78;
  b.tube([0, length / 2 - 0.2, 0], 0.026, 0.034, length, HANDLE, { low: HANDLE_LOW, sides: 6 });
  for (let i = 0; i < 3; i++) b.tube([0, -0.04 + i * 0.05, 0], 0.04, 0.04, 0.026, WRAP, { sides: 6 });
  const top = length - 0.2;
  switch (t.kind) {
    case 'pick':
      // Kljun ptice: dug savijen šiljak naprijed, kratka kresta straga.
      b.box([0, top - 0.02, 0], [0.1, 0.13, 0.14], color, { low, taper: 0.8 });
      b.cone([0, top + 0.01, -0.17], 0.065, 0.26, light, { rot: [-1.75, 0, 0], sides: 4, low: color, glow });
      b.cone([0, top - 0.06, -0.33], 0.042, 0.2, light, { rot: [-2.25, 0, 0], sides: 4, low: color, glow });
      b.cone([0, top + 0.05, 0.14], 0.055, 0.17, color, { rot: [1.2, 0, 0], sides: 3, low });
      break;
    case 'axe':
      // Srp: oštrica od kosih segmenata oko drške.
      b.box([0, top - 0.04, 0], [0.09, 0.16, 0.1], low);
      for (let i = 0; i < 7; i++) {
        const a = -1.05 + i * 0.36;
        const y = top - 0.03 + Math.sin(a) * 0.2, z = 0.02 - Math.cos(a) * 0.2;
        b.box([0, y, z], [0.04, 0.1, 0.13 - Math.abs(i - 3) * 0.022], color, { rot: [a, 0, 0], low });
        b.box([0, y + Math.sin(a) * 0.055, z - Math.cos(a) * 0.055], [0.018, 0.105, 0.05], light, { rot: [a, 0, 0], glow });
      }
      break;
    case 'shovel':
      b.box([0, top - 0.02, 0], [0.07, 0.1, 0.07], low);
      b.box([0, top + 0.12, -0.02], [0.2, 0.22, 0.035], color, { low, taper: 0.82, rot: [-0.12, 0, 0], glow });
      b.cone([0, top + 0.27, -0.04], 0.1, 0.12, light, { sides: 3, flat: 0.25, low: color, glow });
      break;
    case 'spear':
      b.cone([0, top + 0.13, 0], 0.062, 0.36, light, { sides: 4, low: color, glow });
      for (const s of [-1, 1]) b.cone([s * 0.07, top - 0.02, 0], 0.03, 0.18, color, { rot: [0, 0, s * -0.7], sides: 4, low });
      b.box([0, top - 0.1, 0], [0.06, 0.08, 0.06], WRAP);
      break;
  }
}

function material(b: ModelBuilder, d: ItemDef): void {
  const c = d.color, low = darker(c, 0.6);
  switch (d.id) {
    case I.FIBER:
      for (let i = 0; i < 5; i++) b.cone([(i - 2) * 0.045, 0.14, (i % 2) * 0.05], 0.03, 0.42, c, { rot: [0.2 * (i % 2), 0, (2 - i) * 0.16], sides: 4, low });
      b.tube([0, 0.03, 0.02], 0.09, 0.09, 0.05, WRAP);
      break;
    case I.HANDLE:
      b.tube([0, 0.12, 0], 0.035, 0.045, 0.6, c, { low });
      for (let i = 0; i < 3; i++) b.tube([0, i * 0.07, 0], 0.055, 0.055, 0.035, WRAP);
      break;
    case I.THUNDER_BAR:
      b.box([0, 0.06, 0], [0.18, 0.12, 0.38], c, { low, taper: 0.72 }).box([0, 0.123, 0], [0.03, 0.01, 0.24], '#e6fff8', { glow: 0.8 });
      break;
    case I.SPARK:
      b.cone([0.02, 0.24, 0], 0.09, 0.3, c, { rot: [0, 0, -0.35], sides: 4, glow: 1 }).cone([-0.02, 0.02, 0], 0.08, 0.3, c, { rot: [0, 0, Math.PI - 0.35], sides: 4, glow: 1 });
      break;
    case I.BEACON_CORE:
      b.ball([0, 0.12, 0], [0.13, 0.19, 0.13], c, { detail: 0, glow: 0.45, low: '#f0a63a' });
      for (let i = 0; i < 4; i++) b.box([Math.cos(i * 1.571) * 0.18, 0.12, Math.sin(i * 1.571) * 0.18], [0.05, 0.26, 0.05], '#7a5bb8', { rot: [0, -i * 1.571, 0], taper: 0.6 });
      break;
    case I.DOWN:
      b.ball([0, 0.1, 0], [0.16, 0.12, 0.15], c, { low }).ball([0.09, 0.17, 0.03], [0.09, 0.08, 0.09], c).ball([-0.09, 0.15, -0.03], [0.1, 0.08, 0.1], c);
      break;
    case I.FOG_SILK:
      b.box([0, 0.06, 0], [0.3, 0.1, 0.26], c, { low, taper: 0.9 }).box([0, 0.13, 0.01], [0.27, 0.05, 0.22], '#c4bdec', { rot: [0, 0.2, 0] });
      break;
    default:
      b.ball([0, 0.09, 0], [0.15, 0.13, 0.14], c, { low, detail: 0, glow: d.id === I.EMBER ? 0.8 : 0.1 }).ball([0.09, 0.03, 0.06], [0.08, 0.07, 0.08], c, { low, detail: 0 });
  }
}

function food(b: ModelBuilder, d: ItemDef): void {
  const c = d.color, low = darker(c, 0.6);
  if (d.id === I.STEW) {
    b.tube([0, 0.05, 0], 0.18, 0.1, 0.16, '#6c7499', { low: '#3a4668', sides: 9 }).ball([0, 0.11, 0], [0.165, 0.03, 0.165], c);
    b.ball([0.05, 0.13, 0.03], [0.04, 0.03, 0.04], '#ef6a5b').ball([-0.06, 0.13, -0.02], [0.035, 0.03, 0.035], '#5cd0b0');
  } else if (d.id === I.BERRIES) {
    for (const [x, y, z] of [[0, 0.06, 0], [0.09, 0.08, 0.05], [-0.09, 0.07, 0.03], [0.02, 0.16, 0.02], [-0.02, 0.08, 0.1]] as const) b.ball([x, y, z], [0.065, 0.065, 0.065], c, { low });
    b.cone([0.05, 0.25, 0], 0.05, 0.14, '#379a8b', { sides: 3, flat: 0.3, rot: [0, 0, -0.6] });
  } else {
    b.ball([0, 0.08, 0], [0.13, 0.11, 0.19], c, { low }).cone([0, 0.19, 0.12], 0.03, 0.16, '#39b89c', { rot: [0.5, 0, 0], sides: 4 });
  }
}

export function itemGeometry(id: ItemId): BufferGeometry {
  const d = itemDef(id), b = new ModelBuilder();
  if (d.tool) tool(b, d.tool, d.color);
  else if (d.kind === 'food') food(b, d);
  else material(b, d);
  return b.build();
}

/** Podlaktica u omotanoj rukavici, ista za sve predmete. */
export function handGeometry(): BufferGeometry {
  return new ModelBuilder()
    .box([0, 0, 0.42], [0.17, 0.17, 0.6], '#3a4668', { low: '#262e4d' })
    .box([0, 0, 0.13], [0.185, 0.185, 0.07], WRAP, { low: '#b04a4e' })
    .box([0, 0, 0.2], [0.18, 0.18, 0.03], '#f0a63a')
    .box([0, 0.005, 0], [0.16, 0.15, 0.2], '#e8c9a6', { low: '#b98f79' })
    .box([-0.02, 0.05, -0.12], [0.12, 0.075, 0.08], '#dcb797', { low: '#a97e6c' })
    .box([-0.095, 0.03, -0.03], [0.05, 0.06, 0.13], '#e8c9a6', { low: '#b98f79', rot: [0, 0.35, 0] })
    .build();
}
