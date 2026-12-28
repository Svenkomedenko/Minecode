import { ShaderChunk } from 'three';

/**
 * Tonska krivulja: linearna do 0,62, zatim meko rame. Snijeg na suncu tako ostaje bijel s vidljivim
 * reljefom, a sjene zadržavaju pravu plavu, što ACES i AgX na bijelim plohama gube.
 */
export function installToneMapping(): void {
  const stub = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(stub, /* glsl */`
vec3 CustomToneMapping( vec3 color ) {
  color = max( color * toneMappingExposure, vec3( 0.0 ) );
  vec3 over = max( color - 0.62, vec3( 0.0 ) );
  vec3 mapped = min( color, vec3( 0.62 ) ) + 0.38 * ( 1.0 - exp( - over / 0.38 ) );
  float peak = max( max( mapped.r, mapped.g ), mapped.b );
  float grey = dot( mapped, vec3( 0.2126, 0.7152, 0.0722 ) );
  return mix( vec3( grey ), mapped, 1.06 - 0.12 * smoothstep( 0.9, 1.0, peak ) );
}`);
}

/** Uniformi i funkcije neba i magle koje koriste svi vlastiti materijali. */
export const COMMON = /* glsl */`
#define WORLD 3072.0
uniform float uTime, uPixel, uGlowPower, uCloudCover, uCloudShadow, uFlood, uFresh, uWindows, uShadeMix, uShadowOn, uShadowTexel;
uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uZenith, uHorizon, uGlow, uExtinction;
uniform vec4 uFog;
uniform vec2 uWind, uCloudOffset;

float sat(float x) { return clamp(x, 0.0, 1.0); }

vec3 skyBase(vec3 d) {
  float up = max(d.y, 0.0);
  float t = 1.0 - pow(1.0 - min(up, 1.0), 3.2);
  vec3 c = mix(uHorizon, uZenith, t);
  float s = max(dot(d, uSunDir), 0.0);
  // Sjaj se razlijeva uz obzor, gdje svjetlo prolazi kroz najviše zraka.
  float band = exp(-up * 5.0);
  float g = pow(s, uGlowPower) * (0.45 + 0.55 * band) + 0.22 * band * pow(s, 1.5);
  // Sjaj dijelom zamjenjuje plavu umjesto da se samo zbraja, inače nebo oko sunca poljubičasti.
  return c * (1.0 - 0.55 * min(g, 1.0) * min(max(uGlow.r, uGlow.b) * 2.0, 1.0)) + uGlow * g;
}

/** Optička debljina magle između oka i točke. */
float fogDepth(vec3 wp) {
  vec3 v = wp - cameraPosition;
  float dist = length(v);
  float a = exp(-max(cameraPosition.y - uFog.z, -40.0) / uFog.w);
  float b = exp(-max(wp.y - uFog.z, -40.0) / uFog.w);
  float dy = v.y / uFog.w;
  float mean = abs(dy) < 0.01 ? 0.5 * (a + b) : (a - b) / dy;
  return dist * (uFog.x + uFog.y * max(mean, 0.0));
}

vec3 applyFog(vec3 c, vec3 wp) {
  vec3 d = normalize(wp - cameraPosition);
  d.y = clamp(d.y, 0.0, 1.0) * 0.6 + 0.015;
  return mix(skyBase(normalize(d)), c, exp(-uExtinction * fogDepth(wp)));
}
`;

export const LIGHTING = /* glsl */`
uniform sampler2D uShadeA, uShadeB, uAuxMap, uNoise;
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;

vec2 mapUv(vec2 xz) { return (((xz + WORLD * 0.5) / 3.0) + 0.5) / 1025.0; }

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/** Osunčanost 0..1: daleke sjene planine i krošanja iz izračunate karte, bliske iz karte sjena. */
float sunLit(vec3 wp, vec3 n, float above) {
  vec2 uv = mapUv(wp.xz);
  vec2 s = mix(texture2D(uShadeA, uv).rg, texture2D(uShadeB, uv).rg, uShadeMix) - above;
  float lit = 1.0 - smoothstep(-1.2, 1.4, s.x);
  float canopy = 0.82 * smoothstep(-0.3, 1.6, s.y);
  float near = 0.0;
  if (uShadowOn > 0.5) {
    vec3 c = (uShadowMatrix * vec4(wp + n * 0.06, 1.0)).xyz;
    vec2 e = abs(c.xy - 0.5) * 2.0;
    near = (1.0 - smoothstep(0.82, 0.98, max(e.x, e.y))) * step(c.z, 1.0);
    if (near > 0.0) {
      float a = ign(gl_FragCoord.xy) * 6.2831853;
      vec2 r = vec2(cos(a), sin(a)) * uShadowTexel * 1.7;
      float z = c.z - 0.0006;
      float m = texture(uShadowMap, vec3(c.xy + r, z)) + texture(uShadowMap, vec3(c.xy - r, z))
        + texture(uShadowMap, vec3(c.xy + vec2(-r.y, r.x) * 0.55, z)) + texture(uShadowMap, vec3(c.xy + vec2(r.y, -r.x) * 0.55, z));
      lit *= mix(1.0, m * 0.25, near);
    }
  }
  lit *= 1.0 - canopy * (1.0 - near);
  if (uCloudShadow > 0.0) {
    float cl = texture2D(uNoise, (wp.xz + uCloudOffset * 3.0) / 2300.0).b;
    lit *= 1.0 - uCloudShadow * smoothstep(0.52, 0.66, cl);
  }
  return lit;
}

/** Snop reflektora ispečen u kartu: jačina i vodoravni smjer. */
vec3 floodLight(vec4 aux, vec3 n, float above) {
  if (uFlood <= 0.0) return vec3(0.0);
  vec2 dir = aux.gb * 2.0 - 1.0;
  float i = aux.r * aux.r * 1.7 * uFlood * exp(-max(above - 6.0, 0.0) * 0.2);
  vec3 l = normalize(vec3(dir.x * 1.4, 0.55, dir.y * 1.4));
  return vec3(1.0, 0.93, 0.80) * i * sat((dot(n, l) + 0.25) / 1.25);
}
`;

/** Izgled snijega. Koriste ga teren i tragovi, pa se trag stapa s podlogom na kojoj leži. */
export const SNOW = /* glsl */`
uniform sampler2D uNormalMap, uMaskMap, uOldTracks;
uniform highp sampler2D uLateralMap;

struct Surface { vec3 n; vec3 albedo; float gloss; float ao; float rock; float sparkle; float groomed; };

uvec2 pcg(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  return v ^ (v >> 16u);
}

/** Bočni pomak od osi staze i njegov smjer; na granici dviju staza vraća false da se brazde ne iskrive. */
bool lateralAt(vec2 xz, out float lat, out vec2 dir) {
  vec2 t = clamp((xz + WORLD * 0.5) / 3.0, vec2(0.0), vec2(1023.99));
  ivec2 i = ivec2(t);
  vec2 f = t - vec2(i);
  float a = texelFetch(uLateralMap, i, 0).r, b = texelFetch(uLateralMap, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uLateralMap, i + ivec2(0, 1), 0).r, d = texelFetch(uLateralMap, i + ivec2(1, 1), 0).r;
  lat = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  dir = vec2(mix(b - a, d - c, f.y), mix(c - a, d - b, f.x)) / 3.0;
  float l = length(dir);
  dir /= max(l, 1e-3);
  return l > 0.6 && l < 1.5;
}

vec3 noiseGrad(vec2 uv) { vec3 s = texture2D(uNoise, uv).rgb; return vec3(s.rg * 2.0 - 1.0, s.b); }

vec3 rockColor(vec3 wp, float dist, out vec3 bump, out float relief) {
  // Tri mjerila bez zajedničkog višekratnika; sitna nestaju s udaljenošću da se ponavljanje ne vidi.
  vec2 side = vec2(wp.x * 0.81 + wp.z * 0.59, wp.y);
  vec4 r0 = texture2D(uNoise, vec2(side.x + side.y * 0.4, side.y - side.x * 0.2) / 83.0);
  vec4 r1 = texture2D(uNoise, vec2(side.x - side.y * 0.7, side.y * 1.9) / 29.0);
  vec4 r2 = texture2D(uNoise, side / vec2(6.7, 4.1));
  vec4 r3 = texture2D(uNoise, side / 1.7 + 0.3);
  float f2 = exp(-dist / 130.0), f3 = exp(-dist / 32.0);
  vec2 g = (r0.rg - 0.5) * 1.1 + (r1.rg - 0.5) * 1.5 + (r2.rg - 0.5) * 1.6 * f2 + (r3.rg - 0.5) * 1.2 * f3;
  bump = vec3(g.x, g.y * 0.8, g.x * 0.6 - g.y * 0.5);
  float h = r1.b * 0.45 + r0.b * 0.2 + mix(0.5, r2.b, f2) * 0.25 + mix(0.5, r3.b, f3) * 0.10;
  // Slojevi stijene, blago nagnuti
  float bed = 0.5 + 0.5 * sin((wp.y + side.x * 0.22) * 1.15 + r1.b * 9.0 + r0.b * 7.0);
  relief = h + (bed - 0.5) * 0.16;
  vec3 c = mix(vec3(0.115, 0.112, 0.118), vec3(0.30, 0.275, 0.25), smoothstep(0.32, 0.66, relief));
  return c * mix(0.5, 1.1, smoothstep(0.30, 0.46, relief));
}

Surface snowSurface(vec3 wp, vec3 v, float dist) {
  Surface s;
  vec4 nt = texture2D(uNormalMap, (((wp.xz + WORLD * 0.5) / 1.5) + 0.5) / 2049.0);
  vec3 n;
  n.xz = nt.rg * 2.0 - 1.0;
  n.y = sqrt(max(0.02, 1.0 - dot(n.xz, n.xz)));
  float steep = n.y;
  vec4 m = texture2D(uMaskMap, mapUv(wp.xz));
  float sdf = (m.r * 255.0 - 128.0) * 0.25;
  vec3 wide = noiseGrad(wp.xz / 41.0);
  vec3 mid = noiseGrad(wp.xz / 6.3);
  float groomed = smoothstep(-0.35, 0.45, sdf + (mid.z - 0.5) * 0.9);
  vec3 fine = noiseGrad(wp.xz / 0.83);
  float ice = m.g < 0.02 ? 0.0 : smoothstep(0.30, 0.80, m.g + (wide.z - 0.5) * 0.7 + (mid.z - 0.5) * 0.7) * smoothstep(0.20, 0.50, mid.z * 0.45 + fine.z * 0.55);
  float near = exp(-dist / 38.0);
  float ao = nt.b;
  float powder = 1.0 - groomed;
  vec3 albedo = vec3(0.915, 0.935, 0.965);
  vec2 bump = vec2(0.0);

  // Uređena staza
  if (groomed > 0.0) {
    float lat; vec2 dir;
    if (lateralAt(wp.xz, lat, dir)) {
      float worn = smoothstep(0.46, 0.68, wide.z * 0.55 + mid.z * 0.45);
      float keep = (1.0 - ice) * (1.0 - 0.85 * uFresh);
      float u = lat / 0.105;
      float fw = fwidth(u);
      float fade = 1.0 - smoothstep(0.16, 0.5, fw);
      float ph = u * 6.2831853;
      float amp = keep * (1.0 - 0.78 * worn) * groomed * (0.62 + 0.62 * texture2D(uNoise, vec2(floor(u) * 0.173, dot(wp.xz, vec2(-dir.y, dir.x)) / 60.0)).b);
      // Vršci grebena su zaobljeni, žljebovi uži: osnovni val i drugi harmonik.
      bump += dir * (cos(ph) + 0.35 * cos(ph * 2.0)) * 0.30 * amp * fade;
      float groove = 0.5 - 0.5 * sin(ph);
      albedo *= 1.0 - vec3(0.17, 0.13, 0.08) * amp * mix(0.42, groove * groove, fade);
      // Pruge uz stazu ostaju vidljive i kad se pojedini žljeb više ne razlučuje.
      float streak = texture2D(uNoise, vec2(lat / 6.7, 0.37)).b + 0.5 * texture2D(uNoise, vec2(lat / 1.9, 0.71)).b;
      albedo *= 1.0 + (streak - 0.76) * 0.13 * keep * groomed;
      float pass = lat / 5.2;
      float cell = floor(pass);
      float e = (abs(fract(pass) - 0.5) - 0.5) * 5.2;
      float seam = exp(-e * e / 0.018);
      float seamFade = 1.0 - smoothstep(0.1, 0.5, fwidth(lat));
      bump += dir * e * seam * 5.0 * keep * seamFade * groomed;
      albedo *= 1.0 + (mod(cell, 2.0) - 0.5) * 0.028 * keep * groomed;
      // Nasip na rubu staze koji ostavlja daska ratraka
      float edge = sdf + 0.35 + (wide.z - 0.5) * 1.6;
      bump += sign(lat) * dir * 0.42 * (edge / 0.5) * exp(-edge * edge / 0.5);
    }
    // Tragovi drugih skijaša
    vec4 old = texture2D(uOldTracks, wp.xz / 24.0);
    float busy = groomed * (1.0 - uFresh) * smoothstep(0.30, 0.62, wide.z + 0.12) * (1.0 - 0.6 * ice);
    bump += (old.rg * 2.0 - 1.0) * 0.85 * busy;
    albedo *= 1.0 - (1.0 - old.b) * 0.30 * busy;
    bump += mid.xy * 0.05 * groomed;
  }

  // Netaknut i pršić
  if (powder > 0.0 || uFresh > 0.0) {
    float soft = max(powder, uFresh * 0.45);
    bump += (wide.xy * 0.34 + mid.xy * 0.22) * soft * (0.45 + 0.55 * steep);
    vec2 w = normalize(uWind + vec2(0.01));
    vec2 q = vec2(dot(wp.xz, w), dot(wp.xz, vec2(-w.y, w.x)));
    vec3 rip = noiseGrad(q / vec2(2.1, 5.2) + mid.xy * 0.03);
    float open = (1.0 - m.a) * smoothstep(0.40, 0.65, wide.z);
    bump += (w * rip.x + vec2(-w.y, w.x) * rip.y * 0.4) * 0.34 * open * soft;
    albedo *= 1.0 - 0.10 * soft * (1.0 - smoothstep(0.25, 0.55, mid.z)) * (0.4 + 0.6 * m.a);
  }

  // Sitno zrno
  vec3 grain = noiseGrad(wp.xz / 0.19);
  bump += (fine.xy * 0.17 + grain.xy * 0.13) * (1.0 - 0.8 * ice) * mix(0.75, 1.0, powder) * (0.35 + 0.65 * near);

  albedo = mix(albedo, vec3(0.69, 0.79, 0.88) * (0.88 + 0.24 * mid.z), ice * 0.72);
  bump *= 1.0 - 0.72 * ice;
  n = normalize(vec3(n.x + bump.x * steep, n.y, n.z + bump.y * steep));

  // Stijena probija gdje je strmo; na policama ostaje snijeg.
  float rock = smoothstep(0.42, 0.60, m.b + (mid.z - 0.5) * 0.55 + (wide.z - 0.5) * 0.35 + (0.72 - steep) * 1.3) * (1.0 - groomed) * step(0.02, m.b + (0.8 - steep));
  if (rock > 0.0) {
    vec3 rb;
    float relief;
    vec3 rc = rockColor(wp, dist, rb, relief);
    vec3 rn = normalize(n + rb);
    float ledge = smoothstep(0.66, 0.84, rn.y + (fine.z - 0.5) * 0.2 + (0.5 - relief) * 0.55);
    rock *= 1.0 - ledge;
    albedo = mix(albedo, rc, rock);
    n = normalize(mix(n, rn, rock));
  }
  s.n = n; s.albedo = albedo; s.gloss = ice * (1.0 - rock); s.ao = ao; s.rock = rock;
  s.sparkle = (1.0 - rock) * (1.0 - 0.8 * ice); s.groomed = groomed;
  return s;
}

/** Iskrice vezane za točke u svijetu; veličina ćelije prati piksel pa ne trepere s udaljenošću. */
float glitter(vec3 wp, vec3 n, vec3 h, float dist) {
  float size = max(dist * uPixel * 3.4, 0.0045);
  float lod = log2(size / 0.0045);
  float base = floor(lod);
  float mixL = lod - base;
  float sum = 0.0;
  for (int k = 0; k < 2; k++) {
    float cell = 0.0045 * exp2(base + float(k));
    vec2 q = wp.xz / cell;
    vec2 id = floor(q);
    uvec2 r = pcg(uvec2(ivec2(id) + 200000 + (k + int(base)) * 131));
    vec4 rnd = vec4(r & 0xffffu, r >> 16u) / 65535.0;
    vec2 o = q - id - 0.5 - (rnd.xy - 0.5) * 0.6;
    float spot = 1.0 - smoothstep(0.05, 0.2, dot(o, o) * 4.0);
    float a = rnd.z * 6.2831853;
    vec3 f = normalize(n + vec3(cos(a), 0.0, sin(a)) * rnd.w * 0.85);
    float hit = pow(max(dot(f, h), 0.0), 900.0);
    sum += spot * hit * (k == 0 ? 1.0 - mixL : mixL);
  }
  return sum;
}

vec3 shadeSnow(Surface s, vec3 wp, vec3 v, float dist, float above) {
  vec4 aux = texture2D(uAuxMap, mapUv(wp.xz));
  float lit = sunLit(wp, s.n, above);
  float ndl = dot(s.n, uSunDir);
  float snow = 1.0 - s.rock;
  // Svjetlo ulazi u snijeg i izlazi malo dalje: prijelaz u sjenu je mekan i hladan.
  float wrap = 0.22 * snow;
  float dif = sat((ndl + wrap) / (1.0 + wrap));
  vec3 term = mix(vec3(1.0), mix(vec3(0.62, 0.80, 1.0), vec3(1.0), smoothstep(0.0, 0.45, dif)), snow);
  vec3 sun = uSunColor * lit;
  float ao = s.ao * aux.a;
  vec3 amb = mix(uAmbGround, uAmbSky, s.n.y * 0.5 + 0.5) * ao;
  // Obasjani snijeg oko točke vraća toplo svjetlo u sjene.
  amb += uSunColor * 0.045 * ao;
  vec3 c = s.albedo * (sun * dif * term + amb);
  c += s.albedo * floodLight(aux, s.n, above);

  vec3 h = normalize(uSunDir + v);
  float ndh = max(dot(s.n, h), 0.0);
  float ndv = max(dot(s.n, v), 0.02);
  float fres = pow(1.0 - ndv, 5.0);
  // Snijeg pod malim kutom prema suncu svijetli jače (raspršenje unaprijed).
  float fwd = pow(max(dot(-v, uSunDir), 0.0), 6.0);
  c += sun * snow * (1.0 - s.gloss) * (0.10 * pow(ndh, 14.0) + 0.30 * fwd * fres * sat(ndl * 3.0));
  if (s.gloss > 0.01) {
    float g = s.gloss * snow;
    c += sun * g * (pow(ndh, 220.0) * 2.4 + pow(ndh, 36.0) * 0.28) * sat(ndl * 4.0);
    vec3 r = reflect(-v, s.n);
    r.y = abs(r.y);
    c = mix(c, skyBase(r), g * (0.05 + 0.75 * fres) * ao);
  }
#if QUALITY > 0
  if (s.sparkle > 0.01 && dist < 90.0) {
    float sp = glitter(wp, s.n, h, dist) * s.sparkle * (1.0 - smoothstep(45.0, 90.0, dist));
    c += sp * uSunColor * lit * 9.0 * sat(ndl * 5.0);
  }
#endif
  return c;
}
`;

export const OUTPUT = /* glsl */`
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
