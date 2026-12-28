shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled, depth_draw_never, skip_vertex_transform;
// Nebo u beskonačnosti: kupola bez paralakse, gradijent po vrhu, oblaci iz jedne karte za sva vremena.

#include "common.gdshaderinc"

uniform sampler2D cloud_map : repeat_enable, filter_linear_mipmap;
uniform vec3 cloud_light = vec3(1.0);
uniform vec3 cloud_dark = vec3(0.4);
uniform float cover = 0.3;
uniform float moon = 0.0;
uniform float drift = 0.0;

varying vec3 dir;
varying vec3 base;

void vertex() {
	dir = VERTEX;
	base = sky_base(normalize(vec3(dir.x, max(dir.y, 0.015), dir.z)));
	VERTEX = mat3(VIEW_MATRIX) * dir;
	vec4 p = PROJECTION_MATRIX * vec4(VERTEX, 0.0);
	// Obrnuta dubina: 0 je najdalje, pa se nebo crta samo ondje gdje nema ničega.
	POSITION = vec4(p.xy, 0.0, p.w);
}

void fragment() {
	vec3 d = normalize(dir);
	vec3 c = base;
	float s = dot(d, sun_dir);
	float up = max(d.y, 0.0);
	if (moon > 0.0) {
		float disc = smoothstep(0.99972, 0.99980, s);
		c = mix(c, vec3(0.90, 0.92, 0.88), disc) + vec3(0.10, 0.14, 0.24) * pow(max(s, 0.0), 420.0);
	} else {
		c += sun_color * (smoothstep(0.99985, 0.99994, s) * 6.0 + 0.55 * pow(max(s, 0.0), 700.0));
	}
	// Azimut iz para arkustangensa ima šav; razina teksture zato ide ručno.
	vec2 uv = vec2(atan(d.x, -d.z) / 6.2831853 + drift, pow(asin(clamp(up, 0.0, 1.0)) / 1.5707963, 0.6667));
	vec2 cl = textureLod(cloud_map, uv, 0.0).rg;
	float lo = mix(0.70, 0.18, cover);
	float body = smoothstep(lo, lo + 0.20, cl.r) * smoothstep(0.02, 0.20, up) * 0.92;
	vec3 cc = mix(cloud_dark, cloud_light, 0.25 + 0.75 * cl.g) + glow * pow(max(s, 0.0), 6.0) * (1.0 - body) * 1.2;
	c = mix(c, cc, body);
	ALBEDO = tone(c);
}
