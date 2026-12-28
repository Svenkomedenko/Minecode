import type { SkiInput, SkierState } from '../shared/contracts';

interface Step {
  key: string;
  /** Prirast napretka 0..1 u ovom koraku; vježba je gotova kad zbroj dosegne 1. */
  gain(dt: number, s: SkierState, i: SkiInput): number;
}

const moving = (s: SkierState, v: number): boolean => s.mode === 'ski' && s.speed > v;

const STEPS: readonly Step[] = [
  { key: 'tutorial.pole', gain: (dt, s) => (s.polePhase > 0 ? dt / 2 : 0) + (moving(s, 3) ? dt / 2 : 0) },
  { key: 'tutorial.glide', gain: (dt, s) => (moving(s, 3.5) ? dt / 3 : 0) },
  { key: 'tutorial.wedge', gain: (dt, s) => (s.wedge > 0.4 && s.mode === 'ski' ? dt / 2.5 : 0) },
  { key: 'tutorial.wedgeTurn', gain: (dt, s, i) => (s.wedge > 0.3 && Math.abs(i.steer) > 0.3 ? dt / 3 : 0) },
  { key: 'tutorial.parallel', gain: (dt, s, i) => (moving(s, 4) && s.wedge < 0.3 && Math.abs(i.steer) > 0.4 ? dt / 5 : 0) },
  { key: 'tutorial.carve', gain: (dt, s) => (moving(s, 6) && s.carve > 0.45 ? dt / 2.5 : 0) },
  { key: 'tutorial.tuck', gain: (dt, s) => (moving(s, 5) && s.tuck > 0.6 ? dt / 2.5 : 0) },
  { key: 'tutorial.hockey', gain: (dt, s, i) => (i.brake > 0.5 && s.skid > 0.3 ? dt / 0.8 : 0) },
  { key: 'tutorial.jump', gain: (_dt, s) => (s.mode === 'air' && s.airTime > 0.18 ? 1 : 0) },
  { key: 'tutorial.lift', gain: () => 0 },
];

/** Obuka: niz vježbi koje igra prepoznaje iz stvarnog gibanja, a ne iz pritisnutih tipki. */
export class Tutorial {
  private index = 0;
  readonly view = { step: 1, total: STEPS.length, textKey: 'tutorial.pole', progress: 0 };

  /** Vraća 'step' kad je vježba svladana i 'done' nakon zadnje. */
  update(dt: number, s: SkierState, i: SkiInput, onLift: boolean): 'step' | 'done' | null {
    const step = STEPS[this.index];
    if (!step) return null;
    const last = this.index === STEPS.length - 1;
    this.view.progress = Math.min(1, this.view.progress + (last ? (onLift ? 1 : 0) : step.gain(dt, s, i)));
    if (this.view.progress < 1) return null;
    this.index += 1;
    const next = STEPS[this.index];
    if (!next) return 'done';
    this.view.step = this.index + 1;
    this.view.textKey = next.key;
    this.view.progress = 0;
    return 'step';
  }
}
