import { describe, expect, it } from 'vitest';
import { NIGHT_END, NIGHT_START } from '../shared';
import { DayCycle } from './environment';

const at = (t: number): DayCycle => {
  const d = new DayCycle();
  d.update(t);
  return d;
};
const luma = (c: readonly number[]): number => c[0]! * 0.3 + c[1]! * 0.6 + c[2]! * 0.1;

describe('ciklus dana', () => {
  it('sunce je na nebu danju, a mjesec noću', () => {
    for (const t of [0.02, 0.1, 0.25, 0.4, 0.55, NIGHT_START]) expect(at(t).sunDir[1], String(t)).toBeGreaterThan(0);
    for (const t of [0.62, 0.7, 0.8, NIGHT_END]) {
      expect(at(t).sunDir[1], String(t)).toBeLessThan(0);
      expect(at(t).moonDir[1], String(t)).toBeGreaterThan(0);
    }
    expect(at(0.27).sunDir[1]).toBeGreaterThan(0.85);
  });

  it('mijenja se bez skokova, i preko ponoći ciklusa', () => {
    const a = new DayCycle(), b = new DayCycle();
    for (let i = 0; i < 2000; i++) {
      a.update(i / 2000);
      b.update((i + 1) / 2000);
      for (let c = 0; c < 3; c++) {
        expect(Math.abs(a.horizon[c]! - b.horizon[c]!)).toBeLessThan(0.02);
        expect(Math.abs(a.ambient[c]! - b.ambient[c]!)).toBeLessThan(0.02);
      }
    }
  });

  it('noć je tamnija od dana, ali čitljiva', () => {
    const night = luma(at(0.78).ambient), day = luma(at(0.25).ambient);
    expect(night).toBeLessThan(day * 0.45);
    expect(night).toBeGreaterThan(0.1);
    expect(at(0.78).stars).toBe(1);
    expect(at(0.25).stars).toBe(0);
  });
});
