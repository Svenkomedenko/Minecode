shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, skip_vertex_transform;
// Teren kao ugniježđeni prstenovi oko igrača: visina je isti kubni B-spline kao u fizici, bez računanja na CPU-u.

#include "common.gdshaderinc"
#include "light.gdshaderinc"
#include "snow.gdshaderinc"

uniform highp sampler2D height_map : repeat_disable, filter_nearest;
// int16 u cm kao dva bajta: takav oblik čita svaki GPU, a podaci se preslikavaju bez pretvorbe.
uniform sampler2D lateral_map : repeat_disable, filter_nearest;
uniform vec2 centre;
uniform float finest = 0.375;
uniform vec4 mogul_a[4];
uniform vec4 mogul_b[4];
uniform int moguls = 0;

varying vec3 wp;
varying vec3 nrm;
varying vec4 cord;
varying vec3 trans;
varying vec3 scatter;

float ctrl(ivec2 i) { return texelFetch(height_map, clamp(i, ivec2(0), ivec2(1024)), 0).r; }

vec4 w3(float t) {
	float t2 = t * t;
	float t3 = t2 * t;
	return vec4(1.0 - 3.0 * t + 3.0 * t2 - t3, 3.0 * t3 - 6.0 * t2 + 4.0, 3.0 * (t + t2 - t3) + 1.0, t3) / 6.0;
}
vec4 d3(float t) {
	float t2 = t * t;
	return vec4(-(1.0 - 2.0 * t + t2), 3.0 * t2 - 4.0 * t, 1.0 + 2.0 * t - 3.0 * t2, t2) * 0.5;
}

// (dh/dx, h, dh/dz)
vec3 surface(vec2 xz) {
	vec2 q = clamp((xz + 1536.0) / 3.0, vec2(0.0), vec2(1023.999));
	ivec2 i = ivec2(q);
	vec2 f = q - vec2(i);
	vec4 u = w3(f.x);
	vec4 v = w3(f.y);
	vec4 du = d3(f.x);
	vec4 h;
	vec4 s;
	for (int j = 0; j < 4; j++) {
		vec4 r = vec4(ctrl(i + ivec2(-1, j - 1)), ctrl(i + ivec2(0, j - 1)), ctrl(i + ivec2(1, j - 1)), ctrl(i + ivec2(2, j - 1)));
		h[j] = dot(r, u);
		s[j] = dot(r, du);
	}
	vec3 o = vec3(dot(s, v) / 3.0, dot(h, v), dot(h, d3(f.y)) / 3.0);
	for (int k = 0; k < moguls; k++) {
		// a: x, z, rx, rz; b: cos, sin, amp, 2pi/lambda
		vec2 d = xz - mogul_a[k].xy;
		vec4 m = mogul_b[k];
		vec2 l = vec2(d.x * m.x - d.y * m.y, d.x * m.y + d.y * m.x);
		vec2 e = l / mogul_a[k].zw;
		float t = clamp(2.5 * (1.0 - dot(e, e)), 0.0, 1.0);
		if (t > 0.0) {
			float g = t * t * (3.0 - 2.0 * t) * m.z;
			vec2 sn = sin(l * m.w);
			vec2 cs = cos(l * m.w);
			vec2 dl = vec2(cs.x * sn.y, sn.x * cs.y) * g * m.w;
			o += vec3(dl.x * m.x + dl.y * m.y, g * sn.x * sn.y, -dl.x * m.y + dl.y * m.x);
		}
	}
	return o;
}

float lat(ivec2 i) {
	vec2 t = floor(texelFetch(lateral_map, clamp(i, ivec2(0), ivec2(1024)), 0).rg * 255.0 + 0.5);
	float v = t.x + t.y * 256.0;
	return (v > 32767.0 ? v - 65536.0 : v) * 0.01;
}

vec4 lateral(vec2 xz) {
	vec2 q = clamp((xz + 1536.0) / 3.0, vec2(0.0), vec2(1023.999));
	ivec2 i = ivec2(q);
	vec2 f = q - vec2(i);
	float a = lat(i);
	float b = lat(i + ivec2(1, 0));
	float c = lat(i + ivec2(0, 1));
	float d = lat(i + ivec2(1, 1));
	vec2 g = vec2(mix(b - a, d - c, f.y), mix(c - a, d - b, f.x)) / 3.0;
	float l = length(g);
	// Na granici dviju staza pomak skače; ondje brazde nestaju umjesto da se iskrive.
	return vec4(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), g / max(l, 1e-3), smoothstep(0.55, 0.8, l) * (1.0 - smoothstep(1.25, 1.5, l)));
}

void vertex() {
	float cell = MODEL_MATRIX[0][0];
	vec2 id = VERTEX.xz;
	vec2 p = floor(centre / (2.0 * cell) + 0.5) * 2.0 * cell + id * cell;
	if (cell > finest * 1.5) {
		// Prsten zadire jednu ćeliju pod finiji; ti se vrhovi navuku na njegov rub pa nema ni pukotine ni preklapanja.
		vec2 c = floor(centre / cell + 0.5) * cell;
		vec2 q = p - c;
		vec2 a = abs(q);
		float m = max(a.x, a.y);
		float lim = 32.0 * cell;
		if (m < lim) {
			if (a.x > m - 0.01) { q.x = sign(q.x) * lim; }
			if (a.y > m - 0.01) { q.y = sign(q.y) * lim; }
			p = c + q;
		}
	}
	vec2 away = abs(p - centre) / cell;
	float morph = clamp((max(away.x, away.y) - 44.0) / 16.0, 0.0, 1.0);
	p -= mod(id, 2.0) * cell * morph;
	p = clamp(p, vec2(-1536.0), vec2(1536.0));
	vec3 s = surface(p);
	wp = vec3(p.x, s.y, p.y);
	nrm = normalize(vec3(-s.x, 1.0, -s.z));
	cord = cell < 25.0 ? lateral(p) : vec4(0.0);
	vec3 ft;
	vec3 fs;
	fog_at(wp, CAMERA_POSITION_WORLD, ft, fs);
	trans = ft;
	scatter = fs;
	VERTEX = (VIEW_MATRIX * vec4(wp, 1.0)).xyz;
}

void fragment() {
	vec3 c = shade_snow(wp, normalize(nrm), CAMERA_POSITION_WORLD, cord, max(length(VERTEX), 0.05), -1.0);
	ALBEDO = tone(c * trans + scatter);
}
