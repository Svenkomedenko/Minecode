/** Zajednički dijelovi sjenčara. Računanje je linearno; izlaz se vraća u sRGB korijenom. */

export const HEAD = /* glsl */ `
precision highp float;
precision highp int;
`;

/** Osnovno nebo: isti izraz boji kupolu i maglu, pa se daleki otoci stapaju bez ruba. */
export const SKY = /* glsl */ `
uniform vec3 uZenith, uHorizon, uDeep, uHalo, uSunDir, uVeilColor;
uniform float uVeil;
vec3 skyBase(vec3 d) {
  float h = d.y;
  vec3 c = h > 0.0 ? mix(uHorizon, uZenith, 1.0 - exp(-h * 3.4)) : mix(uHorizon, uDeep, 1.0 - exp(h * 4.0));
  float s = max(dot(d, uSunDir), 0.0);
  c += uHalo * (s * s * s * 0.3 + pow(s, 28.0) * 0.7) * exp(-abs(h) * 2.2);
  return mix(c, uVeilColor, uVeil);
}
`;

export const FOG = /* glsl */ `
uniform vec2 uFog;
vec3 withFog(vec3 c, vec3 rel) {
  float d = length(rel);
  return mix(c, skyBase(rel / max(d, 0.001)), smoothstep(uFog.x, uFog.y, d));
}
`;

/** Svjetlo: nebo u boji doba dana, izravno sunce ili mjesec samo na otvorenom, toplo svjetlo blokova. */
export const LIGHT = /* glsl */ `
uniform vec3 uSun, uAmbient, uBounce, uLightDir;
vec3 lightOf(vec3 n, float sky, float block) {
  float s = sky / 15.0;
  float open = smoothstep(0.72, 1.0, s);
  vec3 c = mix(uBounce, uAmbient, n.y * 0.5 + 0.5) * (s * s * 0.92 + s * 0.08);
  c += uSun * max(dot(n, uLightDir), 0.0) * open;
  float b = block / 15.0;
  c += vec3(1.9, 1.18, 0.62) * (b * b * 0.8 + b * 0.25 + b * b * b * b * b * 0.9);
  return c + vec3(0.017, 0.019, 0.028);
}
`;

export const OUTPUT = /* glsl */ `
vec4 toScreen(vec3 c, float a) {
  c = c * (1.0 + c * 0.12) / (1.0 + c * 0.22);
  return vec4(sqrt(max(c, 0.0)), a);
}
`;
