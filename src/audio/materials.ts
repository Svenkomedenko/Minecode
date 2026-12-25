import { blockDef, type BlockId } from '../shared';
import type { Voice } from './engine';

type Material = 'stone' | 'soil' | 'wood' | 'leaf' | 'glass' | 'cloth' | 'sand' | 'metal' | 'water';

interface Timbre {
  /** Šum: srednja frekvencija, oštrina, trajanje, glasnoća. */
  noise: readonly [hz: number, q: number, length: number, gain: number];
  /** Tijelo zvuka: valni oblik, visina, trajanje, glasnoća. */
  body: readonly [type: OscillatorType, hz: number, length: number, gain: number] | null;
}

const TIMBRES: Readonly<Record<Material, Timbre>> = {
  stone: { noise: [2100, 1.4, 0.07, 0.5], body: ['triangle', 210, 0.06, 0.4] },
  soil: { noise: [620, 0.8, 0.1, 0.7], body: ['sine', 95, 0.08, 0.35] },
  wood: { noise: [950, 2.2, 0.06, 0.45], body: ['triangle', 165, 0.1, 0.5] },
  leaf: { noise: [3600, 0.6, 0.12, 0.35], body: null },
  glass: { noise: [5200, 3, 0.05, 0.3], body: ['sine', 1650, 0.16, 0.22] },
  cloth: { noise: [820, 0.5, 0.13, 0.4], body: null },
  sand: { noise: [2700, 0.5, 0.13, 0.4], body: null },
  metal: { noise: [3100, 4, 0.05, 0.3], body: ['square', 430, 0.18, 0.12] },
  water: { noise: [900, 1.2, 0.18, 0.45], body: ['sine', 320, 0.12, 0.15] },
};

export function materialOf(id: BlockId): Material {
  const d = blockDef(id);
  if (d.shape === 'liquid') return 'water';
  if (d.shape === 'cross' || d.key.startsWith('leaf')) return 'leaf';
  if (['skyglass', 'ice', 'lantern', 'ore_spark'].includes(d.key)) return 'glass';
  if (['curtain', 'woven_teal', 'woven_coral', 'thatch'].includes(d.key)) return 'cloth';
  if (d.key === 'glass_sand') return 'sand';
  if (d.key === 'thunder_plate') return 'metal';
  if (d.tool === 'axe') return 'wood';
  return d.tool === 'pick' ? 'stone' : 'soil';
}

/** Udarac o materijal; strength mijenja glasnoću, a pitch visinu. */
export function impact(v: Voice | null, id: BlockId, strength: number, pitch: number, at = 0): void {
  if (!v) return;
  const { noise, body } = TIMBRES[materialOf(id)];
  const wobble = pitch * (0.92 + Math.random() * 0.16);
  v.noise({ from: noise[0] * wobble, to: noise[0] * wobble * 0.6, q: noise[1], length: noise[2], gain: noise[3] * strength, at });
  if (body) v.tone({ type: body[0], from: body[1] * wobble, to: body[1] * wobble * 0.7, length: body[2], gain: body[3] * strength, at });
}
