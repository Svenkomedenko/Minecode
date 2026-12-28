import {
  BufferAttribute, type BufferGeometry, Color, DoubleSide, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, type IUniform, LinearFilter, LinearMipmapLinearFilter, Mesh, NoToneMapping, OrthographicCamera, Scene,
  ShaderMaterial, Sphere, Vector3, Vector4, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT } from './glsl';
import type { ModelAsset } from './models';
import { FOLIAGE, OBJECT_SHADE } from './scatter';

const COLS = 4;
const ROWS = 2;
const CELL_W = 192;
const CELL_H = 384;

const BAKE_VERT = /* glsl */`
attribute vec4 color;
varying vec4 vC; varying vec3 vN, vP;
void main() { vC = color; vN = normal; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const BAKE_FRAG = /* glsl */`
uniform float uMode;
uniform sampler2D uNoise;
varying vec4 vC; varying vec3 vN, vP;
${FOLIAGE}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  // Korijen čuva preciznost tamnih zelenih u 8 bita.
  float snow;
  gl_FragColor = vec4(uMode < 0.5 ? sqrt(foliage(vC.rgb, vP, n, snow)) : n * 0.5 + 0.5, 1.0);
}`;

const VERT = /* glsl */`
attribute vec4 iA;
attribute vec4 iB;
uniform vec4 uCells[8];
uniform vec2 uNear;
varying vec2 vUv, vCell;
varying vec3 vWp, vRight, vFront;
varying float vFade, vTone, vAbove;
void main() {
  vec3 to = cameraPosition - iA.xyz;
  float d = length(to);
  vFade = clamp((d - uNear.x) / (uNear.y - uNear.x), 0.0, 1.0);
  int k = int(iB.w + 0.5);
  vec4 c = uCells[k];
  vec2 flatDir = normalize(to.xz + vec2(1e-4, 0.0));
  vec3 right = vec3(flatDir.y, 0.0, -flatDir.x);
  // Kad se gleda odozgo, ploha se djelomice nagne prema oku da krošnja ne postane crta.
  float tilt = clamp(to.y / d, -0.2, 0.9) * 0.55;
  vec3 up = normalize(vec3(-flatDir.x * tilt, 1.0, -flatDir.y * tilt));
  float s = iA.w;
  float y = c.y + (position.y + 0.5) * c.z;
  vec3 wp = iA.xyz + right * position.x * 2.0 * c.x * s + up * y * s;
  vAbove = max(y, 0.0) * s;
  vWp = wp;
  vRight = right; vFront = vec3(flatDir.x, 0.0, flatDir.y);
  vTone = iB.z;
  float flip = iB.x > 0.0 ? 1.0 : -1.0;
  vUv = (vec2(position.x * flip + 0.5, position.y + 0.5) * vec2(0.98, 0.99) + vec2(0.01, 0.005) + vec2(float(k % ${COLS}), float(k / ${COLS}))) / vec2(${COLS}.0, ${ROWS}.0);
  vCell = vec2(flip, 0.0);
  gl_Position = vFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const FRAG = /* glsl */`
${COMMON}
${LIGHTING}
${OBJECT_SHADE}
uniform sampler2D uAlbedo, uNormals;
varying vec2 vUv, vCell;
varying vec3 vWp, vRight, vFront;
varying float vFade, vTone, vAbove;
void main() {
  vec4 a = texture2D(uAlbedo, vUv);
  float cut = (a.a - 0.42) / max(fwidth(a.a), 1e-3) + 0.5;
  if (cut <= 0.0 || vFade < ign(gl_FragCoord.xy)) discard;
  vec3 alb = a.rgb / max(a.a, 0.05);
  alb *= alb;
  vec3 m = texture2D(uNormals, vUv).rgb / max(a.a, 0.05) * 2.0 - 1.0;
  vec3 n = normalize(vRight * m.x * vCell.x + vec3(0.0, m.y, 0.0) + vFront * max(m.z, 0.0));
  float white = smoothstep(0.45, 0.75, min(alb.r, alb.g));
  alb *= mix(mix(vec3(0.70, 0.82, 0.90), vec3(1.30, 1.14, 0.88), vTone), vec3(1.0), white);
  vec3 c = shadeObject(alb, n, vWp, vAbove, 1.0);
  gl_FragColor = vec4(applyFog(c, vWp), min(cut, 1.0));
  ${OUTPUT}
}`;

/** Daleko drveće: sve u jednom pozivu crtanja, slika svake vrste ispečena iz istog modela kao i blisko. */
export class Impostors {
  readonly mesh: Mesh;
  private readonly albedo: WebGLRenderTarget;
  private readonly normals: WebGLRenderTarget;
  private readonly material: ShaderMaterial;

  constructor(renderer: WebGLRenderer, env: Environment, assets: readonly ModelAsset[], instances: Float32Array, kindOf: (i: number) => number) {
    const make = (): WebGLRenderTarget => new WebGLRenderTarget(COLS * CELL_W, ROWS * CELL_H, {
      minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: 4,
    });
    this.albedo = make();
    this.normals = make();
    const cells = assets.slice(0, COLS * ROWS).map((a) => new Vector4(a.radius * 1.03, -0.45, a.height + 0.55, 0));
    while (cells.length < 8) cells.push(new Vector4(1, 0, 1, 0));
    this.bake(renderer, env, assets, cells);

    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const data = instances.slice();
    for (let i = 0; i < data.length / 8; i++) data[i * 8 + 7] = kindOf(i);
    const buf = new InstancedInterleavedBuffer(data, 8, 1);
    g.setAttribute('iA', new InterleavedBufferAttribute(buf, 4, 0));
    g.setAttribute('iB', new InterleavedBufferAttribute(buf, 4, 4));
    g.instanceCount = data.length / 8;
    g.boundingSphere = new Sphere(new Vector3(), 1e5);
    this.material = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: DoubleSide, alphaToCoverage: true,
      uniforms: { ...env.uniforms, uAlbedo: { value: this.albedo.texture }, uNormals: { value: this.normals.texture }, uCells: { value: cells }, uNear: { value: [100, 114] } },
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 6;
    this.mesh.name = 'daleko-drvece';
  }

  setNear(from: number, to: number): void {
    const u = this.material.uniforms.uNear;
    if (u) u.value = [from, to];
  }

  private bake(renderer: WebGLRenderer, env: Environment, assets: readonly ModelAsset[], cells: readonly Vector4[]): void {
    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
    const material = new ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, side: DoubleSide, uniforms: { uMode: { value: 0 }, uNoise: env.uniforms.uNoise as IUniform } });
    const mesh = new Mesh<BufferGeometry, ShaderMaterial>(undefined, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const old = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), tone: renderer.toneMapping, auto: renderer.autoClear, shadow: renderer.shadowMap.enabled };
    renderer.toneMapping = NoToneMapping;
    renderer.autoClear = false;
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x000000, 0);
    [this.albedo, this.normals].forEach((rt, mode) => {
      const u = material.uniforms.uMode;
      if (u) u.value = mode;
      rt.viewport.set(0, 0, rt.width, rt.height);
      renderer.setRenderTarget(rt);
      renderer.clear();
      assets.slice(0, COLS * ROWS).forEach((a, k) => {
        const c = cells[k] as Vector4;
        mesh.geometry = a.hi ?? (a.lods[0] as BufferGeometry);
        camera.left = -c.x; camera.right = c.x; camera.bottom = c.y; camera.top = c.y + c.z;
        camera.position.set(0, 0, 30);
        camera.updateProjectionMatrix();
        rt.viewport.set((k % COLS) * CELL_W, Math.floor(k / COLS) * CELL_H, CELL_W, CELL_H);
        renderer.setRenderTarget(rt);
        renderer.render(scene, camera);
      });
    });
    renderer.setRenderTarget(old.target);
    renderer.setClearColor(old.color, old.alpha);
    renderer.toneMapping = old.tone;
    renderer.autoClear = old.auto;
    renderer.shadowMap.enabled = old.shadow;
    material.dispose();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.albedo.dispose();
    this.normals.dispose();
  }
}
