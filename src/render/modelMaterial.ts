import { GLSL3, Matrix4, RawShaderMaterial, Vector2, type IUniform } from 'three';
import { FOG, HEAD, LIGHT, OUTPUT, SKY } from './glsl';
import { MAX_BONES } from './modelBuilder';
import type { SharedUniforms } from './uniforms';

const VERTEX = /* glsl */ `${HEAD}
in vec3 position, normal;
in vec4 aColor;
in vec2 aMeta;
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
uniform vec3 cameraPosition;
uniform mat4 uBones[${MAX_BONES}];
out vec3 vRel, vNormal;
out vec4 vColor;
out float vGlow;
void main() {
  mat4 m = modelMatrix * uBones[int(aMeta.x + 0.5)];
  vec4 w = m * vec4(position, 1.0);
  vRel = w.xyz - cameraPosition;
  vNormal = mat3(m) * normal;
  vColor = aColor;
  vGlow = aMeta.y / 255.0;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAGMENT = /* glsl */ `${HEAD}
${SKY}${FOG}${LIGHT}${OUTPUT}
uniform vec2 uLocalLight;
uniform float uFlash, uCharge, uFade;
in vec3 vRel, vNormal;
in vec4 vColor;
in float vGlow;
out vec4 outColor;
void main() {
  vec3 base = vColor.rgb * vColor.rgb;
  vec3 n = normalize(vNormal);
  vec3 c = base * lightOf(n, uLocalLight.x, uLocalLight.y);
  // Obrub u boji neba odvaja biće od pozadine i u mraku.
  float rim = pow(1.0 - abs(dot(n, normalize(vRel))), 3.0);
  c += uAmbient * rim * 0.16 * (uLocalLight.x / 15.0);
  c += base * vGlow * (1.1 + uCharge * 1.6);
  c = mix(c, vec3(1.0, 0.42, 0.3), uFlash);
#ifndef HELD
  c = withFog(c, vRel);
#endif
  outColor = toScreen(c, vColor.a * uFade);
}
`;

export interface ModelUniforms {
  bones: Matrix4[];
  light: Vector2;
  flash: IUniform<number>;
  charge: IUniform<number>;
  fade: IUniform<number>;
}

/** Materijal jednog modela; svi dijele isti prevedeni program. */
export class ModelMaterial extends RawShaderMaterial {
  readonly state: ModelUniforms;

  constructor(shared: SharedUniforms, o: { transparent?: boolean; held?: boolean } = {}, extra: Record<string, IUniform> = {}) {
    const state: ModelUniforms = {
      bones: Array.from({ length: MAX_BONES }, () => new Matrix4()),
      light: new Vector2(15, 0),
      flash: { value: 0 },
      charge: { value: 0 },
      fade: { value: 1 },
    };
    super({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: o.transparent ?? false,
      depthWrite: !(o.transparent ?? false),
      defines: o.held ? { HELD: 1 } : {},
      uniforms: {
        ...shared.record(), uBones: { value: state.bones }, uLocalLight: { value: state.light },
        uFlash: state.flash, uCharge: state.charge, uFade: state.fade, ...extra,
      },
    });
    this.state = state;
  }
}
