import type { IMountain, PisteHit, SkiInput, SkierState } from '../shared/contracts';

const hit: PisteHit = { piste: null, t: 0, lateral: 0, distance: 0 };

/**
 * Pomoć početnicima: prije preblizog stabla ili ruba blago prikoči, a na strmini obuzda brzinu.
 * Nikad ne skreće umjesto igrača, jer bi se tada činilo da skije ne slušaju.
 */
export function applyAssist(m: IMountain, s: SkierState, i: SkiInput): void {
  if (s.mode !== 'ski' || s.speed < 9 || i.tuck > 0.2) return;
  m.nearestPiste(s.pos.x, s.pos.z, hit);
  if (!hit.piste) return;
  const limit = hit.piste.color === 'green' ? 13 : hit.piste.color === 'blue' ? 17 : 22;
  const excess = (s.speed - limit) / 6;
  if (excess > 0) i.wedge = Math.max(i.wedge, Math.min(0.55, excess * 0.55));
}
