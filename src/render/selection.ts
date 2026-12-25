import { BoxGeometry, GLSL3, Group, Mesh, RawShaderMaterial, Vector3, type BufferGeometry, type IUniform } from 'three';
import { blockDef, type BlockHit } from '../shared';
import { HEAD } from './glsl';
import { ModelBuilder } from './modelBuilder';

const FRAME_VERTEX = /* glsl */ `${HEAD}
in vec3 position;
uniform mat4 projectionMatrix, modelViewMatrix;
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const FRAME_FRAGMENT = /* glsl */ `${HEAD}
uniform float uPulse;
out vec4 outColor;
void main() { outColor = vec4(mix(vec3(0.96, 0.93, 0.85), vec3(0.37, 0.82, 0.74), uPulse), 0.88); }
`;

const CRACK_VERTEX = /* glsl */ `${HEAD}
in vec3 position, normal;
uniform mat4 projectionMatrix, modelViewMatrix;
out vec3 vLocal;
flat out vec3 vNormal;
void main() {
  vLocal = position;
  vNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
/** Užarene pukotine šire se od mjesta udarca; crtaju se kao rubovi Voronoijevih ploha. */
const CRACK_FRAGMENT = /* glsl */ `${HEAD}
uniform float uProgress;
uniform vec3 uHit, uSeed;
in vec3 vLocal;
flat in vec3 vNormal;
out vec4 outColor;
vec2 cell(vec2 p) {
  p = fract(p * vec2(0.3183, 0.3679) + 0.1);
  p += dot(p, p.yx + 19.19);
  return fract(vec2(p.x * p.y * 95.43, p.x * p.y * 97.59));
}
void main() {
  vec3 a = abs(vNormal);
  vec2 p = a.x > 0.5 ? vLocal.zy : a.y > 0.5 ? vLocal.xz : vLocal.xy;
  p = p * 3.1 + uSeed.xy + a.xy * 7.0;
  vec2 base = floor(p), f = p - base, best = vec2(0.0);
  float d1 = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 r = o + cell(base + o) - f;
    float d = dot(r, r);
    if (d < d1) { d1 = d; best = r; }
  }
  float edge = 9.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 r = o + cell(base + o) - f;
    if (dot(r - best, r - best) > 0.0001) edge = min(edge, dot(0.5 * (r + best), normalize(r - best)));
  }
  float reach = uProgress * 1.75 - distance(vLocal, uHit);
  float width = clamp(reach, 0.0, 0.7) * 0.13 + uProgress * 0.02;
  float open = smoothstep(0.0, 0.12, reach);
  float hot = smoothstep(width, width * 0.35, edge) * open;
  float rim = smoothstep(width + 0.07, width, edge) * open;
  if (rim < 0.02) discard;
  vec3 c = mix(vec3(0.16, 0.09, 0.2), mix(vec3(0.95, 0.5, 0.2), vec3(1.0, 0.95, 0.75), hot * uProgress), hot);
  outColor = vec4(c, max(hot, rim * 0.6));
}
`;

/** Kutni okviri umjesto punog obruba: vidljivi i na malom, gustom zaslonu. */
function bracketGeometry(): BufferGeometry {
  const b = new ModelBuilder();
  const t = 0.022, l = 0.2, h = 0.5;
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) {
        b.box([x * (h - l / 2), y * h, z * h], [l, t, t], '#ffffff');
        b.box([x * h, y * (h - l / 2), z * h], [t, l, t], '#ffffff');
        b.box([x * h, y * h, z * (h - l / 2)], [t, t, l], '#ffffff');
      }
  return b.build();
}

/** Obris ciljanog bloka i napredak kopanja. */
export class Selection {
  readonly root = new Group();
  private readonly pulse: IUniform<number> = { value: 0 };
  private readonly progress: IUniform<number> = { value: 0 };
  private readonly hit: IUniform<Vector3> = { value: new Vector3() };
  private readonly seed: IUniform<Vector3> = { value: new Vector3() };
  private readonly frame: Mesh<BufferGeometry, RawShaderMaterial>;
  private readonly cracks: Mesh<BoxGeometry, RawShaderMaterial>;

  constructor() {
    this.frame = new Mesh(bracketGeometry(), new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: FRAME_VERTEX, fragmentShader: FRAME_FRAGMENT, uniforms: { uPulse: this.pulse }, transparent: true, depthWrite: false,
    }));
    this.cracks = new Mesh(new BoxGeometry(1, 1, 1), new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: CRACK_VERTEX, fragmentShader: CRACK_FRAGMENT, transparent: true, depthWrite: false,
      uniforms: { uProgress: this.progress, uHit: this.hit, uSeed: this.seed },
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    this.cracks.renderOrder = 29;
    this.frame.renderOrder = 30;
    this.root.add(this.cracks, this.frame);
    this.root.visible = false;
  }

  update(target: BlockHit | null, progress: number, time: number): void {
    this.root.visible = target !== null;
    if (!target) return;
    const plant = blockDef(target.id).shape === 'cross';
    const w = plant ? 0.72 : 1.004, h = plant ? 0.92 : 1.004;
    this.root.position.set(target.x + 0.5, target.y + h / 2 - 0.002, target.z + 0.5);
    this.root.scale.set(w, h, w);
    this.pulse.value = progress > 0 ? 1 : 0.5 + 0.5 * Math.sin(time * 3);
    this.cracks.visible = progress > 0.01 && !plant;
    this.progress.value = progress;
    this.hit.value.set(target.nx * 0.5, target.ny * 0.5, target.nz * 0.5);
    this.seed.value.set((target.x * 3 + target.y) % 17, (target.z * 5 + target.y) % 13, 0);
  }

  dispose(): void {
    for (const m of [this.frame, this.cracks]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
