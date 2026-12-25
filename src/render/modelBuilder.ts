import {
  BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, Euler, IcosahedronGeometry, Matrix3, Matrix4,
  Quaternion, Vector3,
} from 'three';

/** Najveći broj zglobova u jednom modelu; sjenčar drži polje iste duljine. */
export const MAX_BONES = 10;

export type Vec = readonly [number, number, number];

export interface PartOptions {
  bone?: number;
  rot?: Vec;
  /** Boja donjeg dijela; bez nje je dio jednobojan. */
  low?: string;
  /** 0..1 vlastiti sjaj. */
  glow?: number;
  alpha?: number;
  /** Neprozirnost donjeg ruba, za maglu koja se rasplinjuje. */
  lowAlpha?: number;
  /** Omjer gornje i donje plohe kvadra. */
  taper?: number;
}

const channel = (hex: string, i: number): number => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);

/** Slaže više jednostavnih tijela u jednu geometriju, pa se cijelo biće crta jednim pozivom. */
export class ModelBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly meta: number[] = [];

  box(at: Vec, size: Vec, color: string, o: PartOptions = {}): this {
    const g = new BoxGeometry(size[0], size[1], size[2]);
    if (o.taper !== undefined) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++)
        if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * o.taper, p.getY(i), p.getZ(i) * o.taper);
    }
    return this.add(g, at, color, o);
  }

  ball(at: Vec, radius: Vec, color: string, o: PartOptions & { detail?: number } = {}): this {
    const g = new IcosahedronGeometry(1, o.detail ?? 1);
    g.scale(radius[0], radius[1], radius[2]);
    return this.add(g, at, color, o);
  }

  /** Stožac s vrhom u +Y; sides = 3 daje plosnato krilo ili šiljak. */
  cone(at: Vec, radius: number, height: number, color: string, o: PartOptions & { sides?: number; flat?: number } = {}): this {
    const g = new ConeGeometry(radius, height, o.sides ?? 5);
    if (o.flat !== undefined) g.scale(1, 1, o.flat);
    return this.add(g, at, color, o);
  }

  tube(at: Vec, top: number, bottom: number, height: number, color: string, o: PartOptions & { sides?: number } = {}): this {
    return this.add(new CylinderGeometry(top, bottom, height, o.sides ?? 7, 1, true), at, color, o);
  }

  private add(source: BufferGeometry, at: Vec, color: string, o: PartOptions): this {
    const g = source.index ? source.toNonIndexed() : source;
    g.computeVertexNormals();
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const m = new Matrix4().compose(
      new Vector3(...at),
      new Quaternion().setFromEuler(new Euler(o.rot?.[0] ?? 0, o.rot?.[1] ?? 0, o.rot?.[2] ?? 0)),
      new Vector3(1, 1, 1),
    );
    const nm = new Matrix3().getNormalMatrix(m);
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    const v = new Vector3();
    const low = o.low ?? color, alpha = o.alpha ?? 1, lowAlpha = o.lowAlpha ?? alpha;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const h = (v.y - box.min.y) / (box.max.y - box.min.y || 1);
      for (let c = 0; c < 3; c++) this.col.push(Math.round(channel(low, c) + (channel(color, c) - channel(low, c)) * h));
      this.col.push(Math.round((lowAlpha + (alpha - lowAlpha) * h) * 255));
      v.applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.meta.push(o.bone ?? 0, Math.round((o.glow ?? 0) * 255));
    }
    if (g !== source) g.dispose();
    source.dispose();
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('aColor', new BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('aMeta', new BufferAttribute(new Uint8Array(this.meta), 2));
    return g;
  }
}
