import { MAX_FOOD, MAX_HEALTH, type IClock, type IVitals } from '../../shared';
import { el, fromMarkup, setText } from '../dom';
import { glyph } from '../glyphs';

/** Luk od 270 stupnjeva s duljinom normiranom na 100, pa je pomak crte izravno postotak. */
const arc = (r: number, cls: string): string => {
  const d = r * Math.SQRT1_2;
  const path = `M${50 - d} ${50 + d}A${r} ${r} 0 1 1 ${50 + d} ${50 + d}`;
  return `<path class="mc-arc mc-arc--back" d="${path}"/><path class="mc-arc ${cls}" pathLength="100" d="${path}"/>`;
};

const GAUGE = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r="49" class="mc-gauge__glass"/>
  ${arc(43, 'mc-arc--health')}${arc(33, 'mc-arc--food')}
  <circle class="mc-arc mc-arc--air" pathLength="100" cx="50" cy="50" r="48" transform="rotate(-90 50 50)"/>
</svg>`;

const DIAL = `<svg viewBox="0 0 60 34" aria-hidden="true"><defs><clipPath id="mc-sky"><path d="M0 0h60v30H0Z"/></clipPath></defs>
  <g clip-path="url(#mc-sky)"><path d="M6 30A24 24 0 0 1 54 30" class="mc-dial__path"/>
  <g class="mc-dial__orbs"><circle cx="30" cy="6" r="5.5" class="mc-dial__sun"/><path d="M26 49a6 6 0 1 0 8 0 5 5 0 0 1-8 0Z" class="mc-dial__moon"/></g></g>
  <path d="M2 31Q9 28 16 31T30 31T44 31T58 31" class="mc-dial__sea"/></svg>`;

/** Barometar stanja: vanjski luk je životna snaga, unutarnji sitost, tanki rub je zrak. */
export class VitalsGauge {
  readonly root: HTMLElement;
  private readonly gauge = fromMarkup(GAUGE);
  private readonly healthArc = this.gauge.querySelector<SVGElement>('.mc-arc--health')!;
  private readonly foodArc = this.gauge.querySelector<SVGElement>('.mc-arc--food')!;
  private readonly airArc = this.gauge.querySelector<SVGElement>('.mc-arc--air')!;
  private readonly healthText = el('b', { testid: 'hud-health' });
  private readonly foodText = el('b', { testid: 'hud-food' });
  private readonly body = el('div', { class: 'mc-gauge', testid: 'hud-vitals', attrs: { role: 'img' } });
  private readonly dial = fromMarkup(DIAL);
  private readonly orbs = this.dial.querySelector<SVGElement>('.mc-dial__orbs')!;
  private readonly day = el('span', { testid: 'hud-day' });
  private vitals: IVitals | null = null;
  private clock: IClock | null = null;
  private health = -1;
  private food = -1;
  private air = -1;
  private angle = NaN;
  private shownDay = -1;

  constructor() {
    this.body.append(this.gauge, el('div', { class: 'mc-gauge__core' },
      el('span', { class: 'is-health' }, glyph('life'), this.healthText), el('span', { class: 'is-food' }, glyph('bowl'), this.foodText)));
    this.root = el('div', { class: 'mc-vitals' }, this.body, el('div', { class: 'mc-dial' }, this.dial, this.day));
  }

  attach(vitals: IVitals | null, clock: IClock | null, showVitals: boolean): void {
    this.vitals = vitals;
    this.clock = clock;
    this.body.hidden = !showVitals;
    this.health = this.food = this.air = this.shownDay = -1;
  }

  update(air: number): void {
    const v = this.vitals;
    const c = this.clock;
    if (!v || !c) return;
    // Zaokruživanje prema gore: 0 se prikazuje tek kad snage doista nema.
    const health = Math.ceil((v.health / MAX_HEALTH) * 100);
    const food = Math.ceil((v.food / MAX_FOOD) * 100);
    if (health !== this.health || food !== this.food) {
      this.health = health;
      this.food = food;
      this.healthArc.style.strokeDashoffset = String(100 - health);
      this.foodArc.style.strokeDashoffset = String(100 - food);
      setText(this.healthText, String(health));
      setText(this.foodText, String(food));
      this.body.setAttribute('aria-label', `Životna snaga ${health} od 100, sitost ${food} od 100`);
      this.body.classList.toggle('is-weak', health <= 25);
      this.body.classList.toggle('is-hungry', food <= 20);
    }
    const airLevel = Math.round(air * 50) * 2;
    if (airLevel !== this.air) {
      this.air = airLevel;
      this.airArc.style.strokeDashoffset = String(100 - airLevel);
      this.body.classList.toggle('is-diving', airLevel < 100);
    }
    const angle = Math.round((c.time - 0.29) * 360);
    if (angle !== this.angle) {
      this.angle = angle;
      this.orbs.style.transform = `rotate(${angle}deg)`;
    }
    if (c.day !== this.shownDay) {
      this.shownDay = c.day;
      setText(this.day, `${c.day}. dan`);
    }
  }
}
