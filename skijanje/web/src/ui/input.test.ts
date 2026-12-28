// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IInput, Settings, SkiInput } from '../shared/contracts';
import { device, setDevice } from './device';
import { createInput } from './input';
import { approach, stickCurve, tiltToSteer } from './input-map';

const settings: Settings = {
  lang: 'hr', quality: 'auto', camera: 'third', fov: 72, master: 1, music: 1, effects: 1, musicOn: true,
  conditions: 'day', assist: true, invertY: false, touchSteer: 'buttons', reducedMotion: false, units: 'kmh',
};
const out: SkiInput = { steer: 0, edge: 0, wedge: 0, brake: 0, tuck: 0, pole: 0, jump: false, foreAft: 0 };
let input: IInput;
let root: HTMLElement;
let canvas: HTMLCanvasElement;

const key = (type: 'keydown' | 'keyup', code: string): void => { dispatchEvent(new KeyboardEvent(type, { code })); };
const run = (seconds: number): SkiInput => { for (let t = 0; t < seconds - 1e-9; t += 0.02) input.sample(0.02, out); return out; };
const point = (target: Element, type: string, id: number, x: number, y: number): void => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperties(e, { pointerId: { value: id }, pointerType: { value: 'touch' } });
  target.dispatchEvent(e);
};
const setPad = (p: Partial<Gamepad> | null): void => {
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [p] });
};
const pad = (axes: number[], pressed: Record<number, number>): Partial<Gamepad> => ({
  connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (pressed[i] ?? 0) > 0.5, touched: false, value: pressed[i] ?? 0 })),
});

beforeEach(() => {
  setPad(null);
  settings.touchSteer = 'buttons';
  canvas = document.createElement('canvas');
  root = document.createElement('div');
  document.body.append(canvas, root);
  setDevice('keyboard');
  device.speed = 12;
  input = createInput(canvas, root, () => settings);
  input.setEnabled(true);
});
afterEach(() => { input.dispose(); document.body.replaceChildren(); });

describe('tipkovnica', () => {
  it('skretanje raste oko 0,18 s i otpušta se oko 0,12 s', () => {
    key('keydown', 'KeyD');
    expect(run(0.08).steer).toBeCloseTo(0.44, 1);
    expect(run(0.12).steer).toBe(1);
    key('keyup', 'KeyD');
    expect(run(0.06).steer).toBeCloseTo(0.5, 1);
    expect(run(0.08).steer).toBe(0);
  });

  it('naprijed je pri maloj brzini zamah, a pri velikoj jaje', () => {
    key('keydown', 'KeyW');
    device.speed = 0;
    expect(run(0.3)).toMatchObject({ pole: 1, tuck: 0 });
    device.speed = 12;
    expect(run(0.02)).toMatchObject({ pole: 0, tuck: 1 });
  });

  it('kočenje gasi jaje', () => {
    key('keydown', 'KeyW'); key('keydown', 'KeyS');
    expect(run(0.3)).toMatchObject({ wedge: 1, tuck: 0 });
  });

  it('radnja se troši jednom, a ponavljanje tipke se zanemaruje', () => {
    key('keydown', 'Escape');
    dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', repeat: true }));
    expect(input.consume('pause')).toBe(true);
    expect(input.consume('pause')).toBe(false);
  });

  it('isključen ulaz i gubitak fokusa otpuštaju tipke', () => {
    key('keydown', 'KeyA');
    run(0.3);
    dispatchEvent(new Event('blur'));
    expect(run(0.02).steer).toBe(0);
    input.setEnabled(false);
    key('keydown', 'KeyA'); key('keydown', 'KeyC');
    expect(run(0.1).steer).toBe(0);
    expect(input.consume('camera')).toBe(false);
  });
});

describe('kontroler', () => {
  it('preslikava palice i okidače', () => {
    setPad(pad([0, 0, 0, 0], {}));
    dispatchEvent(new Event('gamepadconnected'));
    run(0.02);
    setPad(pad([1, 0, 0, 0], { 5: 1, 6: 0.5, 0: 1 }));
    expect(run(0.02)).toMatchObject({ steer: 1, edge: 1, wedge: 0.5, jump: true });
    expect(input.lastDevice).toBe('gamepad');
  });

  it('gumb držan iz izbornika ne djeluje dok se ne otpusti', () => {
    dispatchEvent(new Event('gamepadconnected'));
    setPad(pad([0, 0, 0, 0], { 0: 1 }));
    input.setEnabled(false); input.setEnabled(true);
    expect(run(0.04).jump).toBe(false);
    setPad(pad([0, 0, 0, 0], {})); run(0.02);
    setPad(pad([0, 0, 0, 0], { 0: 1 }));
    expect(run(0.02).jump).toBe(true);
  });
});

describe('dodir', () => {
  it('podloga skreće, a plug povučen dolje postaje bočno zaustavljanje', () => {
    setDevice('touch');
    const layer = root.querySelector<HTMLElement>('.touch');
    const brake = root.querySelector('[data-btn="brake"]');
    if (!layer || !brake) throw new Error('Nema sloja za dodir.');
    expect(layer.hidden).toBe(false);
    layer.setPointerCapture = () => { /* Umjetni pokazivač u jsdomu nije aktivan. */ };
    Object.defineProperties(layer, { clientWidth: { value: 800 }, clientHeight: { value: 360 } });
    point(layer, 'pointerdown', 1, 150, 250);
    point(layer, 'pointermove', 1, 260, 250);
    point(brake, 'pointerdown', 2, 700, 300);
    expect(run(0.2)).toMatchObject({ steer: 1, wedge: 1, brake: 0 });
    point(layer, 'pointermove', 2, 700, 340);
    expect(run(0.3)).toMatchObject({ wedge: 0, brake: 1 });
    point(layer, 'pointerup', 1, 260, 250); point(layer, 'pointerup', 2, 700, 340);
    expect(run(0.3)).toMatchObject({ steer: 0, brake: 0 });
  });
});

describe('krivulje', () => {
  it('mrtva zona, puni otklon i prolaz kroz nulu', () => {
    expect(stickCurve(0.1)).toBe(0);
    expect(stickCurve(-1)).toBe(-1);
    expect(approach(0.05, -1, 0.02)).toBe(0);
    expect(tiltToSteer(1, 0, 90)).toBe(0);
    expect(tiltToSteer(30, 0, 90)).toBe(1);
    expect(tiltToSteer(30, 0, 270)).toBe(-1);
  });
});
