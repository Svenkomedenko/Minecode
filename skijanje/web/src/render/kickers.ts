import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from 'three';
import type { IMountain } from '../shared/contracts';
import type { Environment } from './environment';
import { COMMON, LIGHTING, OUTPUT, SNOW } from './glsl';

const VERT = /* glsl */`
varying vec3 vWp, vN;
void main() { vWp = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */`
${COMMON}
${LIGHTING}
${SNOW}
varying vec3 vWp, vN;
void main() {
  vec3 v = cameraPosition - vWp;
  float dist = length(v);
  v /= dist;
  Surface s = snowSurface(vWp, v, dist);
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float side = smoothstep(0.75, 0.45, n.y);
  vec3 base = texture2D(uNormalMap, (((vWp.xz + 1536.0) / 1.5) + 0.5) / 2049.0).rgb * 2.0 - 1.0;
  // Zaglađen snijeg s tragom lopate na bokovima.
  s.n = normalize(n + (s.n - vec3(base.x, sqrt(max(0.05, 1.0 - dot(base.xy, base.xy))), base.y)) * 0.5);
  s.albedo = mix(s.albedo, vec3(0.86, 0.90, 0.95), 0.5 + 0.3 * side);
  vec3 c = shadeSnow(s, vWp, v, dist, 0.0);
  gl_FragColor = vec4(applyFog(c, vWp), 1.0);
  ${OUTPUT}
}`;

const STEP = 0.4;

/** Skakaonice: tijelo između terena i visine koju koristi fizika (`height`), s okomitim čelom i bokovima. */
export class Kickers {
  readonly mesh: Mesh;

  constructor(env: Environment, m: IMountain, quality: number) {
    const pos: number[] = [], idx: number[] = [];
    for (const k of m.data.kickers) {
      const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading), rx = -fz, rz = fx;
      const nu = Math.ceil((k.length + 1) / STEP), nv = Math.ceil((k.width + 1) / STEP);
      // Rubovi mreže padaju točno na rub tijela, a visina se uzima tik iznutra.
      const at = (i: number, j: number): [number, number, number, number] => {
        const u = -k.length + (i / nu) * k.length, w = (j / nv - 0.5) * k.width;
        const ui = Math.min(u, -0.02), wi = Math.max(-k.width / 2 + 0.02, Math.min(k.width / 2 - 0.02, w));
        const x = k.x + fx * u + rx * w, z = k.z + fz * u + rz * w;
        return [x, m.height(k.x + fx * ui + rx * wi, k.z + fz * ui + rz * wi), z, m.terrainHeight(x, z) - 0.15];
      };
      const quad = (a: number[], b: number[], c: number[], d: number[]): void => {
        const o = pos.length / 3;
        pos.push(...a, ...b, ...c, ...d);
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      };
      const p = (i: number, j: number, floor: boolean): number[] => { const q = at(i, j); return [q[0], floor ? q[3] : q[1] + 0.005, q[2]]; };
      const base = pos.length / 3;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) pos.push(...p(i, j, false));
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const o = base + i * (nv + 1) + j;
          idx.push(o, o + 1, o + nv + 2, o, o + nv + 2, o + nv + 1);
        }
      }
      for (let i = 0; i < nu; i++) for (const j of [0, nv]) quad(p(i, j, false), p(i + 1, j, false), p(i + 1, j, true), p(i, j, true));
      for (let j = 0; j < nv; j++) quad(p(nu, j, false), p(nu, j + 1, false), p(nu, j + 1, true), p(nu, j, true));
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...env.uniforms }, defines: { QUALITY: quality }, side: DoubleSide }));
    this.mesh.castShadow = true;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = 'skakaonice';
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as ShaderMaterial).dispose(); }
}
