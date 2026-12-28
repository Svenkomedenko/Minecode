import { BufferAttribute, BufferGeometry } from 'three';

type Rgb = readonly [number, number, number];

/** Skupljač jednostavnih tijela s bojom po vrhu, u istom obliku kao modeli iz GLB-a. */
export class ShapeBuilder {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: Rgb): number {
    this.pos.push(x, y, z);
    this.nrm.push(nx, ny, nz);
    this.col.push(c[0], c[1], c[2], 1);
    return this.pos.length / 3 - 1;
  }

  /** Uspravan valjak (kolac) sa zatvorenim vrhom. */
  pole(x: number, z: number, y0: number, y1: number, r: number, c: Rgb, sides = 6): this {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
      const p = this.vertex(x + Math.cos(a) * r, y0, z + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), c);
      const q = this.vertex(x + Math.cos(b) * r, y0, z + Math.sin(b) * r, Math.cos(b), 0, Math.sin(b), c);
      const s = this.vertex(x + Math.cos(b) * r, y1, z + Math.sin(b) * r, Math.cos(b), 0, Math.sin(b), c);
      const t = this.vertex(x + Math.cos(a) * r, y1, z + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), c);
      const m = this.vertex(x, y1, z, 0, 1, 0, c);
      this.idx.push(p, s, q, p, t, s, t, m, s);
    }
    return this;
  }

  /** Ploča okomita na Z, s obje strane. */
  panel(x0: number, x1: number, y0: number, y1: number, z: number, c: Rgb): this {
    for (const s of [1, -1]) {
      const a = this.vertex(x0, y0, z + s * 0.004, 0, 0, s, c), b = this.vertex(x1, y0, z + s * 0.004, 0, 0, s, c);
      const d = this.vertex(x1, y1, z + s * 0.004, 0, 0, s, c), e = this.vertex(x0, y1, z + s * 0.004, 0, 0, s, c);
      if (s > 0) this.idx.push(a, b, d, a, d, e); else this.idx.push(a, d, b, a, e, d);
    }
    return this;
  }

  /** Okrugla ploča okomita na Z, s obje strane. */
  disc(y: number, r: number, z: number, c: Rgb, sides = 14): this {
    for (const s of [1, -1]) {
      const m = this.vertex(0, y, z + s * 0.006, 0, 0, s, c);
      const ring: number[] = [];
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        ring.push(this.vertex(Math.cos(a) * r, y + Math.sin(a) * r, z + s * 0.006, 0, 0, s, c));
      }
      for (let i = 0; i < sides; i++) {
        const a = ring[i] as number, b = ring[i + 1] as number;
        if (s > 0) this.idx.push(m, a, b); else this.idx.push(m, b, a);
      }
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 4));
    g.setIndex(this.idx);
    return g;
  }
}

/** Boja koju prikaz zamjenjuje bojom primjerka. */
export const TAG: Rgb = [1, 0, 1];
export const ORANGE: Rgb = [0.85, 0.13, 0.01];
export const WHITE: Rgb = [0.82, 0.84, 0.86];
export const DARK: Rgb = [0.03, 0.03, 0.035];
