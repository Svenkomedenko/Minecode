import {
  AdditiveBlending, BufferAttribute, type BufferGeometry, BufferGeometry as Geometry, DoubleSide, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, type Scene, ShaderMaterial, Sphere, Vector3,
} from 'three';
import type { IMountain } from '../shared/contracts';
import type { NetData, PisteColor, PropData } from '../shared/mountain-types';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT } from './glsl';
import type { ModelLibrary } from './models';
import { Scatter, type ScatterKind } from './scatter';
import { DARK, ORANGE, ShapeBuilder, TAG, WHITE } from './shapes';

/** Boje težine staza, sRGB. */
export const PISTE_COLORS: Record<PisteColor, number> = { green: 0x1f8f4a, blue: 0x1457b8, red: 0xc8202a, black: 0x17181c };
const NET_COLORS = { A: 0xc62828, B: 0xf0501e } as const;

const NET_VERT = /* glsl */`
attribute vec4 aNet; // uzduž, visina, vrsta, visina mreže
varying vec4 vNet;
varying vec3 vWp, vN;
void main() { vNet = aNet; vWp = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const NET_FRAG = /* glsl */`
${COMMON}
${LIGHTING}
varying vec4 vNet;
varying vec3 vWp, vN;
void main() {
  // Oka mreže su romb; kad postanu manja od piksela, mreža prelazi u prozirnu traku iste pokrivenosti.
  vec2 g = vec2(vNet.x + vNet.y, vNet.x - vNet.y) / 0.115;
  vec2 w = fwidth(g);
  vec2 l = abs(fract(g) - 0.5);
  float line = 0.055;
  vec2 a = 1.0 - smoothstep(vec2(line), vec2(line) + w, 0.5 - l);
  float mesh = max(a.x, a.y);
  float far = smoothstep(0.25, 0.7, max(w.x, w.y));
  float edge = 1.0 - smoothstep(0.03, 0.05, min(vNet.y, vNet.w - vNet.y));
  float alpha = max(mix(mesh, 0.30, far), edge * 0.9);
  if (alpha < 0.03) discard;
  vec3 alb = vNet.z < 0.5 ? vec3(0.55, 0.022, 0.022) : vec3(0.87, 0.08, 0.013);
  vec3 n = normalize(vN);
  float lit = sunLit(vWp, vec3(0.0, 1.0, 0.0), vNet.y);
  vec4 aux = texture2D(uAuxMap, mapUv(vWp.xz));
  vec3 c = alb * (uSunColor * lit * (0.35 + 0.65 * abs(dot(n, uSunDir))) + mix(uAmbGround, uAmbSky, 0.5) + floodLight(aux, vec3(0.0, 1.0, 0.0), vNet.y));
  gl_FragColor = vec4(applyFog(c, vWp), alpha);
  ${OUTPUT}
}`;

const LAMP_VERT = /* glsl */`
attribute vec4 iA;
uniform float uTime, uFlood;
varying vec2 vUv;
varying float vI;
void main() {
  vec4 mv = viewMatrix * vec4(iA.xyz, 1.0);
  float d = length(mv.xyz);
  float size = 1.5 + d * 0.035;
  // Pomak prema oku sprječava da sjaj zareže u vlastito kućište.
  mv.xyz *= 1.0 - min(0.9 / d, 0.4);
  mv.xy += position.xy * size;
  vUv = position.xy;
  vI = uFlood * (0.35 + 0.65 * exp(-d / 500.0));
  gl_Position = projectionMatrix * mv;
}`;
const LAMP_FRAG = /* glsl */`
varying vec2 vUv;
varying float vI;
void main() {
  float r = length(vUv) * 2.0;
  float k = max(1.0 - r, 0.0);
  float core = smoothstep(0.86, 0.95, k);
  float a = (core * 2.5 + 0.55 * pow(k, 5.0) + 0.09 * k * k) * vI;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vec3(1.0, 0.93, 0.80) * a, 1.0);
  ${OUTPUT}
}`;

function pisteRight(m: IMountain, p: PropData): boolean {
  let best = Infinity, right = false;
  for (const s of m.data.pistes) {
    if (s.color !== p.tag) continue;
    for (let i = 0; i + 1 < s.line.length; i++) {
      const a = s.line[i], b = s.line[i + 1];
      if (!a || !b) continue;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const d = (p.x - mx) ** 2 + (p.z - mz) ** 2;
      if (d < best) { best = d; right = (p.x - mx) * -(b[1] - a[1]) + (p.z - mz) * (b[0] - a[0]) > 0; }
    }
  }
  return right;
}

/** Zgrade, oprema staza, mreže i sjaj reflektora. */
export class Props {
  private readonly scatter: Scatter;
  private readonly nets: Mesh | null;
  private readonly lamps: Mesh;
  private readonly own: BufferGeometry[] = [];

  constructor(env: Environment, scene: Scene, m: IMountain, models: ModelLibrary) {
    const kinds: ScatterKind[] = [];
    const index = new Map<string, number>();
    const items: number[][] = [];
    const shape = (b: ShapeBuilder): BufferGeometry => { const g = b.build(); this.own.push(g); return g; };
    const add = (key: string, k: ScatterKind): number => { index.set(key, kinds.length); kinds.push(k); return kinds.length - 1; };
    const small = { soft: 0, sway: 0 };
    const marker = (tip: boolean): ScatterKind => {
      const near = new ShapeBuilder().pole(0, 0, -0.4, tip ? 1.5 : 1.8, 0.024, TAG);
      if (tip) near.pole(0, 0, 1.5, 1.84, 0.027, ORANGE);
      const far = new ShapeBuilder().pole(0, 0, 0, tip ? 1.45 : 1.8, 0.045, TAG, 3);
      if (tip) far.pole(0, 0, 1.45, 1.84, 0.05, ORANGE, 3);
      const g = shape(near);
      return { ...small, lods: [{ geometry: g, far: 70 }, { geometry: shape(far), far: 420 }], shadow: g, capacity: 330, height: 2 };
    };
    add('marker', marker(false));
    add('markerRight', marker(true));
    const disc = shape(new ShapeBuilder().pole(0, 0, -0.4, 2.3, 0.028, WHITE).disc(2.05, 0.25, 0.034, WHITE).disc(2.05, 0.215, 0.04, TAG));
    add('markerDisc', { ...small, lods: [{ geometry: disc, far: 260 }], shadow: disc, capacity: 80, height: 2.4 });
    const post = shape(new ShapeBuilder().pole(0, 0, -0.3, 2.05, 0.02, ORANGE, 5));
    add('netPostB', { ...small, lods: [{ geometry: post, far: 130 }], shadow: post, capacity: 700, height: 2 });
    const postA = shape(new ShapeBuilder().pole(0, 0, -0.5, 4.2, 0.055, DARK, 6));
    add('netPostA', { ...small, lods: [{ geometry: postA, far: 320 }], shadow: postA, capacity: 300, height: 4.2 });

    let n = 0;
    for (const p of m.data.props) {
      const color = PISTE_COLORS[p.tag as PisteColor] ?? 0xd8402a;
      let k: number | undefined;
      if (p.kind === 'pisteMarker') {
        // Svaka osma oznaka nosi okruglu ploču u boji staze.
        k = index.get(n++ % 8 === 3 ? 'markerDisc' : pisteRight(m, p) ? 'markerRight' : 'marker');
      } else {
        const name = p.tag && models.get(p.tag) ? p.tag : p.kind;
        k = index.get(name);
        if (k === undefined) {
          const a = models.get(name);
          const first = a?.lods[0];
          if (!a || !first) continue;
          const reach = Math.max(180, a.height * 160);
          const [l0, l1, l2] = a.lods;
          const lods = l0 && l1 && l2 ? [{ geometry: l0, far: 60 + a.radius * 3 }, { geometry: l1, far: 170 + a.radius * 14 }, { geometry: l2, far: reach }]
            : l0 && l1 ? [{ geometry: l0, far: 60 + a.radius * 6 }, { geometry: l1, far: reach }] : [{ geometry: first, far: Math.min(reach, 900) }];
          k = add(name, { ...small, lods, shadow: l1 ?? first, capacity: p.kind === 'hut' ? 24 : 80, height: a.height });
        }
      }
      if (k !== undefined) items.push([p.x, p.y, p.z, p.scale, Math.cos(p.heading), Math.sin(p.heading), 0.5, color, k]);
    }
    for (const net of m.data.nets) this.posts(net, items, index.get(net.kind === 'A' ? 'netPostA' : 'netPostB') ?? 0);
    this.scatter = new Scatter(env, scene, kinds, items);

    this.nets = m.data.nets.length ? this.buildNets(env, m.data.nets) : null;
    if (this.nets) scene.add(this.nets);
    this.lamps = this.buildLamps(env, m, models);
    scene.add(this.lamps);
  }

  private posts(net: NetData, items: number[][], kind: number): void {
    const step = net.kind === 'A' ? 5 : 2;
    let left = 0;
    for (let i = 0; i + 1 < net.points.length; i++) {
      const a = net.points[i], b = net.points[i + 1];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (; left < len; left += step) {
        const t = left / len;
        items.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 1, 1, 0, 0.5, NET_COLORS[net.kind], kind]);
      }
      left -= len;
    }
  }

  private buildNets(env: Environment, nets: readonly NetData[]): Mesh {
    const pos: number[] = [], nrm: number[] = [], info: number[] = [], idx: number[] = [];
    for (const net of nets) {
      const h = net.kind === 'A' ? 4 : 2;
      let along = 0;
      net.points.forEach((p, i) => {
        const q = net.points[Math.min(net.points.length - 1, i + 1)] ?? p, o = net.points[Math.max(0, i - 1)] ?? p;
        const dx = q[0] - o[0], dz = q[2] - o[2], l = Math.hypot(dx, dz) || 1;
        if (i > 0) along += Math.hypot(p[0] - o[0], p[2] - o[2]);
        for (const y of [0, h]) {
          pos.push(p[0], p[1] + y, p[2]);
          nrm.push(-dz / l, 0, dx / l);
          info.push(along, y, net.kind === 'A' ? 0 : 1, h);
        }
        if (i > 0) { const v = pos.length / 3 - 4; idx.push(v, v + 2, v + 3, v, v + 3, v + 1); }
      });
    }
    const g = new Geometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
    g.setAttribute('aNet', new BufferAttribute(new Float32Array(info), 4));
    g.setIndex(idx);
    const mesh = new Mesh(g, new ShaderMaterial({ vertexShader: NET_VERT, fragmentShader: NET_FRAG, uniforms: { ...env.uniforms }, side: DoubleSide, transparent: true, depthWrite: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    mesh.name = 'mreze';
    return mesh;
  }

  private buildLamps(env: Environment, m: IMountain, models: ModelLibrary): Mesh {
    const height = models.get('floodlight')?.height ?? 9;
    const list = m.data.props.filter((p) => p.kind === 'floodlight');
    const data = new Float32Array(list.length * 4);
    list.forEach((p, i) => { data[i * 4] = p.x; data[i * 4 + 1] = p.y + height * p.scale * 0.96; data[i * 4 + 2] = p.z; data[i * 4 + 3] = 1; });
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setAttribute('iA', new InstancedBufferAttribute(data, 4));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = list.length;
    g.boundingSphere = new Sphere(new Vector3(), 1e5);
    const mesh = new Mesh(g, new ShaderMaterial({ vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, uniforms: { ...env.uniforms }, blending: AdditiveBlending, transparent: true, depthWrite: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 45;
    mesh.name = 'reflektori';
    return mesh;
  }

  setScale(s: number): void { this.scatter.setScale(s); }

  update(...args: Parameters<Scatter['update']>): void { this.scatter.update(...args); }

  setNight(flood: number): void { this.lamps.visible = flood > 0.01; }

  dispose(): void {
    this.scatter.dispose();
    for (const g of this.own) g.dispose();
    for (const m of [this.nets, this.lamps]) {
      if (!m) continue;
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    }
  }
}
