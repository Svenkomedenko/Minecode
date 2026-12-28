import {
  BufferAttribute, BufferGeometry, HalfFloatType, type IUniform, LinearFilter, Mesh, OrthographicCamera, Scene, ShaderMaterial, type Texture,
  Vector2, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { OUTPUT } from './glsl';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
vec3 tap(vec2 o) {
  vec3 c = min(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(12.0));
  if (uFirst < 0.5) return c;
  // Prag iznad bijelog snijega: zrače samo sunce, iskrice, led i svjetiljke.
  float l = max(max(c.r, c.g), c.b);
  return c * smoothstep(1.05, 1.9, l) / (1.0 + 0.25 * l);
}
void main() { gl_FragColor = vec4(0.25 * (tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, -1.0))), 1.0); }`;

const UP = /* glsl */`
uniform sampler2D tSrc, tBase; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 0.36;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0) * 1.2; c += texture2D(tSrc, vUv + o * uTexel).rgb * 0.16; }
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + c, 1.0);
}`;

const FINAL = /* glsl */`
uniform sampler2D tSrc, tBloom; uniform float uSpeed; varying vec2 vUv;
void main() {
  vec2 q = vUv - 0.5;
  float r2 = dot(q, q);
  vec3 c = texture2D(tSrc, vUv).rgb;
  if (uSpeed > 0.01) {
    // Blago radijalno zamućenje samo uz rubove; sredina pogleda ostaje oštra.
    vec2 d = q * smoothstep(0.10, 0.5, r2) * uSpeed * 0.035;
    c = 0.4 * c + 0.3 * texture2D(tSrc, vUv - d).rgb + 0.3 * texture2D(tSrc, vUv - d * 2.0).rgb;
  }
  c += texture2D(tBloom, vUv).rgb * 0.16;
  c *= 1.0 - 0.32 * r2;
  gl_FragColor = vec4(c, 1.0);
  ${OUTPUT}
}`;

const STEPS = 4;

/** Naknadna obrada za visoku kvalitetu: suzdržan sjaj, vinjeta i osjećaj brzine u jednom završnom prolazu. */
export class Post {
  private readonly target: WebGLRenderTarget;
  private readonly down: WebGLRenderTarget[] = [];
  private readonly up: WebGLRenderTarget[] = [];
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly mDown: ShaderMaterial;
  private readonly mUp: ShaderMaterial;
  private readonly mFinal: ShaderMaterial;

  constructor(private readonly renderer: WebGLRenderer) {
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
    const small = (): WebGLRenderTarget => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    for (let i = 0; i < STEPS; i++) { this.down.push(small()); this.up.push(small()); }
    const tex = (): IUniform<Texture | null> => ({ value: null });
    const make = (fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial => new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.mDown = make(DOWN, { tSrc: tex(), uTexel: { value: new Vector2() }, uFirst: { value: 1 } });
    this.mUp = make(UP, { tSrc: tex(), tBase: tex(), uTexel: { value: new Vector2() } });
    this.mFinal = make(FINAL, { tSrc: tex(), tBloom: tex(), uSpeed: { value: 0 } });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(g, this.mFinal);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  setSize(w: number, h: number): void {
    this.target.setSize(w, h);
    for (let i = 0; i < STEPS; i++) {
      const x = Math.max(2, w >> (i + 1)), y = Math.max(2, h >> (i + 1));
      this.down[i]?.setSize(x, y);
      this.up[i]?.setSize(x, y);
    }
  }

  begin(): void { this.renderer.setRenderTarget(this.target); }

  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null, src: WebGLRenderTarget, extra: string, value: Texture | number): void {
    const u = m.uniforms;
    if (u.tSrc) u.tSrc.value = src.texture;
    if (u.uTexel) (u.uTexel.value as Vector2).set(1 / src.width, 1 / src.height);
    const x = u[extra];
    if (x) x.value = value;
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  end(speed: number): void {
    const auto = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
    let src = this.target;
    for (let i = 0; i < STEPS; i++) {
      const d = this.down[i] as WebGLRenderTarget;
      this.pass(this.mDown, d, src, 'uFirst', i === 0 ? 1 : 0);
      src = d;
    }
    for (let i = STEPS - 2; i >= 0; i--) {
      const to = this.up[i] as WebGLRenderTarget;
      this.pass(this.mUp, to, src, 'tBase', (this.down[i] as WebGLRenderTarget).texture);
      src = to;
    }
    const u = this.mFinal.uniforms;
    if (u.uSpeed) u.uSpeed.value = speed;
    this.pass(this.mFinal, null, this.target, 'tBloom', src.texture);
    this.renderer.shadowMap.autoUpdate = auto;
  }

  dispose(): void {
    this.target.dispose();
    for (const t of this.down) t.dispose();
    for (const t of this.up) t.dispose();
    this.quad.geometry.dispose();
    for (const m of [this.mDown, this.mUp, this.mFinal]) m.dispose();
  }
}
