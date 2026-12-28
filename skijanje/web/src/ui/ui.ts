import type { HudState, IGameApi, IUI, RaceResult, Screen } from '../shared/contracts';
import type { MountainData, RaceData } from '../shared/mountain-types';
import { backdrop } from './backdrop';
import { device } from './device';
import { h } from './dom';
import { Hud } from './hud';
import { icon } from './icons';
import type { TextVars, Translate } from './i18n';
import { MenuNav } from './nav';
import * as screens from './screens';
import './style.css';

const TOAST_MS = 2600;
/** Podzasloni koje igrač otvara sam; pokretanje igre u pozadini ne smije ga iz njih izbaciti. */
const BROWSING: ReadonlySet<Screen> = new Set(['free', 'races', 'lifts', 'settings', 'help', 'credits', 'loading']);

class UI implements IUI {
  private current: Screen = 'none';
  private origin: 'main' | 'pause' = 'main';
  private readonly host = h('div', { class: 'screens' });
  private readonly back: HTMLElement;
  private readonly toasts = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
  private readonly progress = h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i'));
  private readonly rotate: HTMLElement;
  private readonly hud: Hud;
  private readonly nav: MenuNav;
  private readonly ctx: screens.ScreenContext;
  private readonly off: (() => void)[] = [];
  private readonly timers = new Set<number>();
  private playing = false;
  private readonly saved: HudState = {
    speed: 0, altitude: 0, drop: 0, piste: null, surface: 'groomed', mode: 'ski', canRecover: false, liftPrompt: null,
    ride: null, race: null, tutorial: null, mapX: 0, mapZ: 0, heading: 0, fps: 0, airTime: 0,
  };

  constructor(private readonly root: HTMLElement, private readonly api: IGameApi, private readonly t: Translate) {
    this.hud = new Hud(t, api);
    this.back = h('div', { class: 'backdrop', html: backdrop() });
    this.rotate = h('div', { class: 'rotate' });
    this.nav = new MenuNav(root, () => this.goBack());
    this.ctx = {
      api, t, go: (s) => this.open(s), back: () => this.goBack(), toast: (k) => this.toast(k),
      choice: { spawn: null, race: null, difficulty: 'medium', ghost: true, helpTab: device.last },
      mountain: api.mountain, result: null, hud: null,
    };
    root.classList.add('bijeli-rub');
    root.append(this.back, this.hud.el, this.host, this.progress, this.toasts, this.rotate);
    document.querySelector('#ucitavanje')?.remove();
    this.drawRotate();
    const syncDevice = (): void => { root.dataset['device'] = device.last; };
    syncDevice();
    device.listeners.add(syncDevice);
    this.off.push(() => device.listeners.delete(syncDevice));
    this.off.push(t.onChange(() => { this.hud.labels(); this.drawRotate(); if (this.current !== 'none') this.render(true); }));
    const click = (e: Event): void => { if ((e.target as Element).closest('button')) root.dispatchEvent(new CustomEvent('ui-klik')); };
    root.addEventListener('click', click);
    this.off.push(() => root.removeEventListener('click', click));
  }

  get screen(): Screen { return this.current; }

  show(screen: Screen): void {
    if (screen === 'main' && !this.playing && BROWSING.has(this.current)) return;
    if (screen === 'main') this.playing = false;
    if (screen === 'none') { this.playing = true; if (this.current !== 'pause') this.hud.reset(); }
    this.open(screen);
  }

  setProgress(p: number, label?: string): void {
    const value = Math.min(1, Math.max(0, p));
    this.progress.classList.toggle('done', value >= 1);
    this.progress.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    const bar = this.progress.firstElementChild;
    if (bar instanceof HTMLElement) bar.style.transform = `scaleX(${value})`;
    const text = this.host.querySelector('[data-load-label]');
    if (text) text.textContent = label ? this.t(label) : `${Math.round(value * 100)} %`;
  }

  updateHud(dt: number, hud: HudState): void {
    device.speed = hud.speed;
    this.saved.mapX = hud.mapX; this.saved.mapZ = hud.mapZ; this.saved.heading = hud.heading;
    this.ctx.hud = this.saved;
    if (this.current === 'none') this.hud.update(dt, hud);
  }

  showResult(r: RaceResult, race: RaceData): void {
    this.ctx.result = { r, race };
    this.open('results');
  }

  toast(key: string, vars?: TextVars): void {
    const el = h('div', { class: 'toast' }, this.t(key, vars));
    // Nova poruka istog sadržaja zamjenjuje staru umjesto da se slažu jedna ispod druge.
    for (const other of this.toasts.children) if (other.textContent === el.textContent) other.remove();
    while (this.toasts.children.length > 1) this.toasts.firstElementChild?.remove();
    this.toasts.append(el);
    const id = window.setTimeout(() => { this.timers.delete(id); el.remove(); }, TOAST_MS);
    this.timers.add(id);
  }

  mountainReady(m: MountainData): void {
    this.ctx.mountain = m;
    this.back.classList.add('gone');
    this.setProgress(1);
    if (this.current === 'free' || this.current === 'races' || this.current === 'lifts') this.render(true);
  }

  dispose(): void {
    for (const f of this.off) f();
    for (const id of this.timers) clearTimeout(id);
    this.nav.dispose();
    for (const el of [this.back, this.hud.el, this.host, this.progress, this.toasts, this.rotate]) el.remove();
    this.root.classList.remove('bijeli-rub');
  }

  private open(screen: Screen): void {
    if (screen === 'settings' || screen === 'help') { if (this.current === 'main' || this.current === 'pause') this.origin = this.current; }
    this.current = screen;
    this.render(false);
  }

  private render(keepFocus: boolean): void {
    const { ctx, current } = this;
    const index = keepFocus ? [...this.host.querySelectorAll('button, input')].indexOf(document.activeElement as HTMLElement) : -1;
    const scroll = keepFocus ? this.host.querySelector('[data-scroll]')?.scrollTop ?? 0 : 0;
    this.root.dataset['screen'] = current;
    this.root.toggleAttribute('data-calm', this.api.getSettings().reducedMotion);
    this.hud.el.hidden = current !== 'none';
    const el = current === 'main' ? screens.mainScreen(ctx)
      : current === 'loading' ? screens.loadingScreen(ctx, () => this.goBack())
        : current === 'free' ? screens.freeScreen(ctx, 'pistes')
          : current === 'lifts' ? screens.freeScreen(ctx, 'lifts')
            : current === 'races' ? screens.racesScreen(ctx)
              : current === 'settings' ? screens.settingsScreen(ctx)
                : current === 'help' ? screens.helpScreen(ctx)
                  : current === 'pause' ? screens.pauseScreen(ctx)
                    : current === 'results' ? screens.resultsScreen(ctx)
                      : current === 'credits' ? screens.creditsScreen(ctx) : null;
    this.host.replaceChildren(...(el ? [el] : []));
    if (!el) { this.nav.close(); return; }
    if (keepFocus) el.classList.add('still');
    this.nav.open(el);
    if (index >= 0) [...this.host.querySelectorAll<HTMLElement>('button, input')][index]?.focus({ preventScroll: true });
    const body = this.host.querySelector('[data-scroll]');
    if (body) body.scrollTop = scroll;
  }

  private goBack(): void {
    switch (this.current) {
      case 'pause': this.api.resume(); break;
      case 'settings': case 'help': this.open(this.origin); break;
      case 'results': this.api.toMenu(); break;
      case 'loading': this.api.toMenu(); this.open('main'); break;
      case 'main': case 'none': break;
      default: this.open('main');
    }
  }

  private drawRotate(): void {
    this.rotate.replaceChildren(h('span', { html: icon('rotate') }), h('p', {}, this.t('app.rotate')),
      h('button', { type: 'button', class: 'btn', onClick: () => { this.rotate.dataset['off'] = '1'; } }, h('span', {}, this.t('app.rotateDismiss'))));
  }
}

export function createUI(root: HTMLElement, api: IGameApi, t: Translate): IUI { return new UI(root, api, t); }
