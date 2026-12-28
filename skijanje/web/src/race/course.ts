import type { GhostTrack } from '../shared/contracts';
import type { RaceData } from '../shared/mountain-types';
import { GHOST_RATE } from './ghost';

/** Dopušten prolaz skijom tik uz motku, da greška od nekoliko centimetara ne kažnjava igrača. */
const MARGIN = 0.3;
/** Ravnina vrata prijeđena izvan motki: vrata su propuštena tek kad je skijaš ovoliko dalje, dotad se može vratiti. */
const LOST_AFTER = 12;

export interface CourseListener {
  /** `time` je točan trenutak prolaska, interpoliran unutar okvira. */
  gate(index: number, ok: boolean, time: number): void;
  finish(time: number): void;
}

/** Prati prolazak jednog skijaša kroz vrata i cilj iz uzastopnih položaja. */
export class CourseTracker {
  next = 0;
  missed = 0;
  finished = false;
  private px = 0;
  private pz = 0;
  private hit = 0;

  constructor(private readonly race: RaceData, private readonly on: CourseListener) {}

  place(x: number, z: number): void { this.px = x; this.pz = z; }

  /** `time` je vrijeme na kraju okvira duljine dt. */
  move(x: number, z: number, time: number, dt: number): void {
    if (this.finished) return;
    const gates = this.race.gates;
    // U jednom okviru može proći više vrata samo pri vrlo dugom dt; petlja to ipak ispravno obradi.
    for (let guard = 0; guard < gates.length; guard++) {
      const g = gates[this.next];
      if (!g) break;
      if (this.crosses(g.x, g.z, g.heading, g.width / 2 + MARGIN, x, z)) { this.pass(true, time - dt * (1 - this.hit)); continue; }
      const following = gates[this.next + 1];
      const skipped = following !== undefined && this.crosses(following.x, following.z, following.heading, following.width / 2 + MARGIN, x, z);
      const beyond = -(x - g.x) * Math.sin(g.heading) - (z - g.z) * Math.cos(g.heading);
      if (skipped || beyond > LOST_AFTER) { this.pass(false, time); continue; }
      break;
    }
    const f = this.race.finish;
    if (this.next >= gates.length - 3 && this.crosses(f.x, f.z, f.heading, f.width / 2 + 3, x, z)) {
      const at = time - dt * (1 - this.hit);
      while (this.next < gates.length) this.pass(false, at);
      this.finished = true;
      this.on.finish(at);
    }
    this.px = x; this.pz = z;
  }

  private pass(ok: boolean, time: number): void {
    const i = this.next++;
    if (!ok) this.missed++;
    this.on.gate(i, ok, time);
  }

  /** Siječe li pomak od prošlog do novog položaja crtu širine 2·half okomitu na smjer? Udio pomaka ostaje u `hit`. */
  private crosses(cx: number, cz: number, heading: number, half: number, x: number, z: number): boolean {
    const fx = -Math.sin(heading); const fz = -Math.cos(heading);
    const a = (this.px - cx) * fx + (this.pz - cz) * fz;
    const b = (x - cx) * fx + (z - cz) * fz;
    if (!(a < 0 && b >= 0)) return false;
    const t = a / (a - b);
    const lx = this.px + (x - this.px) * t - cx; const lz = this.pz + (z - this.pz) * t - cz;
    this.hit = t;
    return Math.abs(lx * -fz + lz * fx) <= half;
  }
}

/** Prolazna vremena snimljene vožnje; računaju se iz putanje pa rekord ne mora posebno čuvati prolaze. */
export function ghostSplits(race: RaceData, ghost: GhostTrack): number[] {
  const times: number[] = [];
  let missed = 0;
  const tracker = new CourseTracker(race, {
    gate: (i, ok, t) => { if (!ok) missed++; if (race.splits.includes(i)) times.push(t + missed * race.missPenalty); },
    finish: () => undefined,
  });
  const p = ghost.samples; const n = Math.floor(p.length / 6);
  tracker.place(p[0] ?? 0, p[2] ?? 0);
  for (let i = 1; i < n; i++) tracker.move(p[i * 6] ?? 0, p[i * 6 + 2] ?? 0, i / GHOST_RATE, 1 / GHOST_RATE);
  return times;
}
