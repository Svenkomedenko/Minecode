import {
  Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, type Frustum, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, type PerspectiveCamera, ShaderMaterial, Sphere, Vector3,
} from 'three';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT, SNOW } from './glsl';
import { HALF, N15 } from './maps';

const GRID = 32;
/** Najmanji čvor je 24 m (razmak vrhova 0,75 m), najveći 768 m (24 m). */
const LEVELS = 6;
const LEAF = 24;
const MAX_NODES = 700;

/** Glatka visina tla iz karte; tragovi je koriste da leže točno na mreži terena. */
export const TERRAIN_HEIGHT = /* glsl */`
uniform highp sampler2D uHeightMap;

float hAt(ivec2 i) { return texelFetch(uHeightMap, clamp(i, ivec2(0), ivec2(2048)), 0).r; }

/** Catmull-Rom između uzoraka od 1,5 m, da grbe i rubovi ostanu glatki i na najfinijoj mreži. */
float hSmooth(vec2 p) {
  vec2 t = (p + 1536.0) / 1.5;
  ivec2 i = ivec2(floor(t));
  vec2 f = t - vec2(i);
  if (f.x + f.y < 0.001) return hAt(i);
  vec4 wx = vec4(((-0.5 * f.x + 1.0) * f.x - 0.5) * f.x, (1.5 * f.x - 2.5) * f.x * f.x + 1.0, ((-1.5 * f.x + 2.0) * f.x + 0.5) * f.x, (0.5 * f.x - 0.5) * f.x * f.x);
  vec4 wy = vec4(((-0.5 * f.y + 1.0) * f.y - 0.5) * f.y, (1.5 * f.y - 2.5) * f.y * f.y + 1.0, ((-1.5 * f.y + 2.0) * f.y + 0.5) * f.y, (0.5 * f.y - 0.5) * f.y * f.y);
  float s = 0.0;
  for (int y = 0; y < 4; y++) {
    vec4 r = vec4(hAt(i + ivec2(-1, y - 1)), hAt(i + ivec2(0, y - 1)), hAt(i + ivec2(1, y - 1)), hAt(i + ivec2(2, y - 1)));
    s += dot(r, wx) * wy[y];
  }
  return s;
}
`;

const VERT = /* glsl */`
${TERRAIN_HEIGHT}
uniform float uLodBase;
attribute vec4 aNode;
varying vec3 vWp;
void main() {
  float cell = aNode.z / ${GRID}.0;
  vec2 g = position.xz;
  vec2 p = aNode.xy + g * cell;
  float h = hSmooth(p);
  float range = uLodBase * exp2(aNode.w);
  float d = distance(cameraPosition, vec3(p.x, h, p.y));
  float k = aNode.w > ${LEVELS - 2}.5 ? 0.0 : clamp((d / range - 0.72) / 0.24, 0.0, 1.0);
  vec2 odd = mod(g, 2.0);
  if (k > 0.0 && odd.x + odd.y > 0.0) {
    // Visina koju bi na tom mjestu dala dvostruko grublja mreža (dijagonala ide od 0,0 prema 1,1).
    vec2 o = odd * cell;
    h = mix(h, 0.5 * (hSmooth(p - o) + hSmooth(p + o)), k);
  }
  vWp = vec3(p.x, h, p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.0);
}`;

const FRAG = /* glsl */`
${COMMON}
${LIGHTING}
${SNOW}
varying vec3 vWp;
void main() {
  vec3 v = cameraPosition - vWp;
  float dist = length(v);
  v /= dist;
  Surface s = snowSurface(vWp, v, dist);
  vec3 c = shadeSnow(s, vWp, v, dist, 0.0);
  gl_FragColor = vec4(applyFog(c, vWp), 1.0);
  ${OUTPUT}
}`;

/** Teren kao CDLOD stablo: jedna mreža 32x32, svi čvorovi u jednom pozivu crtanja. */
export class Terrain {
  readonly mesh: Mesh;
  private readonly geometry: InstancedBufferGeometry;
  private readonly nodes: InstancedBufferAttribute;
  private readonly material: ShaderMaterial;
  /** Najmanja i najveća visina čvorova po razinama. */
  private readonly min: Float32Array[] = [];
  private readonly max: Float32Array[] = [];
  private count = 0;
  private readonly lodBase = { value: 60 };
  private readonly box = new Box3();
  private readonly eye = new Vector3();

  constructor(env: Environment, heights: Float32Array, quality: number) {
    this.geometry = new InstancedBufferGeometry();
    const grid = gridGeometry();
    this.geometry.setAttribute('position', grid.getAttribute('position'));
    this.geometry.setIndex(grid.getIndex());
    this.nodes = new InstancedBufferAttribute(new Float32Array(MAX_NODES * 4), 4);
    this.nodes.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('aNode', this.nodes);
    this.geometry.boundingSphere = new Sphere(new Vector3(0, 1450, 0), 3000);
    this.material = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...env.uniforms, uLodBase: this.lodBase },
      defines: { QUALITY: quality },
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.name = 'teren';
    // Najprije bliski neprozirni predmeti, pa teren: manje dvostrukog sjenčanja skupog snijega.
    this.mesh.renderOrder = 5;
    this.buildBounds(heights);
  }

  setQuality(q: number, base: number): void {
    if (this.material.defines.QUALITY !== q) { this.material.defines.QUALITY = q; this.material.needsUpdate = true; }
    this.lodBase.value = base;
  }

  get triangles(): number { return this.count * GRID * GRID * 2; }

  private buildBounds(h: Float32Array): void {
    for (let l = 0; l < LEVELS; l++) {
      const n = (HALF * 2) / (LEAF << l);
      const lo = new Float32Array(n * n), hi = new Float32Array(n * n);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          let a = Infinity, b = -Infinity;
          if (l === 0) {
            for (let y = 0; y <= 16; y++) {
              for (let x = 0; x <= 16; x++) {
                const v = h[(j * 16 + y) * N15 + i * 16 + x] as number;
                if (v < a) a = v;
                if (v > b) b = v;
              }
            }
          } else {
            const pl = this.min[l - 1] as Float32Array, ph = this.max[l - 1] as Float32Array;
            for (let k = 0; k < 4; k++) {
              const c = (j * 2 + (k >> 1)) * n * 2 + i * 2 + (k & 1);
              a = Math.min(a, pl[c] as number);
              b = Math.max(b, ph[c] as number);
            }
          }
          lo[j * n + i] = a; hi[j * n + i] = b;
        }
      }
      this.min.push(lo); this.max.push(hi);
    }
  }

  update(camera: PerspectiveCamera, frustum: Frustum): void {
    this.count = 0;
    this.eye.copy(camera.position);
    const n = (HALF * 2) / (LEAF << (LEVELS - 1));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.visit(LEVELS - 1, i, j, frustum);
    this.geometry.instanceCount = this.count;
    this.nodes.clearUpdateRanges();
    this.nodes.addUpdateRange(0, this.count * 4);
    this.nodes.needsUpdate = true;
  }

  private visit(l: number, i: number, j: number, frustum: Frustum): void {
    const size = LEAF << l;
    const n = (HALF * 2) / size;
    const b = this.box;
    b.min.set(i * size - HALF, (this.min[l] as Float32Array)[j * n + i] as number, j * size - HALF);
    b.max.set(b.min.x + size, (this.max[l] as Float32Array)[j * n + i] as number, b.min.z + size);
    if (!frustum.intersectsBox(b)) return;
    if (l > 0 && b.distanceToPoint(this.eye) < this.lodBase.value * 2 ** (l - 1)) {
      for (let k = 0; k < 4; k++) this.visit(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1), frustum);
      return;
    }
    if (this.count >= MAX_NODES) return;
    const a = this.nodes.array as Float32Array;
    const o = this.count++ * 4;
    a[o] = i * size - HALF; a[o + 1] = j * size - HALF; a[o + 2] = size; a[o + 3] = l;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

function gridGeometry(): BufferGeometry {
  const n = GRID + 1;
  const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { pos[(j * n + i) * 3] = i; pos[(j * n + i) * 3 + 2] = j; }
  const idx = new Uint16Array(GRID * GRID * 6);
  let k = 0;
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const a = j * n + i;
      idx[k++] = a; idx[k++] = a + n; idx[k++] = a + n + 1;
      idx[k++] = a; idx[k++] = a + n + 1; idx[k++] = a + 1;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(new BufferAttribute(idx, 1));
  return g;
}
