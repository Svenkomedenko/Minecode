import { B, type IAudio, type IEventBus, type Settings, type Vec3 } from '../shared';
import { Ambience } from './ambience';
import { creatureSound } from './creatures';
import { AudioEngine } from './engine';
import { impact } from './materials';
import { Music } from './music';

const GESTURES = ['pointerup', 'touchend', 'keydown'] as const;

class GameAudio implements IAudio {
  private readonly engine: AudioEngine;
  private readonly ambience: Ambience;
  private readonly music: Music;
  private readonly offs: (() => void)[] = [];

  constructor(bus: IEventBus, settings: Settings) {
    this.engine = new AudioEngine(settings, () => this.ambience.start());
    this.ambience = new Ambience(this.engine);
    this.music = new Music(this.engine);
    this.subscribe(bus);
    // Nakon poziva ili zaključavanja zaslona iOS traži novu gestu, stoga slušatelji ostaju.
    for (const type of GESTURES) {
      window.addEventListener(type, this.onGesture, { passive: true, capture: true });
      this.offs.push(() => window.removeEventListener(type, this.onGesture, { capture: true }));
    }
    document.addEventListener('visibilitychange', this.onVisibility);
    this.offs.push(() => document.removeEventListener('visibilitychange', this.onVisibility));
  }

  private readonly onGesture = (): void => {
    if (!this.engine.running) this.engine.unlock();
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) this.engine.suspend();
    else this.engine.resume();
  };

  unlock(): void {
    this.engine.unlock();
  }

  applySettings(s: Settings): void {
    this.engine.applySettings(s);
  }

  update(dt: number, l: { pos: Vec3; yaw: number; night: boolean; submerged: boolean; inGame: boolean }): void {
    this.engine.setListener(l.pos, l.yaw, l.submerged);
    this.ambience.update(dt, l.night, l.submerged, l.inGame);
    if (this.engine.running) this.music.update(l.night);
  }

  private subscribe(bus: IEventBus): void {
    const e = this.engine;
    const on: IEventBus['on'] = (name, handler) => {
      const off = bus.on(name, handler);
      this.offs.push(off);
      return off;
    };
    on('block:hit', (b) => impact(e.voiceAt(b.x + 0.5, b.y + 0.5, b.z + 0.5, 0.9), b.id, 0.7, 0.9));
    on('block:broken', (b) => {
      const v = e.voiceAt(b.x + 0.5, b.y + 0.5, b.z + 0.5, 1.4);
      impact(v, b.id, 1, 1);
      impact(v, b.id, 0.6, 0.72, 0.06);
    });
    on('block:placed', (b) => impact(e.voiceAt(b.x + 0.5, b.y + 0.5, b.z + 0.5, 1.3), b.id, 0.9, 0.78));
    on('player:step', (s) => impact(e.voice(s.sprinting ? 0.5 : 0.35), s.block, 0.8, 0.85));
    on('player:jump', () => e.voice(0.14)?.noise({ from: 500, to: 1100, length: 0.12, attack: 0.03, gain: 0.6 }));
    on('player:land', (l) => {
      if (l.fall > 0.6 && !l.inWater) impact(e.voice(Math.min(1, 0.25 + l.fall * 0.09)), l.block, 1, 0.6);
    });
    on('player:splash', (s) => e.voice(s.entering ? 0.7 : 0.35)
      ?.noise({ from: s.entering ? 1500 : 700, to: s.entering ? 380 : 1300, q: 0.7, length: 0.42, gain: 0.7 })
      .tone({ from: 520, to: 190, at: 0.08, length: 0.16, gain: 0.16 }));
    on('player:damaged', () => e.voice(0.8, 'sfx', true)
      ?.tone({ type: 'triangle', from: 190, to: 70, length: 0.22, gain: 0.6 }).noise({ from: 700, to: 200, length: 0.12, gain: 0.4 }));
    on('player:died', () => e.voice(0.7, 'sfx', true)
      ?.tone({ from: 294, to: 147, length: 1.5, attack: 0.03, gain: 0.35 }).tone({ type: 'triangle', from: 220, to: 104, at: 0.25, length: 1.6, attack: 0.05, gain: 0.3 }));
    on('player:respawned', () => e.voice(0.5)?.tone({ from: 220, to: 440, length: 0.8, attack: 0.3, gain: 0.3 }));
    on('player:ate', () => {
      const v = e.voice(0.5);
      for (let i = 0; i < 3; i++) v?.noise({ from: 1300 - i * 180, to: 500, q: 1.6, at: i * 0.14, length: 0.08, gain: 0.6 });
    });
    on('player:attack', (a) => e.voice(0.3)?.noise({ from: a.hit ? 420 : 900, to: a.hit ? 160 : 2200, length: a.hit ? 0.1 : 0.16, attack: 0.02, gain: 0.8 }));
    on('item:gained', () => e.voice(0.16)?.tone({ from: 560 + Math.random() * 120, to: 920, length: 0.09, gain: 0.6 }));
    on('tool:broken', () => e.voice(0.7)
      ?.tone({ type: 'square', from: 520, to: 120, length: 0.2, gain: 0.18 }).noise({ from: 2600, to: 700, length: 0.18, gain: 0.5 }));
    on('craft:done', () => {
      const v = e.voice(0.5);
      impact(v, B.PLANKS, 0.9, 1.1);
      impact(v, B.PLANKS, 0.7, 1.4, 0.11);
      v?.tone({ from: 660, at: 0.2, length: 0.25, gain: 0.2 });
    });
    on('ui:click', () => e.voice(0.22)?.tone({ type: 'triangle', from: 480, to: 330, length: 0.05, gain: 0.7 }));
    on('ui:station', () => impact(e.voice(0.5), B.WORKSTUMP, 1, 0.8));
    on('spawn:set', () => e.voice(0.5)?.tone({ from: 196, length: 0.9, attack: 0.02, gain: 0.4 }).tone({ from: 294, at: 0.16, length: 1, gain: 0.3 }));
    on('beacon:needsCore', () => e.voice(0.4)?.tone({ type: 'triangle', from: 160, to: 140, length: 0.5, attack: 0.05, gain: 0.5 }));
    on('beacon:lit', () => this.chord([220, 277.18, 329.63, 440], 0.12, 2.8));
    on('beacon:goal', () => this.chord([146.83, 220, 293.66, 369.99, 440, 587.33], 0.32, 5));
    on('time:nightfall', () => e.voice(0.35, 'ambient')?.tone({ from: 110, to: 98, length: 2.6, attack: 0.9, gain: 0.5 }));
    on('time:dawn', () => e.voice(0.35, 'ambient')?.tone({ from: 392, to: 523.25, length: 1.6, attack: 0.6, gain: 0.25 }));
    on('creature:voice', (c) => creatureSound(e.voiceAt(c.x, c.y, c.z, 0.8), c.kind, 'voice'));
    on('creature:hurt', (c) => creatureSound(e.voiceAt(c.x, c.y, c.z, 0.9), c.kind, 'hurt'));
    on('creature:died', (c) => creatureSound(e.voiceAt(c.x, c.y, c.z, 1), c.kind, 'died'));
    on('creature:attack', (c) => creatureSound(e.voiceAt(c.x, c.y, c.z, 1), c.kind, 'attack'));
  }

  /** Razloženi akord: svaki sljedeći ton ulazi malo kasnije. */
  private chord(notes: readonly number[], gap: number, length: number): void {
    const v = this.engine.voice(0.6, 'sfx', true);
    if (!v) return;
    v.noise({ from: 300, to: 4200, q: 0.6, length: 1.1, attack: 0.7, gain: 0.2 });
    notes.forEach((f, i) => v.tone({ from: f, at: 0.2 + i * gap, length, attack: 0.05, gain: 0.2 }).tone({ type: 'triangle', from: f * 2, at: 0.2 + i * gap, length: length * 0.6, gain: 0.05 }));
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    this.engine.dispose();
  }
}

export const createAudio = (bus: IEventBus, settings: Settings): IAudio => new GameAudio(bus, settings);
