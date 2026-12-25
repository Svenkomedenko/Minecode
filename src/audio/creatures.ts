import type { CreatureKind } from '../shared';
import type { Voice } from './engine';

type Act = 'voice' | 'hurt' | 'died' | 'attack';
const around = (hz: number): number => hz * (0.93 + Math.random() * 0.14);

/** Svako biće ima vlastiti način oglašavanja; udarac i kraj su njegove varijacije. */
const VOICES: Readonly<Record<CreatureKind, (v: Voice, act: Act) => void>> = {
  // Mekani dvotonski pjev, poput puhanja preko boce.
  pahuljar(v, act) {
    const f = around(act === 'hurt' ? 620 : 430);
    if (act === 'died') {
      v.tone({ from: f, to: f * 0.45, length: 0.7, attack: 0.04, gain: 0.3 }).noise({ from: 1800, to: 500, length: 0.5, gain: 0.12, attack: 0.05 });
      return;
    }
    v.tone({ from: f, to: f * 1.25, length: 0.22, attack: 0.05, gain: 0.26 });
    v.tone({ from: f * 1.5, to: f * 1.2, at: act === 'hurt' ? 0.09 : 0.24, length: 0.32, attack: 0.05, gain: 0.24, vibrato: { rate: 7, depth: 14 } });
  },
  // Duboko drveno mumljanje.
  mahovnjak(v, act) {
    const f = around(act === 'hurt' ? 135 : 88);
    const length = act === 'died' ? 1.1 : act === 'hurt' ? 0.28 : 0.75;
    v.tone({ type: 'triangle', from: f, to: act === 'died' ? f * 0.5 : f * 1.12, length, attack: 0.08, gain: 0.5, vibrato: { rate: 5, depth: 6 } });
    v.noise({ from: 340, to: 210, q: 3, length: length * 0.9, attack: 0.06, gain: 0.35 });
  },
  // Suho pucketanje statičkog naboja.
  munjoskok(v, act) {
    const clicks = act === 'voice' ? 4 : act === 'attack' ? 7 : 5;
    for (let i = 0; i < clicks; i++) v.noise({ from: around(4200), q: 5, at: i * (0.035 + Math.random() * 0.03), length: 0.03, gain: 0.4 });
    if (act === 'attack') v.tone({ type: 'sawtooth', from: 1500, to: 140, length: 0.24, gain: 0.2 });
    if (act === 'hurt') v.tone({ type: 'square', from: 900, to: 420, length: 0.12, gain: 0.12 });
    if (act === 'died') v.tone({ type: 'sawtooth', from: 760, to: 50, length: 0.6, gain: 0.18 });
  },
  // Šapat s klizećim zviždukom.
  maglenka(v, act) {
    const f = around(act === 'attack' ? 520 : 290);
    const length = act === 'attack' ? 0.4 : act === 'hurt' ? 0.35 : 1.2;
    v.noise({ from: 1300, to: act === 'died' ? 200 : 2300, q: 2.4, length, attack: length * 0.4, gain: 0.32 });
    v.tone({ from: f, to: act === 'attack' ? f * 2.1 : f * 0.7, length, attack: length * 0.35, gain: 0.17, vibrato: { rate: 4.2, depth: 22 } });
  },
};

export function creatureSound(v: Voice | null, kind: CreatureKind, act: Act): void {
  if (v) VOICES[kind](v, act);
}
