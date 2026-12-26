import { describe, expect, it } from 'vitest';
import { B } from '../../shared';
import { MeshScheduler, type MeshTask } from './scheduler';

const border = (w = 0, e = 0, n = 0, s = 0): Uint32Array => Uint32Array.of(w, e, n, s);

function setup(loadRadius: number, view: number) {
  const loaded = new Set<string>();
  for (let x = -loadRadius; x <= loadRadius; x++) for (let z = -loadRadius; z <= loadRadius; z++) loaded.add(`${x},${z}`);
  const s = new MeshScheduler((x, z) => loaded.has(`${x},${z}`));
  s.setView(0, 0, view);
  const drain = (b = border()): MeshTask[] => {
    const out: MeshTask[] = [];
    for (let t = s.take(); t; t = s.take()) {
      out.push(t);
      s.finish(t, b);
    }
    return out;
  };
  return { s, loaded, drain };
}
const at = (t: MeshTask): string => `${t.cx},${t.cz}`;

describe('raspored mreža', () => {
  it('radi samo chunkove sa svih osam susjeda, najbliže prvo', () => {
    const { drain } = setup(3, 4);
    const tasks = drain();
    expect(tasks).toHaveLength(25);
    expect(at(tasks[0]!)).toBe('0,0');
    const d = tasks.map((t) => t.cx ** 2 + t.cz ** 2);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it('nastavlja kad stignu susjedi i pri pomaku igrača', () => {
    const { s, loaded, drain } = setup(1, 1);
    expect(drain().map(at)).toEqual(['0,0']);
    for (const k of ['2,-1', '2,0', '2,1']) loaded.add(k);
    s.chunkLoaded();
    expect(drain().map(at)).toEqual(['1,0']);
    expect(s.take()).toBeNull();
    expect(s.queueLength).toBe(0);
  });

  it('ne daje isti chunk dvaput dok je u izradi', () => {
    const { s } = setup(1, 1);
    const t = s.take()!;
    expect(s.take()).toBeNull();
    s.release(t);
    expect(at(s.take()!)).toBe('0,0');
  });

  it('izmjena u sredini hitno radi samo vlastiti chunk ako je svjetlo na rubu isto', () => {
    const { s, drain } = setup(4, 3);
    drain();
    s.blockChanged(8, 20, 8, B.STORMSTONE, B.AIR);
    expect(s.hasUrgent()).toBe(true);
    const tasks = drain();
    expect(tasks.map(at)).toEqual(['0,0']);
    expect(tasks[0]!.urgent).toBe(true);
    expect(s.hasUrgent()).toBe(false);
  });

  it('promjena svjetla na rubu osvježava samo zahvaćene susjede', () => {
    const { s, drain } = setup(4, 3);
    drain();
    s.blockChanged(5, 20, 8, B.AIR, B.LANTERN);
    const own = s.take()!;
    expect(at(own)).toBe('0,0');
    s.finish(own, border(1));
    const rest = drain(border(1));
    expect(rest.map(at).sort()).toEqual(['-1,-1', '-1,0', '-1,1']);
    expect(rest.every((t) => !t.urgent)).toBe(true);
  });

  it('blok na rubu hitno osvježava i susjede koji ga dodiruju', () => {
    const { s, drain } = setup(4, 3);
    drain();
    s.blockChanged(16, 20, 16, B.STORMSTONE, B.AIR);
    const tasks = drain();
    expect(tasks.map(at).sort()).toEqual(['0,0', '0,1', '1,0', '1,1']);
    expect(tasks.every((t) => t.urgent)).toBe(true);
  });

  it('hitno ide ispred bližeg običnog posla', () => {
    const { s, loaded, drain } = setup(4, 6);
    drain();
    for (let z = -4; z <= 4; z++) loaded.add(`5,${z}`);
    s.chunkLoaded();
    s.blockChanged(-3 * 16 + 8, 20, -3 * 16 + 8, B.LOAM, B.PLANKS);
    expect(at(s.take()!)).toBe('-3,-3');
  });

  it('izmjena tijekom izrade traži još jednu mrežu', () => {
    const { s, drain } = setup(4, 3);
    drain();
    s.blockChanged(8, 20, 8, B.LOAM, B.AIR);
    const first = s.take()!;
    s.blockChanged(8, 19, 8, B.LOAM, B.AIR);
    expect(s.finish(first, border())).toBe(true);
    expect(s.hasUrgent()).toBe(true);
    const second = s.take()!;
    expect(second.version).toBeGreaterThan(first.version);
  });

  it('odbacuje rezultat otpuštenog chunka, i nakon ponovnog učitavanja', () => {
    const { s } = setup(1, 1);
    const old = s.take()!;
    s.chunkUnloaded(0, 0);
    expect(s.finish(old, border())).toBe(false);
    const fresh = s.take()!;
    expect(s.finish(old, border())).toBe(false);
    expect(s.finish(fresh, border())).toBe(true);
    expect(s.isCurrent(old)).toBe(false);
    expect(s.isCurrent(fresh)).toBe(true);
  });

  it('dok chunk nema mrežu, izmjena osvježava gotove susjede', () => {
    const { s, loaded, drain } = setup(4, 3);
    drain();
    loaded.add('5,0');
    s.blockChanged(4 * 16 + 1, 20, 8, B.AIR, B.LANTERN);
    expect(drain().map(at)).toContain('3,0');
  });
});
