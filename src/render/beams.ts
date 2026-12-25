import {
  AdditiveBlending, BufferAttribute, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, RawShaderMaterial,
} from 'three';
import type { Vec3 } from '../shared';
import { HEAD } from './glsl';
import type { SharedUniforms } from './uniforms';

const MAX_BEAMS = 64;
const HEIGHT = 190;

const VERTEX = /* glsl */ `${HEAD}
in vec3 position;
in vec3 aFoot;
uniform mat4 projectionMatrix, viewMatrix;
uniform vec3 cameraPosition;
out vec2 vP;
out float vDist;
void main() {
  vec3 foot = aFoot;
  vec2 away = cameraPosition.xz - foot.xz;
  float d = max(length(away), 0.001);
  // Ploha se okreće samo oko okomice; daleki stup dobiva najmanju širinu da ne titra.
  vec2 side = vec2(away.y, -away.x) / d;
  float w = max(1.5, d * 0.013);
  vP = vec2(position.x, position.y);
  vDist = d;
  vec3 p = foot + vec3(side.x * position.x * w, position.y * ${HEIGHT.toFixed(1)}, side.y * position.x * w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const FRAGMENT = /* glsl */ `${HEAD}
uniform sampler2D uNoise;
uniform float uTime, uStars, uVeil;
in vec2 vP;
in float vDist;
out vec4 outColor;
void main() {
  float x = abs(vP.x);
  float core = smoothstep(0.16, 0.0, x), halo = pow(max(1.0 - x, 0.0), 2.6);
  // Dvije niti svjetla obavijaju stup dok se penju.
  float climb = vP.y * ${HEIGHT.toFixed(1)} * 0.55 - uTime * 2.2;
  float ribbon = smoothstep(0.13, 0.0, abs(vP.x - sin(climb) * 0.42)) + smoothstep(0.13, 0.0, abs(vP.x + sin(climb) * 0.42));
  float grain = 0.75 + 0.5 * texture(uNoise, vec2(vP.x * 0.2, vP.y * 5.0 - uTime * 0.12)).r;
  float fade = pow(1.0 - vP.y, 1.6) * smoothstep(0.0, 0.004, vP.y);
  float strength = mix(0.42, 0.85, uStars) * (1.0 - uVeil) * smoothstep(0.4, 5.0, vDist);
  vec3 c = vec3(1.0, 0.86, 0.55) * (core * 0.9 + halo * 0.3) + vec3(0.3, 0.95, 0.78) * ribbon * 0.32 * smoothstep(90.0, 30.0, vDist);
  outColor = vec4(c * grain * fade * strength, 1.0);
}
`;

/** Svjetlosni stupovi upaljenih svjetionika, vidljivi i izvan dometa magle kao orijentir. */
export class Beams {
  readonly mesh: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  private readonly feet = new InstancedBufferAttribute(new Float32Array(MAX_BEAMS * 3), 3).setUsage(DynamicDrawUsage);

  constructor(shared: SharedUniforms) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aFoot', this.feet);
    this.mesh = new Mesh(g, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: shared.record(),
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    }));
    this.mesh.material.forceSinglePass = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 25;
  }

  update(lit: readonly Vec3[]): void {
    const n = Math.min(MAX_BEAMS, lit.length);
    this.mesh.visible = n > 0;
    this.mesh.geometry.instanceCount = n;
    for (let i = 0; i < n; i++) {
      const p = lit[i]!;
      const x = Math.floor(p.x) + 0.5, y = Math.floor(p.y) + 1, z = Math.floor(p.z) + 0.5;
      if (this.feet.getX(i) === x && this.feet.getY(i) === y && this.feet.getZ(i) === z) continue;
      this.feet.setXYZ(i, x, y, z);
      this.feet.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
