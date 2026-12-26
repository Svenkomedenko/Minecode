import type { HudFrame, IEventBus } from '../../shared';
import { el, setText, type Cleanup } from '../dom';
import { button } from '../context';
import { glyph, type GlyphName } from '../glyphs';

const KEY = 'minecode:upute';
/** Uputa se povlači i sama, jer uz zaključan pokazivač miša gumb nije dostupan. */
const STEP_SECONDS = 20;
const DONE_SECONDS = 0.7;

const STEPS: readonly { icon: GlyphName; touch: string; keys: string }[] = [
  { icon: 'stick', touch: 'Prst na strani bez gumba stvara palicu. Povucite je i hodajte.', keys: 'Hodajte tipkama W A S D.' },
  { icon: 'look', touch: 'Drugim prstom povlačite po zaslonu i gledajte oko sebe.', keys: 'Mišem gledajte oko sebe.' },
  { icon: 'dig', touch: 'Naciljajte tlo ispred sebe i držite gumb za kopanje.', keys: 'Naciljajte tlo i držite lijevi gumb miša.' },
  { icon: 'build', touch: 'Odaberite blok u traci i dodirnite gumb za gradnju.', keys: 'Odaberite blok (1 do 8) i pritisnite desni gumb miša.' },
];

function wasSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Četiri kratke upute pri prvoj igri; svaka nestaje čim igrač napravi opisano. */
export class Tutorial {
  readonly root: HTMLElement;
  private readonly icon = el('span', { class: 'mc-guide__icon' });
  private readonly text = el('p');
  private readonly dots = STEPS.map(() => el('i'));
  private step = -1;
  private time = 0;
  private done = false;
  private touch = false;
  private startX = 0;
  private startZ = 0;
  private startYaw = 0;
  private measured = false;

  constructor(bus: IEventBus, cleanup: Cleanup) {
    this.root = el('aside', { class: 'mc-guide', testid: 'tutorial', attrs: { 'aria-label': 'Kratka uputa' } },
      this.icon, el('div', {}, this.text, el('span', { class: 'mc-guide__dots' }, ...this.dots)),
      button({ label: 'Zatvori upute', testid: 'tutorial-close', icon: 'close', iconOnly: true, kind: 'quiet', onClick: () => this.finish() }));
    this.root.hidden = true;
    cleanup.add(bus.on('block:hit', () => this.complete(2)));
    cleanup.add(bus.on('block:broken', () => this.complete(2)));
    cleanup.add(bus.on('block:placed', () => this.complete(3)));
  }

  start(): void {
    if (this.step < 0 && !wasSeen()) this.enter(0);
  }

  /** Prekida prikaz bez pamćenja, npr. pri izlasku u izbornik. */
  stop(): void {
    this.step = -1;
    this.root.hidden = true;
  }

  setTouch(touch: boolean): void {
    if (touch === this.touch) return;
    this.touch = touch;
    this.paint();
  }

  update(dt: number, hud: HudFrame): void {
    if (this.step < 0) return;
    this.time += dt;
    if (this.done) {
      if (this.time > DONE_SECONDS) this.next();
      return;
    }
    if (!this.measured) {
      this.measured = true;
      this.startX = hud.pos.x;
      this.startZ = hud.pos.z;
      this.startYaw = hud.yaw;
    }
    if (this.step === 0 && Math.hypot(hud.pos.x - this.startX, hud.pos.z - this.startZ) > 2) this.complete(0);
    if (this.step === 1 && Math.abs(hud.yaw - this.startYaw) > 0.7) this.complete(1);
    if (this.time > STEP_SECONDS) this.next();
  }

  private enter(step: number): void {
    this.step = step;
    this.time = 0;
    this.done = false;
    this.measured = false;
    this.root.hidden = false;
    this.paint();
  }

  private paint(): void {
    const s = STEPS[this.step];
    if (!s) return;
    this.icon.replaceChildren(glyph(this.done ? 'check' : s.icon));
    setText(this.text, this.touch ? s.touch : s.keys);
    this.root.classList.toggle('is-done', this.done);
    this.dots.forEach((d, i) => d.classList.toggle('is-on', i <= this.step));
  }

  private complete(step: number): void {
    if (this.step !== step || this.done) return;
    this.done = true;
    this.time = 0;
    this.paint();
  }

  private next(): void {
    if (this.step + 1 < STEPS.length) this.enter(this.step + 1);
    else this.finish();
  }

  private finish(): void {
    this.stop();
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      // Bez pohrane će se uputa prikazati i idući put.
    }
  }
}
