// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, type Settings } from '../../shared';
import { Cleanup } from '../dom';
import { TouchInput } from './touchInput';

let touch: TouchInput;
const settings = (patch: Partial<Settings> = {}): Settings => ({ ...defaultSettings(true), ...patch });
const q = (id: string): HTMLElement => touch.root.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;

function fire(type: string, id: number, x: number, y: number, target: EventTarget = window, isPrimary = false): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, isPrimary }));
}
const down = (id: number, x: number, y: number, target: EventTarget = touch.root, primary = false): void => fire('pointerdown', id, x, y, target, primary);
const move = (id: number, x: number, y: number): void => fire('pointermove', id, x, y);
const up = (id: number): void => fire('pointerup', id, 0, 0);

beforeEach(() => {
  touch = new TouchInput(new Cleanup());
  document.body.append(touch.root);
  touch.applySettings(settings());
  touch.setVisible(true);
});
afterEach(() => touch.dispose());

describe('dodirni unos', () => {
  it('istodobno prati palicu, pogled i gumb', () => {
    down(1, 200, 600);
    move(1, 200, 540);
    down(2, 800, 300);
    move(2, 850, 280);
    down(3, 950, 600, q('touch-dig'));
    const f = touch.sample();
    expect(f.moveZ).toBeCloseTo(1);
    expect(f.moveX).toBeCloseTo(0);
    expect(f.sprint).toBe(true);
    expect(f.lookX).toBeGreaterThan(0.2);
    expect(f.lookY).toBeGreaterThan(0.05);
    expect(f.primary).toBe(true);
    expect(f.autoJump).toBe(true);
    up(3);
    const g = touch.sample();
    expect([g.primary, g.lookX, g.moveZ]).toEqual([false, 0, 1]);
  });

  it('ima mrtvu zonu, analogni hod i duljinu vektora do 1', () => {
    down(1, 200, 600);
    move(1, 205, 600);
    expect(touch.sample().moveX).toBe(0);
    move(1, 225, 600);
    const half = touch.sample();
    expect(half.moveX).toBeGreaterThan(0.2);
    expect(half.moveX).toBeLessThan(0.9);
    move(1, 500, 300);
    const f = touch.sample();
    expect(Math.hypot(f.moveX, f.moveZ)).toBeLessThanOrEqual(1.0001);
  });

  it('držanjem gumba i povlačenjem istog prsta okreće pogled nakon praga', () => {
    const b = q('touch-build');
    down(1, 900, 600, b);
    move(1, 903, 600);
    expect(touch.sample().lookX).toBe(0);
    move(1, 890, 600);
    move(1, 850, 600);
    const f = touch.sample();
    expect(f.secondary).toBe(true);
    expect(f.lookX).toBeLessThan(-0.15);
  });

  it('dodir kraći od okvira vidi se točno jednom', () => {
    down(1, 950, 600, q('touch-jump'));
    up(1);
    expect(touch.sample().jump).toBe(true);
    expect(touch.sample().jump).toBe(false);
    down(1, 0, 0, q('touch-inventory'));
    expect(touch.sample().openInventory).toBe(true);
    expect(touch.sample().openInventory).toBe(false);
  });

  it('dvostruki skok uključuje let samo u kreativnom', () => {
    const twice = (): boolean => {
      for (const id of [1, 2]) {
        down(id, 950, 600, q('touch-jump'));
        up(id);
      }
      return touch.sample().toggleFly;
    };
    expect(twice()).toBe(false);
    touch.setCreative(true);
    expect(twice()).toBe(true);
    expect(touch.sample().toggleFly).toBe(false);
  });

  const still = (): void => {
    const f = touch.sample();
    expect([f.moveX, f.moveZ, f.lookX, f.primary, f.sprint, f.hotbarSelect]).toEqual([0, 0, 0, false, false, null]);
  };
  const hold = (): void => {
    down(1, 200, 600);
    move(1, 200, 540);
    down(2, 950, 600, q('touch-dig'));
    touch.selectSlot(3);
  };

  it.each<[string, () => void]>([
    ['pointercancel', () => { fire('pointercancel', 1, 0, 0); fire('pointercancel', 2, 0, 0); touch.sample(); }],
    ['gubitak fokusa', () => window.dispatchEvent(new Event('blur'))],
    ['promjena orijentacije', () => window.dispatchEvent(new Event('orientationchange'))],
    ['skrivanje kartice', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['setEnabled(false)', () => touch.setEnabled(false)],
    ['skrivanje sloja', () => touch.setVisible(false)],
  ])('%s ne ostavlja zaglavljen unos', (_name, interrupt) => {
    hold();
    interrupt();
    still();
    expect(touch.root.querySelector('.is-down, .is-active')).toBeNull();
  });

  it('isključen ne prima dodire, a novi prvi prst briše izgubljene', () => {
    touch.setEnabled(false);
    hold();
    still();
    touch.setEnabled(true);
    hold();
    down(9, 800, 300, touch.root, true);
    const f = touch.sample();
    expect([f.moveZ, f.primary]).toEqual([0, false]);
  });

  it('uz isključene kontrole ostavlja samo pauzu i ranac', () => {
    touch.setVisible(true, true);
    down(1, 200, 600);
    move(1, 200, 540);
    down(2, 950, 600, q('touch-dig'));
    down(3, 950, 40, q('touch-pause'));
    const f = touch.sample();
    expect([f.moveZ, f.primary, f.autoJump, f.pause]).toEqual([0, false, false, true]);
  });

  describe('dodir prizora', () => {
    let now = 0;
    beforeEach(() => {
      now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
    });
    afterEach(() => vi.restoreAllMocks());

    it('kratak dodir gradi na mjestu prsta, točno jednom', () => {
      down(1, 768, 192);
      expect(touch.sample().secondary).toBe(false);
      now += 120;
      up(1);
      const f = touch.sample();
      expect([f.secondary, f.primary]).toEqual([true, false]);
      expect(f.point!.x).toBeCloseTo(0.5);
      expect(f.point!.y).toBeCloseTo(0.5);
      const g = touch.sample();
      expect([g.secondary, g.point]).toEqual([false, null]);
    });

    it('držanje kopa pod prstom do otpuštanja i ne završava gradnjom', () => {
      down(1, 768, 192);
      now += 300;
      const f = touch.sample();
      expect([f.primary, f.secondary]).toEqual([true, false]);
      expect(f.point!.x).toBeCloseTo(0.5);
      move(1, 512, 384);
      const g = touch.sample();
      expect(g.primary).toBe(true);
      expect(g.point!.x).toBeCloseTo(0);
      up(1);
      const h = touch.sample();
      expect([h.primary, h.secondary, h.point]).toEqual([false, false, null]);
    });

    it('povlačenje je samo pogled, koliko god trajalo', () => {
      down(1, 700, 300);
      move(1, 740, 300);
      now += 2000;
      const f = touch.sample();
      expect(f.lookX).toBeGreaterThan(0.1);
      up(1);
      const g = touch.sample();
      expect([f.primary, f.secondary, g.primary, g.secondary]).toEqual([false, false, false, false]);
    });

    it('palica i prekinut dodir ne kopaju ni ne grade', () => {
      down(1, 200, 600);
      now += 2000;
      expect(touch.sample().primary).toBe(false);
      up(1);
      down(2, 700, 300);
      fire('pointercancel', 2, 0, 0);
      const f = touch.sample();
      expect([f.primary, f.secondary]).toEqual([false, false]);
    });
  });

  it('poštuje ljevake, osjetljivost i obrnuti pogled', () => {
    const look = (): number => {
      down(5, 600, 300);
      move(5, 600, 250);
      up(5);
      return touch.sample().lookY;
    };
    const normal = look();
    touch.applySettings(settings({ touchSensitivity: 2, invertY: true }));
    expect(look()).toBeCloseTo(-2 * normal);
    touch.applySettings(settings({ leftHanded: true }));
    down(1, 900, 600);
    move(1, 900, 540);
    expect(touch.sample().moveZ).toBeCloseTo(1);
  });
});
