import type { IInputSource, InputFrame, ScreenPoint, Settings } from '../../shared';
import { el, type Cleanup } from '../dom';
import { glyph, type GlyphName } from '../glyphs';

const STICK_RADIUS = 54;
const DEAD_ZONE = 0.16;
/** Udio otklona pri kojem je hod pun, pa trčanje na rubu ostaje zaseban pokret. */
const FULL_WALK = 0.72;
const SPRINT_ON = 0.95;
const SPRINT_OFF = 0.82;
/** Prst dalje od ovoga povlači središte palice za sobom, da je povratak brz. */
const FOLLOW = 1.35;
/** Širina i vrh područja u kojem dodir stvara palicu. */
const STICK_ZONE = { width: 0.36, top: 0.36 };
const LOOK_RADIANS_PER_PX = 0.0054;
/** Podrhtavanje palca na gumbu ne smije pomicati nišan. */
const BUTTON_SLOP = 7;
const DOUBLE_TAP_MS = 320;
/** Prst koji ovoliko miruje na prizoru kopa; ako se podigne prije, gradi. */
const DIG_AFTER_MS = 240;
/** Pomak nakon kojeg je dodir prizora samo pogled. */
const TAP_SLOP = 10;

type HoldKey = 'jump' | 'primary' | 'secondary' | 'descend';
type PressKey = 'openInventory' | 'pause';
type Role = 'stick' | 'look' | HoldKey;
/** Dodir prizora: još neodlučen, samo pogled ili kopanje bloka pod prstom. */
type Touch = 'waiting' | 'look' | 'dig';

interface Finger {
  role: Role;
  x: number;
  y: number;
  /** Kod gumba: je li prst prešao prag nakon kojeg i on okreće pogled. */
  looking: boolean;
  touch: Touch;
  since: number;
  startX: number;
  startY: number;
}

const HOLDS: readonly { key: HoldKey; label: string; icon: GlyphName; testid: string }[] = [
  { key: 'primary', label: 'Kopaj ili udari', icon: 'dig', testid: 'touch-dig' },
  { key: 'secondary', label: 'Gradi ili uporabi', icon: 'build', testid: 'touch-build' },
  { key: 'jump', label: 'Skok', icon: 'jump', testid: 'touch-jump' },
  { key: 'descend', label: 'Spusti se', icon: 'descend', testid: 'touch-descend' },
];

function idleFrame(): InputFrame {
  return {
    moveX: 0, moveZ: 0, lookX: 0, lookY: 0, jump: false, sprint: false, descend: false, primary: false, secondary: false,
    point: null, autoJump: false, toggleFly: false, openInventory: false, pause: false, hotbarSelect: null, hotbarStep: 0,
  };
}

/** Dodirni unos: plutajuća palica, pogled povlačenjem i gumbi, svaki prst prati se zasebno. */
export class TouchInput implements IInputSource {
  readonly root: HTMLElement;
  private readonly stick = el('div', { class: 'mc-stick', testid: 'touch-stick' }, el('div', { class: 'mc-stick__knob' }));
  private readonly knob = this.stick.firstElementChild as HTMLElement;
  private readonly buttons = new Map<HoldKey, HTMLElement>();
  private readonly fingers = new Map<number, Finger>();
  private readonly frame = idleFrame();
  /** Dodir kraći od okvira mora se vidjeti barem u jednom uzorku. */
  private readonly tapped: Record<HoldKey, boolean> = { jump: false, primary: false, secondary: false, descend: false };
  private readonly point: ScreenPoint = { x: 0, y: 0 };
  /** Kratak dodir prizora koji čeka idući okvir. */
  private tap = false;
  private readonly pressed: Record<PressKey, boolean> = { openInventory: false, pause: false };
  private enabled = true;
  private visible = false;
  private menuOnly = false;
  private creative = false;
  private leftHanded = false;
  private scale = 1;
  private lookGain = LOOK_RADIANS_PER_PX;
  private lookSign = 1;
  private originX = 0;
  private originY = 0;
  private moveX = 0;
  private moveZ = 0;
  private sprint = false;
  private lookX = 0;
  private lookY = 0;
  private toggleFly = false;
  private slot: number | null = null;
  private lastJump = -Infinity;

  constructor(private readonly cleanup: Cleanup) {
    for (const h of HOLDS) {
      this.buttons.set(h.key, el('div', { class: `mc-pad mc-pad--${h.key}`, testid: h.testid, attrs: { role: 'button', 'aria-label': h.label, 'data-hold': h.key } }, glyph(h.icon)));
    }
    this.root = el('div', { class: 'mc-touch', testid: 'touch-layer' },
      this.stick,
      el('div', { class: 'mc-pads' }, ...this.buttons.values()),
      el('div', { class: 'mc-touch__top' },
        this.press('openInventory', 'Ranac', 'pack', 'touch-inventory'),
        this.press('pause', 'Pauza', 'pause', 'touch-pause')));
    this.root.hidden = true;

    cleanup.listen<PointerEvent>(this.root, 'pointerdown', (e) => this.onDown(e));
    cleanup.listen<PointerEvent>(window, 'pointermove', (e) => this.onMove(e));
    cleanup.listen<PointerEvent>(window, 'pointerup', (e) => this.onUp(e));
    cleanup.listen<PointerEvent>(window, 'pointercancel', (e) => this.release(e.pointerId));
    cleanup.listen(window, 'blur', () => this.reset());
    cleanup.listen(window, 'orientationchange', () => this.reset());
    cleanup.listen(document, 'visibilitychange', () => this.reset());
    // Bez ovoga iOS Safari pri dugom ili dvostrukom dodiru pokreće povećalo i zumiranje.
    cleanup.listen(this.root, 'touchstart', (e) => e.preventDefault(), { passive: false });
    cleanup.listen(this.root, 'touchmove', (e) => e.preventDefault(), { passive: false });
  }

  private press(key: PressKey, label: string, icon: GlyphName, testid: string): HTMLElement {
    return el('button', { class: 'mc-pad mc-pad--top', testid, attrs: { type: 'button', 'aria-label': label, 'data-press': key, tabindex: '-1' } }, glyph(icon));
  }

  applySettings(s: Settings): void {
    this.lookGain = LOOK_RADIANS_PER_PX * s.touchSensitivity;
    this.lookSign = s.invertY ? -1 : 1;
    if (this.leftHanded !== s.leftHanded || this.scale !== s.touchScale) this.reset();
    this.leftHanded = s.leftHanded;
    this.scale = s.touchScale;
    this.root.classList.toggle('is-left', s.leftHanded);
    this.root.style.setProperty('--touch-scale', String(s.touchScale));
  }

  setCreative(on: boolean): void {
    this.creative = on;
    this.buttons.get('descend')!.hidden = !on;
  }

  /**
   * Prikaz ovisi o zaslonu i uređaju; skriveni sloj ne daje unos. Uz `menuOnly` ostaju samo
   * ranac i pauza, jer bez njih na uređaju bez tipkovnice nema izlaza iz igre.
   */
  setVisible(on: boolean, menuOnly = false): void {
    this.root.classList.toggle('is-menu-only', menuOnly);
    if (on === this.visible && menuOnly === this.menuOnly) return;
    this.visible = on;
    this.menuOnly = menuOnly;
    this.root.hidden = !on;
    this.reset();
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    this.reset();
  }

  /** Dodir mjesta u traci za brzi odabir. */
  selectSlot(slot: number): void {
    if (this.active) this.slot = slot;
  }

  private get active(): boolean {
    return this.enabled && this.visible;
  }

  sample(): InputFrame {
    const f = this.frame;
    f.moveX = this.moveX;
    f.moveZ = this.moveZ;
    f.sprint = this.sprint;
    f.lookX = this.lookX;
    f.lookY = this.lookY;
    f.jump = this.take('jump');
    f.primary = this.take('primary');
    f.secondary = this.take('secondary');
    f.descend = this.take('descend');
    f.point = null;
    if (this.tap) {
      f.secondary = true;
      f.point = this.point;
    } else if (this.findDig()) {
      f.primary = true;
      f.point = this.point;
    }
    f.autoJump = this.active && !this.menuOnly;
    f.toggleFly = this.toggleFly;
    f.openInventory = this.pressed.openInventory;
    f.pause = this.pressed.pause;
    f.hotbarSelect = this.slot;
    this.clearPresses();
    return f;
  }

  /** Prst koji je dovoljno dugo mirovao počinje kopati; nišan ga zatim prati. */
  private findDig(): boolean {
    for (const f of this.fingers.values()) {
      if (f.role !== 'look') continue;
      if (f.touch === 'waiting' && performance.now() - f.since >= DIG_AFTER_MS) f.touch = 'dig';
      if (f.touch !== 'dig') continue;
      this.pointAt(f.x, f.y);
      return true;
    }
    return false;
  }

  private pointAt(x: number, y: number): void {
    this.point.x = (x / window.innerWidth) * 2 - 1;
    this.point.y = 1 - (y / window.innerHeight) * 2;
  }

  private take(key: HoldKey): boolean {
    if (this.tapped[key]) {
      this.tapped[key] = false;
      return true;
    }
    return this.fingers.size > 0 && this.has(key);
  }

  private clearPresses(): void {
    this.lookX = this.lookY = 0;
    this.tap = this.toggleFly = this.pressed.openInventory = this.pressed.pause = false;
    this.slot = null;
  }

  /** Otpušta sve prste; poziva se kad god se ne može pouzdano dočekati pointerup. */
  private reset(): void {
    for (const id of [...this.fingers.keys()]) this.release(id);
    this.tapped.jump = this.tapped.primary = this.tapped.secondary = this.tapped.descend = false;
    this.clearPresses();
  }

  private onDown(e: PointerEvent): void {
    if (!this.active || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    // Prvi prst na zaslonu znači da su svi prijašnji otišli, čak i ako njihov kraj nije javljen.
    if (e.isPrimary && this.fingers.size > 0) this.reset();
    const target = e.target instanceof Element ? e.target : null;
    const press = target?.closest<HTMLElement>('[data-press]')?.dataset.press as PressKey | undefined;
    if (press) {
      this.pressed[press] = true;
      return;
    }
    if (this.menuOnly) return;
    const hold = target?.closest<HTMLElement>('[data-hold]')?.dataset.hold as HoldKey | undefined;
    if (hold) {
      this.startHold(hold);
      this.track(e, hold, false);
      return;
    }
    const stick = this.inStickZone(e.clientX, e.clientY) && !this.has('stick');
    this.track(e, stick ? 'stick' : 'look', true);
    if (stick) this.placeStick(e.clientX, e.clientY);
  }

  private track(e: PointerEvent, role: Role, looking: boolean): void {
    this.fingers.set(e.pointerId, {
      role, looking, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, touch: 'waiting', since: performance.now(),
    });
  }

  private startHold(key: HoldKey): void {
    this.tapped[key] = true;
    this.buttons.get(key)!.classList.add('is-down');
    if (key !== 'jump' || !this.creative) return;
    const now = performance.now();
    if (now - this.lastJump < DOUBLE_TAP_MS) {
      this.toggleFly = true;
      this.lastJump = -Infinity;
    } else {
      this.lastJump = now;
    }
  }

  private onMove(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (f.role === 'stick') {
      this.moveStick(e.clientX, e.clientY);
      return;
    }
    if (f.touch === 'waiting' && Math.hypot(e.clientX - f.startX, e.clientY - f.startY) > TAP_SLOP) f.touch = 'look';
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    if (!f.looking) {
      if (Math.hypot(dx, dy) < BUTTON_SLOP) return;
      f.looking = true;
    } else {
      this.lookX += dx * this.lookGain;
      this.lookY -= dy * this.lookGain * this.lookSign;
    }
    f.x = e.clientX;
    f.y = e.clientY;
  }

  private onUp(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    if (f?.role === 'look' && f.touch === 'waiting') {
      this.pointAt(f.x, f.y);
      this.tap = true;
    }
    this.release(e.pointerId);
  }

  private release(id: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    this.fingers.delete(id);
    if (f.role === 'stick') {
      this.moveX = this.moveZ = 0;
      this.sprint = false;
      this.stick.classList.remove('is-active', 'is-sprint');
      this.stick.style.transform = '';
      this.knob.style.transform = '';
    } else if (f.role !== 'look' && !this.has(f.role)) {
      this.buttons.get(f.role)!.classList.remove('is-down');
    }
  }

  private has(role: Role): boolean {
    for (const f of this.fingers.values()) if (f.role === role) return true;
    return false;
  }

  private inStickZone(x: number, y: number): boolean {
    const side = this.leftHanded ? window.innerWidth - x : x;
    return side < window.innerWidth * STICK_ZONE.width && y > window.innerHeight * STICK_ZONE.top;
  }

  private placeStick(x: number, y: number): void {
    this.originX = x;
    this.originY = y;
    this.stick.classList.add('is-active');
    this.stick.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    this.knob.style.transform = '';
  }

  private moveStick(x: number, y: number): void {
    const radius = STICK_RADIUS * this.scale;
    let dx = x - this.originX;
    let dy = y - this.originY;
    let length = Math.hypot(dx, dy);
    if (length > radius * FOLLOW) {
      const pull = 1 - (radius * FOLLOW) / length;
      this.originX += dx * pull;
      this.originY += dy * pull;
      dx -= dx * pull;
      dy -= dy * pull;
      length = radius * FOLLOW;
      this.stick.style.transform = `translate(${this.originX}px, ${this.originY}px) translate(-50%, -50%)`;
    }
    const tilt = Math.min(1, length / radius);
    const strength = Math.min(1, Math.max(0, (tilt - DEAD_ZONE) / (FULL_WALK - DEAD_ZONE)));
    this.moveX = length > 0 ? (dx / length) * strength : 0;
    this.moveZ = length > 0 ? (-dy / length) * strength : 0;
    this.sprint = tilt >= (this.sprint ? SPRINT_OFF : SPRINT_ON) && this.moveZ > 0.5;
    this.stick.classList.toggle('is-sprint', this.sprint);
    const shown = length > radius ? radius / length : 1;
    this.knob.style.transform = `translate(${dx * shown}px, ${dy * shown}px)`;
  }

  dispose(): void {
    this.reset();
    this.cleanup.dispose();
    this.root.remove();
  }
}
