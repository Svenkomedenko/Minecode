import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { ITEMS, type CreatureKind, type CreatureState } from '../shared';
import { quadIndex } from './chunkView';
import { CREATURE_MODELS } from './creatureModels';
import { blockGeometry, itemGeometry } from './heldModels';
import { MAX_BONES } from './modelBuilder';

const KINDS = Object.keys(CREATURE_MODELS) as CreatureKind[];

function creature(kind: CreatureKind, attack: number): CreatureState {
  const m = CREATURE_MODELS[kind];
  return {
    id: 1, kind, yaw: 0, health: 10, maxHealth: 10, hostile: false, hurtAge: 1000, attack, age: 2,
    body: { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, width: m.width, height: m.height, onGround: true, inWater: false, submerged: false },
  };
}

describe('modeli bića', () => {
  it.each(KINDS)('%s: valjani zglobovi, umjeren broj trokuta i razumna veličina', (kind) => {
    const m = CREATURE_MODELS[kind], g = m.build();
    const meta = g.getAttribute('aMeta'), pos = g.getAttribute('position');
    for (let i = 0; i < meta.count; i++) expect(meta.getX(i)).toBeLessThan(MAX_BONES);
    expect(pos.count / 3).toBeLessThan(2600);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.max.y).toBeGreaterThan(m.height * 0.75);
    expect(b.max.y).toBeLessThan(m.height * 1.45);
    expect(b.min.y).toBeGreaterThan(-0.08);
    expect(b.max.x).toBeLessThan(m.width);
  });

  it.each(KINDS)('%s: animacija daje konačne matrice i napad mijenja pozu', (kind) => {
    const pose = (attack: number): number[] => {
      const bones = Array.from({ length: MAX_BONES }, () => new Matrix4());
      CREATURE_MODELS[kind].animate(bones, creature(kind, attack), { stride: 1.2, pace: 0.7 });
      return bones.flatMap((m) => m.toArray());
    };
    const rest = pose(0);
    expect(rest.every(Number.isFinite)).toBe(true);
    if (kind !== 'pahuljar') expect(pose(1)).not.toEqual(rest);
  });
});

describe('predmeti u ruci', () => {
  it('svaki predmet ima geometriju', () => {
    const index = quadIndex();
    for (const d of ITEMS.values()) {
      const g = d.block !== undefined ? blockGeometry(d.block, index) : itemGeometry(d.id);
      const count = d.block !== undefined ? g.drawRange.count : g.getAttribute('position').count;
      expect(count, d.key).toBeGreaterThan(0);
    }
  });
});
