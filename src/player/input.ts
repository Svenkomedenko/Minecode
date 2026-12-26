import { HOTBAR_SIZE, type IInputSource, type InputFrame, type Settings } from '../shared';

const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  // Ctrl se izostavlja: Ctrl+W u pregledniku zatvara karticu.
  descend: ['KeyC'],
  primary: ['Mouse0'],
  secondary: ['Mouse2'],
} as const satisfies Record<string, readonly string[]>;

type Action = keyof typeof BINDINGS;

const HOLD_KEYS: ReadonlySet<string> = new Set(Object.values(BINDINGS).flat());
const LOOK_SPEED = 0.0022;
/** Povlačenje mišem bez zaključanog pokazivača ima kraći hod, pa treba veću osjetljivost. */
const DRAG_SPEED = 0.005;
/** Preglednici povremeno jave lažan skok pokazivača; veći pomaci u jednom događaju nisu ljudski. */
const MAX_MOVE = 300;
const DOUBLE_TAP_MS = 300;
const PAUSE_GAP_MS = 400;
const WHEEL_GAP_MS = 50;
const WHEEL_STEP = 40;
/** Nakon dodira preglednik šalje i zamjenske događaje miša, koje treba zanemariti. */
const TOUCH_GUARD_MS = 1000;
const DRAG_TOLERANCE = 6;
const DRAG_HOLD = 0.2;
const MAX_LOCK_FAILURES = 3;

const clampAxis = (v: number): number => Math.min(1, Math.max(-1, v));

function idleFrame(): InputFrame {
  return {
    moveX: 0, moveZ: 0, lookX: 0, lookY: 0, jump: false, sprint: false, descend: false, primary: false, secondary: false,
    autoJump: false, toggleFly: false, openInventory: false, pause: false, hotbarSelect: null, hotbarStep: 0,
  };
}

/** Spaja dva izvora (tipkovnica i dodir) u jedan okvir. */
export function mergeInput(a: InputFrame, b: InputFrame): InputFrame {
  return {
    moveX: clampAxis(a.moveX + b.moveX),
    moveZ: clampAxis(a.moveZ + b.moveZ),
    lookX: a.lookX + b.lookX,
    lookY: a.lookY + b.lookY,
    jump: a.jump || b.jump,
    sprint: a.sprint || b.sprint,
    descend: a.descend || b.descend,
    primary: a.primary || b.primary,
    secondary: a.secondary || b.secondary,
    point: a.point ?? b.point ?? null,
    autoJump: a.autoJump === true || b.autoJump === true,
    toggleFly: a.toggleFly || b.toggleFly,
    openInventory: a.openInventory || b.openInventory,
    pause: a.pause || b.pause,
    hotbarSelect: a.hotbarSelect ?? b.hotbarSelect,
    hotbarStep: a.hotbarStep + b.hotbarStep,
  };
}

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.matches('input, textarea, select'));

class DesktopInput implements IInputSource {
  private enabled = true;
  /** Držane tipke i gumbi; tapped čuva pritiske kraće od okvira. */
  private readonly down = new Set<string>();
  private readonly tapped = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private toggleFly = false;
  private openInventory = false;
  private pause = false;
  private hotbarSelect: number | null = null;
  private hotbarStep = 0;
  private sprintLatch = false;
  private lastForward = -Infinity;
  private lastPause = -Infinity;
  private lastWheel = -Infinity;
  private lastTouch = -Infinity;
  private wheel = 0;
  private wasLocked = false;
  /** Zaključavanje sami otpuštamo, pa njegov kraj nije zahtjev za pauzu. */
  private releasing = false;
  private skipMove = false;
  private lockFailures = 0;
  private lockPending = false;
  private dragLook = false;
  private drag: { x: number; y: number; moved: number; time: number; engaged: boolean; button: number } | null = null;
  private readonly abort = new AbortController();
  private readonly doc: Document;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly getSettings: () => Settings) {
    this.doc = canvas.ownerDocument;
    const o = { signal: this.abort.signal };
    window.addEventListener('keydown', this.onKeyDown, o);
    window.addEventListener('keyup', this.onKeyUp, o);
    window.addEventListener('blur', this.releaseAll, o);
    window.addEventListener('mouseup', this.onMouseUp, o);
    window.addEventListener('mousemove', this.onMouseMove, o);
    window.addEventListener('pointerdown', this.onPointer, { ...o, capture: true });
    window.addEventListener('pointerup', this.onPointer, { ...o, capture: true });
    canvas.addEventListener('mousedown', this.onMouseDown, o);
    canvas.addEventListener('contextmenu', this.onContextMenu, o);
    canvas.addEventListener('wheel', this.onWheel, { ...o, passive: false });
    this.doc.addEventListener('pointerlockchange', this.onLockChange, o);
    this.doc.addEventListener('pointerlockerror', this.onLockError, o);
  }

  get locked(): boolean {
    return this.doc.pointerLockElement === this.canvas;
  }

  lock(): void {
    if (!this.enabled || this.locked || this.lockPending) return;
    if (typeof this.canvas.requestPointerLock !== 'function') {
      this.dragLook = true;
      return;
    }
    if (this.lockFailures >= MAX_LOCK_FAILURES) return;
    this.lockPending = true;
    try {
      // Stariji preglednici ne vraćaju Promise, nego samo šalju pointerlockerror.
      const result = this.canvas.requestPointerLock() as Promise<void> | undefined;
      result?.catch(this.onLockError);
    } catch {
      this.onLockError();
    }
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    this.releaseAll();
    this.lookX = this.lookY = this.hotbarStep = this.wheel = 0;
    this.toggleFly = this.openInventory = this.pause = false;
    this.hotbarSelect = null;
    if (on) this.lockFailures = 0;
    else this.unlock();
  }

  sample(dt: number): InputFrame {
    const f = idleFrame();
    if (!this.enabled) return f;
    if (this.drag && !this.drag.engaged && this.drag.button === 0) {
      this.drag.time += dt;
      if (this.drag.moved < DRAG_TOLERANCE && this.drag.time >= DRAG_HOLD) {
        this.drag.engaged = true;
        this.down.add('Mouse0');
      }
    }
    f.moveX = Number(this.active('right')) - Number(this.active('left'));
    f.moveZ = Number(this.active('forward')) - Number(this.active('back'));
    if (f.moveZ <= 0) this.sprintLatch = false;
    f.jump = this.active('jump');
    f.sprint = this.sprintLatch || this.active('sprint');
    f.descend = this.active('descend');
    f.primary = this.active('primary');
    f.secondary = this.active('secondary');
    f.lookX = this.lookX;
    f.lookY = this.lookY;
    f.toggleFly = this.toggleFly;
    f.openInventory = this.openInventory;
    f.pause = this.pause;
    f.hotbarSelect = this.hotbarSelect;
    f.hotbarStep = this.hotbarStep;
    this.tapped.clear();
    this.lookX = this.lookY = this.hotbarStep = 0;
    this.toggleFly = this.openInventory = this.pause = false;
    this.hotbarSelect = null;
    return f;
  }

  dispose(): void {
    this.enabled = false;
    this.releaseAll();
    this.unlock();
    this.abort.abort();
  }

  private active(action: Action): boolean {
    return BINDINGS[action].some((code) => this.down.has(code) || this.tapped.has(code));
  }

  private press(code: string): void {
    this.down.add(code);
    this.tapped.add(code);
  }

  private unlock(): void {
    if (!this.locked) return;
    this.releasing = true;
    this.doc.exitPointerLock();
  }

  private look(dx: number, dy: number, speed: number): void {
    const s = this.getSettings();
    const k = speed * s.mouseSensitivity;
    this.lookX += dx * k;
    this.lookY += (s.invertY ? dy : -dy) * k;
  }

  private requestPause(): void {
    // Esc u nekim preglednicima stiže i kao tipka i kao kraj zaključavanja, u različitim okvirima.
    const now = performance.now();
    if (now - this.lastPause < PAUSE_GAP_MS) return;
    this.lastPause = now;
    this.pause = true;
  }

  private readonly releaseAll = (): void => {
    this.down.clear();
    this.tapped.clear();
    this.sprintLatch = false;
    this.drag = null;
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || isTyping(e.target) || e.metaKey || e.altKey) return;
    const { code } = e;
    if (HOLD_KEYS.has(code)) {
      e.preventDefault();
      if (e.repeat) {
        // Ponavljanje vraća držanu tipku nakon izlaska iz izbornika.
        this.down.add(code);
        return;
      }
      if ((BINDINGS.forward as readonly string[]).includes(code)) {
        const now = performance.now();
        if (now - this.lastForward < DOUBLE_TAP_MS) this.sprintLatch = true;
        this.lastForward = now;
      }
      this.press(code);
      return;
    }
    // Kratice preglednika (npr. Ctrl+P) ostaju pregledniku.
    if (e.ctrlKey && code !== 'KeyE' && code !== 'KeyF' && !code.startsWith('Digit')) return;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit && Number(digit[1]) <= HOTBAR_SIZE) this.hotbarSelect = Number(digit[1]) - 1;
    else if (code === 'KeyE') this.openInventory ||= !e.repeat;
    else if (code === 'KeyF') this.toggleFly ||= !e.repeat;
    else if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) this.requestPause();
    } else return;
    e.preventDefault();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  private readonly onPointer = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') this.lastTouch = performance.now();
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (!this.enabled || performance.now() - this.lastTouch < TOUCH_GUARD_MS) return;
    if (this.locked) {
      this.press(`Mouse${e.button}`);
      return;
    }
    if (this.dragLook) {
      this.drag = { x: e.clientX, y: e.clientY, moved: 0, time: 0, engaged: false, button: e.button };
      if (e.button === 2) this.press('Mouse2');
    }
    this.lock();
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    this.down.delete(`Mouse${e.button}`);
    const d = this.drag;
    if (!d || d.button !== e.button) return;
    // Kratak klik bez povlačenja je jedan zamah.
    if (e.button === 0 && !d.engaged && d.moved < DRAG_TOLERANCE) this.tapped.add('Mouse0');
    this.drag = null;
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.enabled) return;
    if (this.locked) {
      if (this.skipMove) this.skipMove = false;
      else if (Math.abs(e.movementX) <= MAX_MOVE && Math.abs(e.movementY) <= MAX_MOVE) this.look(e.movementX, e.movementY, LOOK_SPEED);
    } else if (this.drag) {
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      this.look(dx, dy, DRAG_SPEED);
    }
  };

  private readonly onContextMenu = (e: Event): void => e.preventDefault();

  private readonly onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    // Dodirna ploha šalje mnogo sitnih pomaka, a kotačić jedan velik; oboje daje najviše jedan korak.
    this.wheel += e.deltaMode === 0 ? e.deltaY : Math.sign(e.deltaY) * WHEEL_STEP;
    const now = performance.now();
    if (Math.abs(this.wheel) < WHEEL_STEP || now - this.lastWheel < WHEEL_GAP_MS) return;
    this.hotbarStep += Math.sign(this.wheel);
    this.wheel = 0;
    this.lastWheel = now;
  };

  private readonly onLockChange = (): void => {
    this.lockPending = false;
    const { locked } = this;
    if (locked === this.wasLocked) return;
    this.wasLocked = locked;
    if (locked) {
      this.lockFailures = 0;
      this.dragLook = false;
      this.skipMove = true;
      this.drag = null;
      this.down.delete('Mouse0');
      this.down.delete('Mouse2');
      if (!this.enabled) this.unlock();
      return;
    }
    if (this.enabled && !this.releasing) {
      this.releaseAll();
      this.requestPause();
    }
    this.releasing = false;
  };

  private readonly onLockError = (): void => {
    // Odbijanje može stići i kao Promise i kao događaj; broji se jednom.
    if (!this.lockPending) return;
    this.lockPending = false;
    this.lockFailures++;
    this.dragLook = true;
  };
}

export function createDesktopInput(
  canvas: HTMLCanvasElement, getSettings: () => Settings,
): IInputSource & { readonly locked: boolean; lock(): void } {
  return new DesktopInput(canvas, getSettings);
}
