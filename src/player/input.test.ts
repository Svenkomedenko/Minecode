// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, type Settings } from '../shared';
import { createDesktopInput, mergeInput } from './index';
import { input } from './testWorld';

let canvas: HTMLCanvasElement;
let settings: Settings;
let source: ReturnType<typeof createDesktopInput>;
let lockElement: Element | null = null;

const key = (type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}, target: EventTarget = window): KeyboardEvent => {
  const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};
const mouse = (type: string, init: MouseEventInit = {}, target: EventTarget = canvas): void => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  // jsdom ne prenosi movementX/Y iz konstruktora.
  Object.defineProperties(e, { movementX: { value: init.movementX ?? 0 }, movementY: { value: init.movementY ?? 0 } });
  target.dispatchEvent(e);
};
const setLock = (el: Element | null): void => {
  lockElement = el;
  document.dispatchEvent(new Event('pointerlockchange'));
};
const sample = () => source.sample(1 / 60);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
  vi.advanceTimersByTime(10_000);
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => lockElement });
  document.exitPointerLock = () => setLock(null);
  canvas = document.createElement('canvas');
  document.body.append(canvas);
  settings = defaultSettings(false);
  source = createDesktopInput(canvas, () => settings);
});
afterEach(() => {
  source.dispose();
  lockElement = null;
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** Zaključavanje koje uspijeva odmah. */
function grantLock(): void {
  canvas.requestPointerLock = () => {
    setLock(canvas);
    return Promise.resolve();
  };
  source.lock();
}

describe('tipkovnica', () => {
  it('WASD i strelice daju osi, a suprotne se tipke poništavaju', () => {
    key('keydown', 'KeyW');
    key('keydown', 'ArrowRight');
    expect(sample()).toMatchObject({ moveX: 1, moveZ: 1 });
    key('keydown', 'KeyS');
    expect(sample()).toMatchObject({ moveX: 1, moveZ: 0 });
    for (const c of ['KeyW', 'KeyS', 'ArrowRight']) key('keyup', c);
    expect(sample()).toMatchObject({ moveX: 0, moveZ: 0 });
  });

  it('kratak pritisak između okvira nije izgubljen', () => {
    key('keydown', 'Space');
    key('keyup', 'Space');
    expect(sample().jump).toBe(true);
    expect(sample().jump).toBe(false);
  });

  it('jednokratne tipke vrijede jedan okvir i ne ponavljaju se', () => {
    for (const c of ['KeyE', 'KeyF', 'Digit3']) key('keydown', c);
    expect(sample()).toMatchObject({ openInventory: true, toggleFly: true, hotbarSelect: 2 });
    key('keydown', 'KeyE', { repeat: true });
    key('keydown', 'Digit9');
    expect(sample()).toMatchObject({ openInventory: false, toggleFly: false, hotbarSelect: null });
  });

  it('trči uz Shift i dvostruki pritisak W', () => {
    key('keydown', 'ShiftLeft');
    expect(sample().sprint).toBe(true);
    key('keyup', 'ShiftLeft');
    key('keydown', 'KeyW');
    sample();
    key('keyup', 'KeyW');
    vi.advanceTimersByTime(150);
    key('keydown', 'KeyW');
    expect(sample().sprint).toBe(true);
    expect(sample().sprint).toBe(true);
    key('keyup', 'KeyW');
    expect(sample().sprint).toBe(false);
    vi.advanceTimersByTime(1000);
    key('keydown', 'KeyW');
    expect(sample().sprint).toBe(false);
  });

  it('gubitak fokusa otpušta tipke', () => {
    key('keydown', 'KeyW');
    window.dispatchEvent(new Event('blur'));
    expect(sample().moveZ).toBe(0);
  });

  it('ne presreće tipke u polju za unos', () => {
    const field = document.createElement('input');
    document.body.append(field);
    const e = key('keydown', 'KeyE', {}, field);
    expect(e.defaultPrevented).toBe(false);
    expect(sample().openInventory).toBe(false);
    expect(key('keydown', 'Space').defaultPrevented).toBe(true);
    expect(key('keydown', 'KeyR', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('isključen vraća mirno stanje i ne pamti pritiske', () => {
    key('keydown', 'KeyW');
    source.setEnabled(false);
    key('keydown', 'Escape');
    key('keydown', 'Space');
    expect(sample()).toMatchObject({ moveZ: 0, jump: false, pause: false });
    source.setEnabled(true);
    expect(sample()).toMatchObject({ moveZ: 0, jump: false, pause: false });
    key('keydown', 'KeyW', { repeat: true });
    expect(sample().moveZ).toBe(1);
  });

  it('dispose uklanja slušatelje', () => {
    source.dispose();
    expect(key('keydown', 'KeyW').defaultPrevented).toBe(false);
    expect(sample().moveZ).toBe(0);
  });
});

describe('miš', () => {
  it('zaključan: pogled, kopanje i postavljanje', () => {
    grantLock();
    expect(source.locked).toBe(true);
    mouse('mousemove', { movementX: 50 });
    expect(sample().lookX).toBe(0);
    mouse('mousemove', { movementX: 100, movementY: 40 });
    const f = sample();
    expect(f.lookX).toBeCloseTo(0.22, 5);
    expect(f.lookY).toBeCloseTo(-0.088, 5);
    settings = { ...settings, invertY: true, mouseSensitivity: 2 };
    mouse('mousemove', { movementY: 40 });
    expect(sample().lookY).toBeCloseTo(0.176, 5);
    mouse('mousemove', { movementX: 4000 });
    expect(sample().lookX).toBe(0);
    mouse('mousedown', { button: 0 });
    mouse('mousedown', { button: 2 });
    expect(sample()).toMatchObject({ primary: true, secondary: true });
    mouse('mouseup', { button: 0 }, window);
    sample();
    expect(sample()).toMatchObject({ primary: false, secondary: true });
  });

  it('klik koji zaključava ne kopa', () => {
    canvas.requestPointerLock = () => {
      setLock(canvas);
      return Promise.resolve();
    };
    mouse('mousedown', { button: 0 });
    expect(source.locked).toBe(true);
    expect(sample().primary).toBe(false);
  });

  it('Esc iz zaključanog stanja daje točno jednu pauzu', () => {
    grantLock();
    key('keydown', 'Escape');
    let pauses = Number(sample().pause);
    vi.advanceTimersByTime(30);
    setLock(null);
    pauses += Number(sample().pause);
    expect(pauses).toBe(1);

    vi.advanceTimersByTime(1000);
    grantLock();
    setLock(null);
    pauses = Number(sample().pause);
    vi.advanceTimersByTime(30);
    key('keydown', 'Escape');
    pauses += Number(sample().pause);
    expect(pauses).toBe(1);
  });

  it('otpuštanje zbog izbornika nije pauza', () => {
    grantLock();
    source.setEnabled(false);
    expect(source.locked).toBe(false);
    source.setEnabled(true);
    expect(sample().pause).toBe(false);
  });

  it.each(['bez podrške', 'odbijen Promise', 'pointerlockerror'])('povlačenje kad zaključavanje nije moguće: %s', async (kind) => {
    if (kind === 'odbijen Promise') canvas.requestPointerLock = () => Promise.reject(new Error('odbijeno'));
    if (kind === 'pointerlockerror')
      canvas.requestPointerLock = (() => {
        document.dispatchEvent(new Event('pointerlockerror'));
      }) as unknown as HTMLCanvasElement['requestPointerLock'];
    source.lock();
    await Promise.resolve();
    await Promise.resolve();
    mouse('mousedown', { button: 0, clientX: 100, clientY: 100 });
    mouse('mousemove', { clientX: 140, clientY: 100 }, window);
    expect(sample()).toMatchObject({ primary: false, lookX: 0.2 });
    mouse('mouseup', { button: 0 }, window);
    expect(sample().primary).toBe(false);
    // Kratak klik je jedan zamah, a mirno držanje kopa.
    mouse('mousedown', { button: 0 });
    mouse('mouseup', { button: 0 }, window);
    expect(sample().primary).toBe(true);
    expect(sample().primary).toBe(false);
    mouse('mousedown', { button: 0 });
    source.sample(0.15);
    expect(source.sample(0.15).primary).toBe(true);
    expect(sample().primary).toBe(true);
    mouse('mouseup', { button: 0 }, window);
    expect(sample().primary).toBe(false);
  });

  it('kotačić pomiče traku, a kontekstni izbornik je spriječen', () => {
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true }));
    expect(sample().hotbarStep).toBe(1);
    vi.advanceTimersByTime(100);
    for (let i = 0; i < 5; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -10, cancelable: true }));
    expect(sample().hotbarStep).toBe(-1);
    const e = new MouseEvent('contextmenu', { cancelable: true });
    canvas.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('zanemaruje zamjenske događaje miša nakon dodira', () => {
    grantLock();
    const e = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(e, 'pointerType', { value: 'touch' });
    canvas.dispatchEvent(e);
    mouse('mousedown', { button: 0 });
    expect(sample().primary).toBe(false);
  });
});

describe('mergeInput', () => {
  it('zbraja osi uz ograničenje i spaja gumbe', () => {
    const m = mergeInput(
      input({ moveX: 0.8, moveZ: -1, lookX: 0.1, jump: true, hotbarStep: 1 }),
      input({ moveX: 0.8, moveZ: 0.5, lookX: 0.2, primary: true, autoJump: true, hotbarSelect: 0 }),
    );
    expect(m).toMatchObject({
      moveX: 1, moveZ: -0.5, jump: true, primary: true, secondary: false, autoJump: true, hotbarStep: 1, hotbarSelect: 0,
    });
    expect(m.lookX).toBeCloseTo(0.3, 6);
  });
});
