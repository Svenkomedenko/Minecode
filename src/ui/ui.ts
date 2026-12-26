import {
  B, isTouchDevice, type GameMode, type HudFrame, type IInputSource, type ISystems, type IUI, type ScreenName, type Settings, type Station,
  type UIDeps, type WorldMeta,
} from '../shared';
import { errorText, button, type Screen, type Tone, type UiContext } from './context';
import { Cleanup, el } from './dom';
import { glyph } from './glyphs';
import { Hud } from './hud/hud';
import { Toasts } from './hud/feed';
import { Tutorial } from './hud/tutorial';
import { createInventoryScreen } from './inventory/screen';
import { focusFirst, moveFocus } from './navigation';
import { createCreateScreen } from './screens/create';
import { createDeathScreen } from './screens/death';
import { createHelpScreen } from './screens/help';
import { createLoadingScreen } from './screens/loading';
import { createMenuScreen } from './screens/menu';
import { createPauseScreen } from './screens/pause';
import { createSettingsScreen } from './screens/settings';
import { createWorldsScreen } from './screens/worlds';
import { TouchInput } from './touch/touchInput';
import './styles/base.css';
import './styles/screens.css';
import './styles/inventory.css';
import './styles/hud.css';
import './styles/touch.css';

const PAUSING: ReadonlySet<ScreenName> = new Set(['pause', 'settings', 'help', 'inventory']);

class UserInterface implements IUI, UiContext {
  readonly api: UIDeps['api'];
  readonly bus: UIDeps['bus'];
  readonly icons: UIDeps['icons'];
  readonly touch: IInputSource;
  private readonly root: HTMLElement;
  private readonly cleanup = new Cleanup();
  private readonly pads = new TouchInput(new Cleanup());
  private readonly toasts = new Toasts(this.cleanup);
  private readonly hud: Hud;
  private readonly tutorial: Tutorial;
  private readonly loading = createLoadingScreen();
  private readonly pause: ReturnType<typeof createPauseScreen>;
  private readonly inventory: ReturnType<typeof createInventoryScreen>;
  private readonly death: ReturnType<typeof createDeathScreen>;
  private readonly screens: Readonly<Record<Exclude<ScreenName, 'game'>, Screen>>;
  private readonly rotate: HTMLElement;
  private current: ScreenName = 'loading';
  /** Zaslon na koji vode postavke i pomoć. */
  private origin: 'menu' | 'pause' = 'menu';
  private session: { systems: ISystems; mode: GameMode } | null = null;
  private paused = false;
  private settings: Settings | null = null;
  private touched = false;
  private keepPortrait = false;

  constructor(d: UIDeps) {
    this.api = d.api;
    this.bus = d.bus;
    this.icons = d.icons;
    this.root = d.root;
    this.touch = this.pads;
    this.hud = new Hud(d.bus, d.icons, this.toasts, (slot) => this.pads.selectSlot(slot), this.cleanup);
    this.tutorial = new Tutorial(d.bus, this.cleanup);
    this.pause = createPauseScreen(this, this.cleanup);
    this.inventory = createInventoryScreen(this, this.cleanup);
    this.death = createDeathScreen(this);
    this.screens = {
      loading: this.loading,
      menu: createMenuScreen(this, this.cleanup),
      worlds: createWorldsScreen(this),
      create: createCreateScreen(this),
      settings: createSettingsScreen(this),
      help: createHelpScreen(this),
      pause: this.pause,
      inventory: this.inventory,
      death: this.death,
    };
    this.rotate = el('div', { class: 'mc-rotate', testid: 'rotate-hint', attrs: { role: 'dialog', 'aria-label': 'Okrenite uređaj' } },
      glyph('turn'), el('h2', { class: 'mc-title' }, 'Okrenite uređaj'),
      el('p', {}, 'Otoci se najbolje vide u vodoravnom položaju.'),
      button({
        label: 'Nastavi ovako', testid: 'rotate-dismiss', onClick: () => {
          this.keepPortrait = true;
          this.refreshOrientation();
        },
      }));
    const screens = Object.values(this.screens);
    for (const s of screens) s.root.hidden = s !== this.loading;
    this.hud.root.hidden = true;
    this.root.classList.add('mc-ui');
    this.root.dataset.screen = this.current;
    this.root.append(this.pads.root, this.hud.root, this.tutorial.root, ...screens.map((s) => s.root), this.hud.hurt, this.toasts.root, this.rotate);
    this.subscribe();
    this.settingsChanged();
    this.refreshOrientation();
  }

  get screen(): ScreenName {
    return this.current;
  }

  private subscribe(): void {
    const c = this.cleanup;
    c.add(this.bus.on('ui:toast', (e) => this.toast(e.text, e.tone)));
    c.add(this.bus.on('block:use', (e) => {
      if (e.id === B.WORKSTUMP) this.openStation('workstump');
      else if (e.id === B.HEARTH) this.openStation('hearth');
    }));
    c.add(this.bus.on('player:died', (e) => {
      this.death.setCause(e.cause);
      this.show('death');
    }));
    c.add(this.bus.on('player:respawned', () => {
      if (this.current === 'death') this.show('game');
    }));
    c.listen(this.root, 'click', (e) => {
      if (e.target instanceof Element && e.target.closest('button, input')) this.bus.emit('ui:click', {});
    });
    c.listen(this.root, 'contextmenu', (e) => {
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    });
    // iOS Safari zanemaruje user-scalable=no; ovo sprječava zumiranje s dva prsta.
    c.listen(this.root, 'gesturestart', (e) => e.preventDefault(), { passive: false });
    c.listen<PointerEvent>(window, 'pointerdown', (e) => this.notePointer(e.pointerType), { capture: true });
    c.listen<KeyboardEvent>(window, 'keydown', (e) => this.onKey(e), { capture: true });
    c.listen(document, 'visibilitychange', () => {
      if (document.hidden && this.current === 'game' && this.session) this.show('pause');
    });
    if (typeof matchMedia === 'function') c.listen(matchMedia('(orientation: portrait)'), 'change', () => this.refreshOrientation());
  }

  // ---------------------------------------------------------------- Zasloni

  show(screen: ScreenName): void {
    const prev = this.current;
    if (screen === prev) return;
    if ((screen === 'settings' || screen === 'help') && (prev === 'menu' || prev === 'pause')) this.origin = prev;
    // Svojstvo se mijenja prije povratnih poziva jer igra na njih smije odgovoriti s novim show().
    this.current = screen;
    if (prev === 'game') {
      this.toasts.clear();
    } else {
      this.screens[prev].leave?.();
      this.screens[prev].root.hidden = true;
    }
    this.root.dataset.screen = screen;
    this.hud.root.hidden = screen !== 'game';
    this.refreshTouch();
    if (screen === 'game') {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (this.session) this.tutorial.start();
    } else {
      const next = this.screens[screen];
      next.root.hidden = false;
      next.enter?.();
      focusFirst(next.root);
    }
    this.tutorial.root.classList.toggle('is-away', screen !== 'game');
    this.syncPause();
    // Igra se ne smije nastaviti ispod upute za okretanje uređaja.
    if (screen === 'game' && this.session && !this.rotate.hidden) this.show('pause');
  }

  private syncPause(): void {
    if (!this.session) return;
    const paused = PAUSING.has(this.current);
    if (paused === this.paused) return;
    this.paused = paused;
    this.api.setPaused(paused);
  }

  go(screen: ScreenName): void {
    this.show(screen);
  }

  back(): void {
    this.show(this.origin);
  }

  async launch(from: ScreenName, failure: string, task: () => Promise<void>): Promise<boolean> {
    this.setLoading('Tražim otoke u magli…', 0);
    this.show('loading');
    try {
      await task();
      if (this.current === 'loading' && this.session) this.show('game');
      return true;
    } catch (e) {
      this.show(from);
      this.toast(errorText(failure, e), 'bad');
      return false;
    }
  }

  setLoading(text: string, progress: number): void {
    this.loading.set(text, progress);
  }

  private openStation(station: Station): void {
    if (this.current !== 'game') return;
    this.inventory.prepareStation(station);
    this.show('inventory');
    this.bus.emit('ui:station', { station });
  }

  toast(text: string, tone: Tone): void {
    this.toasts.show(text, tone);
  }

  // ---------------------------------------------------------------- Igra

  attach(session: { systems: ISystems; mode: GameMode; meta: WorldMeta } | null): void {
    this.session = session;
    this.paused = false;
    this.hud.attach(session);
    this.inventory.attach(session?.systems ?? null, session?.mode ?? 'survival');
    this.pads.setCreative(session?.mode === 'creative');
    if (session) this.pause.setWorld(session.meta);
    else this.tutorial.stop();
  }

  update(dt: number, hud: HudFrame): void {
    const s = this.api.getSettings();
    if (s !== this.settings) this.applySettings(s);
    if (this.current !== 'game') return;
    this.hud.update(dt, hud);
    this.tutorial.update(dt, hud);
  }

  settingsChanged(): void {
    this.applySettings(this.api.getSettings());
  }

  private applySettings(s: Settings): void {
    this.settings = s;
    this.pads.applySettings(s);
    this.hud.setStats(s.showStats);
    this.root.classList.toggle('is-left', s.leftHanded);
    this.refreshTouch();
  }

  /** "Automatski" slijedi vrstu uređaja, a na računalu s dodirnim zaslonom zadnji korišteni pokazivač. */
  private refreshTouch(): void {
    const mode = this.settings?.touchControls ?? 'auto';
    const on = mode === 'on' || (mode === 'auto' && (this.touched || isTouchDevice()));
    this.root.classList.toggle('has-touch', on);
    const menuOnly = !on && isTouchDevice();
    this.pads.setVisible((on || menuOnly) && this.current === 'game', menuOnly);
    this.tutorial.setTouch(on);
  }

  private notePointer(type: string): void {
    const touched = type === 'touch' || (type === 'pen' && this.touched);
    if (touched === this.touched) return;
    this.touched = touched;
    this.refreshTouch();
  }

  private refreshOrientation(): void {
    const portrait = typeof matchMedia === 'function' && matchMedia('(orientation: portrait)').matches && isTouchDevice();
    const show = portrait && !this.keepPortrait;
    this.rotate.hidden = !show;
    if (show && this.current === 'game' && this.session) this.show('pause');
  }

  private onKey(e: KeyboardEvent): void {
    if (this.current === 'game' || !this.handleKey(e)) return;
    // Isti pritisak ne smije istodobno stići do upravljanja igračem.
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  private handleKey(e: KeyboardEvent): boolean {
    if (this.current === 'game') return false;
    if (e.code === 'KeyE' && this.current === 'inventory') {
      if (!e.repeat) this.show('game');
      return true;
    }
    if (e.code === 'Escape' || (e.code === 'KeyP' && this.current === 'pause')) {
      if (!e.repeat) this.escape();
      return true;
    }
    // Tipka koju je igrač držao u igri ne smije pritisnuti gumb zaslona koji se upravo otvorio.
    if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) return true;
    return moveFocus(this.screens[this.current].root, e);
  }

  private escape(): void {
    switch (this.current) {
      case 'inventory':
      case 'pause':
        this.show('game');
        break;
      case 'settings':
      case 'help':
        this.back();
        break;
      case 'worlds':
      case 'create':
        this.show('menu');
        break;
    }
  }

  dispose(): void {
    this.touch.dispose();
    this.cleanup.dispose();
    this.root.classList.remove('mc-ui', 'has-touch', 'is-left');
    delete this.root.dataset.screen;
    for (const s of Object.values(this.screens)) s.root.remove();
    for (const n of [this.hud.root, this.hud.hurt, this.tutorial.root, this.toasts.root, this.rotate]) n.remove();
  }
}

export const createUI = (d: UIDeps): IUI => new UserInterface(d);
