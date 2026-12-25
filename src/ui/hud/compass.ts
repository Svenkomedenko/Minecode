import { BEACON_GOAL, type IBeacons, type Vec3 } from '../../shared';
import { el, setText } from '../dom';
import { glyph } from '../glyphs';

const MARKS = ['S', '·', 'I', '·', 'J', '·', 'Z', '·'];
/** Vidljivi dio trake u stupnjevima. */
const VIEW = 180;
const LOOKUP_SECONDS = 0.5;

const wrap = (deg: number): number => ((deg % 360) + 360) % 360;

/** Smjer od igrača prema točki u stupnjevima, 0 = sjever (-Z), 90 = istok (+X). */
export const bearing = (dx: number, dz: number): number => wrap((Math.atan2(dx, -dz) * 180) / Math.PI);

/** Kompas s oznakom najbližeg neupaljenog svjetionika i napretkom prema cilju. */
export class Compass {
  readonly root: HTMLElement;
  private readonly strip = el('div', { class: 'mc-compass__strip', attrs: { 'aria-hidden': 'true' } });
  private readonly marker = el('div', { class: 'mc-compass__marker' }, glyph('tower'));
  private readonly distance = el('span', { class: 'mc-compass__distance', testid: 'beacon-distance' });
  private readonly pips: HTMLElement[] = [];
  private readonly progress: HTMLElement;
  private beacons: IBeacons | null = null;
  private target: Vec3 | null = null;
  private wait = 0;
  private heading = -1;
  private side = NaN;
  private meters = -1;
  private lit = -1;

  constructor() {
    // Traka pokriva 720 stupnjeva da se pri svakom smjeru vide oba ruba.
    for (let i = 0; i < 16; i++) this.strip.append(el('span', i % 2 === 0 ? { class: 'is-main' } : {}, MARKS[(i + 4) % 8]!));
    for (let i = 0; i < BEACON_GOAL; i++) this.pips.push(el('i'));
    this.progress = el('span', { class: 'mc-compass__pips', testid: 'beacon-progress', attrs: { role: 'img' } }, ...this.pips);
    this.marker.hidden = true;
    this.root = el('div', { class: 'mc-compass', testid: 'compass' },
      el('div', { class: 'mc-compass__window' }, this.strip, this.marker),
      el('div', { class: 'mc-compass__line' }, this.progress, this.distance));
  }

  attach(beacons: IBeacons | null): void {
    this.beacons = beacons;
    this.target = null;
    this.wait = 0;
    this.lit = -1;
  }

  update(dt: number, pos: Vec3, yaw: number): void {
    if (!this.beacons) return;
    const lit = this.beacons.lit.length;
    this.wait -= dt;
    if (this.wait <= 0 || lit !== this.lit) {
      this.wait = LOOKUP_SECONDS;
      this.target = this.beacons.nearestUnlit(pos.x, pos.z);
    }
    if (lit !== this.lit) {
      this.lit = lit;
      this.pips.forEach((p, i) => p.classList.toggle('is-lit', i < lit));
      this.progress.setAttribute('aria-label', `Upaljeni svjetionici: ${lit} od ${BEACON_GOAL}`);
      this.progress.dataset.lit = String(lit);
    }
    const heading = Math.round(wrap((-yaw * 180) / Math.PI) * 2) / 2;
    if (heading !== this.heading) {
      this.heading = heading;
      // Traka počinje na -180 stupnjeva, a svaka oznaka stoji u sredini svojih 45.
      this.strip.style.transform = `translateX(${(-(heading + 180 + 22.5 - VIEW / 2) / 720) * 100}%)`;
    }
    this.updateMarker(pos);
  }

  private updateMarker(pos: Vec3): void {
    const t = this.target;
    this.marker.hidden = t === null;
    if (!t) {
      if (this.meters !== -1) setText(this.distance, '');
      this.meters = -1;
      this.side = NaN;
      return;
    }
    const dx = t.x + 0.5 - pos.x;
    const dz = t.z + 0.5 - pos.z;
    const relative = wrap(bearing(dx, dz) - this.heading + 180) - 180;
    const side = Math.round(Math.max(-82, Math.min(82, relative)) * 2) / 2;
    if (side !== this.side) {
      this.side = side;
      this.marker.style.transform = `translateX(${(side / VIEW) * 100}%)`;
      this.marker.classList.toggle('is-edge', Math.abs(side) === 82);
    }
    const meters = Math.round(Math.hypot(dx, dz));
    if (meters !== this.meters) {
      this.meters = meters;
      setText(this.distance, `${meters} m`);
    }
  }
}
