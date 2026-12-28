import type { ActionName, IInput, Settings, SkiInput } from '../shared/contracts';
import { device, setDevice } from './device';
import { applyForward, approach, KEY_ACTIONS, KEY_INTENTS, PAD, PAD_ACTIONS, stickCurve, tiltToSteer, type Intent } from './input-map';
import { TouchLayer } from './touch';
import './style.css';

const LOOK_RETURN_DELAY = 1.2;
const MAX_YAW = 2.8;
const MAX_PITCH = 0.9;

type TiltPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** iOS dopušta senzor nagiba samo iz korisničke geste; drugdje odobrenje nije potrebno. */
export async function requestTilt(): Promise<boolean> {
  if (typeof DeviceOrientationEvent === 'undefined') return false;
  const api = DeviceOrientationEvent as unknown as TiltPermission;
  if (!api.requestPermission) return true;
  try { return (await api.requestPermission()) === 'granted'; } catch { return false; }
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

class Input implements IInput {
  readonly look = { yaw: 0, pitch: 0 };
  private enabled = false;
  private readonly held = new Set<string>();
  private readonly pending = new Set<ActionName>();
  private readonly touch: TouchLayer;
  private readonly abort = new AbortController();
  /** Zaglađeno stanje tipki po namjeri. */
  private steer = 0; private wedge = 0; private edge = 0; private brake = 0; private forward = 0;
  private pads = 0;
  /** Gumbi pritisnuti prije uključenja ulaza (npr. odabir u izborniku) čekaju otpuštanje. */
  private readonly padDown: boolean[] = new Array<boolean>(17).fill(true);
  private lookIdle = 0;
  private dragId = -1; private dragX = 0; private dragY = 0;
  private tilt = 0; private tiltSeen = false; private tiltAsked = false;

  constructor(private readonly canvas: HTMLCanvasElement, root: HTMLElement, private readonly getSettings: () => Settings) {
    this.touch = new TouchLayer(root, {
      look: (dx, dy) => this.addLook(dx, dy, 0.0055),
      lang: () => this.getSettings().lang,
      tilt: () => this.getSettings().touchSteer === 'tilt' && this.tiltSeen,
    });
    const on = { signal: this.abort.signal };
    addEventListener('keydown', this.onKeyDown, on);
    addEventListener('keyup', (e) => { this.held.delete(e.code); }, on);
    addEventListener('blur', () => this.release(), on);
    addEventListener('gamepadconnected', () => { this.pads += 1; }, on);
    addEventListener('gamepaddisconnected', () => { this.pads = Math.max(0, this.pads - 1); }, on);
    addEventListener('deviceorientation', this.onTilt, on);
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setDevice('touch'); }, { ...on, capture: true });
    // Dopuštenje za nagib vrijedi samo do zatvaranja stranice, pa se nakon ponovnog otvaranja traži iz prvog dodira.
    addEventListener('click', () => {
      if (this.tiltAsked || this.getSettings().touchSteer !== 'tilt') return;
      this.tiltAsked = true;
      void requestTilt();
    }, on);
    canvas.addEventListener('pointerdown', this.onDragStart, on);
    addEventListener('pointermove', this.onDrag, on);
    addEventListener('pointerup', this.onDragEnd, on);
    addEventListener('pointercancel', this.onDragEnd, on);
    if (typeof navigator.getGamepads === 'function') this.pads = navigator.getGamepads().filter(Boolean).length;
  }

  get lastDevice(): IInput['lastDevice'] { return device.last; }

  sample(dt: number, out: SkiInput): SkiInput {
    out.steer = 0; out.edge = 0; out.wedge = 0; out.brake = 0; out.tuck = 0; out.pole = 0; out.jump = false; out.foreAft = 0;
    if (!this.enabled) return out;

    this.steer = approach(this.steer, (this.isHeld('right') ? 1 : 0) - (this.isHeld('left') ? 1 : 0), dt);
    this.wedge = approach(this.wedge, this.isHeld('wedge') ? 1 : 0, dt);
    this.edge = approach(this.edge, this.isHeld('edge') ? 1 : 0, dt);
    this.brake = approach(this.brake, this.isHeld('hockey') ? 1 : 0, dt);
    this.forward = approach(this.forward, this.isHeld('forward') ? 1 : 0, dt);
    out.steer = this.steer; out.wedge = this.wedge; out.edge = this.edge; out.brake = this.brake;
    out.jump = this.isHeld('jump');
    if (this.isHeld('pole')) out.pole = 1;
    applyForward(out, this.forward, device.speed);

    this.samplePad(out);
    this.sampleTouch(dt, out);
    // Kočenje i jaje isključuju se; kočenje ima prednost jer ga igrač traži kad mu je prebrzo.
    out.tuck *= 1 - Math.max(out.wedge, out.brake);
    this.returnLook(dt);
    return out;
  }

  consume(action: ActionName): boolean { return this.pending.delete(action); }

  vibrate(strength: number, ms: number): void {
    if (device.last === 'touch') {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(Math.min(ms, 60 + strength * 60));
      return;
    }
    const pad = device.last === 'gamepad' ? this.pad() : null;
    pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(strength, 0, 1), weakMagnitude: clamp(strength * 0.7, 0, 1) })
      .catch(() => { /* Neki kontroleri prijave motor, a odbiju učinak. */ });
  }

  setEnabled(on: boolean): void {
    if (this.enabled === on) return;
    this.enabled = on;
    this.release();
    this.pending.clear();
    this.padDown.fill(true);
    this.touch.setVisible(on);
  }

  dispose(): void {
    this.abort.abort();
    this.touch.dispose();
  }

  private release(): void {
    this.held.clear();
    this.steer = this.wedge = this.edge = this.brake = this.forward = 0;
    this.touch.release();
    this.look.yaw = this.look.pitch = 0;
    this.dragId = -1;
  }

  private press(a: ActionName): void { if (this.enabled) this.pending.add(a); }

  private isHeld(intent: Intent): boolean {
    for (const code of this.held) if (KEY_INTENTS[code] === intent) return true;
    return false;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
    const intent = KEY_INTENTS[e.code];
    const actions = KEY_ACTIONS[e.code];
    if (!intent && !actions) return;
    // Razmak i Enter na gumbu HUD-a aktiviraju taj gumb, a strelice inače pomiču stranicu.
    if (e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return;
    e.preventDefault();
    if (e.repeat) return;
    setDevice('keyboard');
    if (intent) this.held.add(e.code);
    if (actions) for (const a of actions) this.press(a);
  };

  private pad(): Gamepad | null {
    if (this.pads === 0) return null;
    for (const p of navigator.getGamepads()) if (p?.connected) return p;
    return null;
  }

  private samplePad(out: SkiInput): void {
    const p = this.pad();
    if (!p) return;
    const value = (i: number): number => {
      const v = p.buttons[i]?.value ?? 0;
      if (this.padDown[i]) { if (v < 0.1) this.padDown[i] = false; return 0; }
      return v;
    };
    const steer = stickCurve(p.axes[0] ?? 0);
    const rt = value(PAD.rt); const lt = value(PAD.lt);
    if (steer !== 0 || rt > 0.1 || lt > 0.1 || p.buttons.some((b) => b.pressed)) setDevice('gamepad');
    if (Math.abs(steer) > Math.abs(out.steer)) out.steer = steer;
    out.wedge = Math.max(out.wedge, lt);
    out.edge = Math.max(out.edge, value(PAD.rb));
    out.brake = Math.max(out.brake, value(PAD.b));
    applyForward(out, rt, device.speed);
    if (value(PAD.x) > 0.5) out.pole = 1;
    if (value(PAD.a) > 0.5) out.jump = true;
    this.padEdges(p);

    const lx = stickCurve(p.axes[2] ?? 0, 0.16, 1.4); const ly = stickCurve(p.axes[3] ?? 0, 0.16, 1.4);
    if (lx !== 0 || ly !== 0) {
      this.look.yaw = -lx * MAX_YAW;
      this.look.pitch = -ly * MAX_PITCH * this.ySign();
      this.lookIdle = LOOK_RETURN_DELAY;
    }
  }

  private readonly padWas: boolean[] = new Array<boolean>(17).fill(false);

  private padEdges(p: Gamepad): void {
    for (const [button, actions] of PAD_ACTIONS) {
      const now = p.buttons[button]?.pressed ?? false;
      if (now && !this.padWas[button] && !this.padDown[button]) for (const a of actions) this.press(a);
      this.padWas[button] = now;
    }
  }

  private sampleTouch(dt: number, out: SkiInput): void {
    const t = this.touch;
    t.update(dt);
    const tilt = this.getSettings().touchSteer === 'tilt' && this.tiltSeen && device.last === 'touch' ? this.tilt : 0;
    const steer = tilt !== 0 ? tilt : t.steer;
    if (Math.abs(steer) > Math.abs(out.steer)) out.steer = steer;
    out.edge = Math.max(out.edge, clamp((Math.abs(steer) - 0.78) / 0.22, 0, 1));
    out.wedge = Math.max(out.wedge, t.wedge);
    out.brake = Math.max(out.brake, t.brake);
    applyForward(out, t.tuck, device.speed);
    if (t.jump) out.jump = true;
  }

  private readonly onTilt = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    this.tiltSeen = true;
    const angle = typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
    // Senzor podrhtava; blagi niskopropusni filtar ga smiruje bez osjetnog kašnjenja.
    this.tilt += (tiltToSteer(e.beta, e.gamma, angle) - this.tilt) * 0.35;
  };

  private ySign(): number { return this.getSettings().invertY ? -1 : 1; }

  private addLook(dx: number, dy: number, k: number): void {
    this.look.yaw = clamp(this.look.yaw - dx * k, -MAX_YAW, MAX_YAW);
    this.look.pitch = clamp(this.look.pitch - dy * k * this.ySign(), -MAX_PITCH, MAX_PITCH);
    this.lookIdle = LOOK_RETURN_DELAY;
  }

  private returnLook(dt: number): void {
    if (this.dragId >= 0 || this.touch.looking) return;
    this.lookIdle -= dt;
    // Palica se vraća čim je igrač pusti, a miš i prst nakon kratke stanke.
    const wait = device.last === 'gamepad' ? LOOK_RETURN_DELAY - 0.02 : 0;
    if (this.lookIdle > wait) return;
    const k = Math.exp(-dt * 4);
    this.look.yaw *= k;
    this.look.pitch *= k;
  }

  private readonly onDragStart = (e: PointerEvent): void => {
    if (!this.enabled || e.pointerType === 'touch') return;
    this.dragId = e.pointerId; this.dragX = e.clientX; this.dragY = e.clientY;
  };

  private readonly onDrag = (e: PointerEvent): void => {
    if (e.pointerId !== this.dragId) return;
    this.addLook(e.clientX - this.dragX, e.clientY - this.dragY, 0.0045);
    this.dragX = e.clientX; this.dragY = e.clientY;
  };

  private readonly onDragEnd = (e: PointerEvent): void => { if (e.pointerId === this.dragId) this.dragId = -1; };
}

export function createInput(canvas: HTMLCanvasElement, root: HTMLElement, getSettings: () => Settings): IInput {
  return new Input(canvas, root, getSettings);
}
