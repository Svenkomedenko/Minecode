shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled, depth_draw_never, blend_mix, skip_vertex_transform;
// Trag skije. Primjerak MultiMesha je jedan odsječak, a njegova matrica nosi krajeve, a ne transformaciju:
// stupci (x0, x1, ax0), (z0, z1, az0), (y0, y1, ax1), (s0, s1, az1); custom (klizanje0, dubina0, klizanje1, dubina1).

#include "common.gdshaderinc"
#include "light.gdshaderinc"

uniform sampler2D detail_map : repeat_enable, filter_linear_mipmap;

varying vec3 wp;
varying vec4 info;
varying vec2 across;
varying vec3 trans;
varying vec3 scatter;

void vertex() {
	mat4 m = MODEL_MATRIX;
	bool end = VERTEX.z > 0.5;
	vec2 a = end ? vec2(m[2][2], m[3][2]) : vec2(m[0][2], m[1][2]);
	vec3 p = end ? vec3(m[0][1], m[2][1], m[1][1]) : vec3(m[0][0], m[2][0], m[1][0]);
	vec2 q = end ? INSTANCE_CUSTOM.zw : INSTANCE_CUSTOM.xy;
	p.xz += a * VERTEX.x;
	float d = distance(p, CAMERA_POSITION_WORLD);
	// Nasip istisnutog snijega je stvarno izdignut pa trag izbliza ima dubinu u oba oka.
	p.y += 0.010 + d * 0.0016 + VERTEX.y * 0.014 * q.y;
	wp = p;
	info = vec4(VERTEX.x, end ? m[3][1] : m[3][0], q);
	across = normalize(a + vec2(1e-5));
	vec3 ft;
	vec3 fs;
	fog_at(p, CAMERA_POSITION_WORLD, ft, fs);
	trans = ft;
	scatter = fs;
	VERTEX = (VIEW_MATRIX * vec4(p, 1.0)).xyz;
}

void fragment() {
	float x = info.x;
	float a = abs(x);
	float skid = info.z;
	float depth = info.w;
	float dist = length(VERTEX);
	float near = 1.0 - smoothstep(12.0, 60.0, dist);
	vec2 uv = map_uv(wp.xz);
	vec2 l = texture(light_map, uv).rg;
	vec4 g = texture(detail_map, vec2(info.y * 0.10, x * 0.12));
	float inside = 1.0 - smoothstep(0.55, 0.72, a);
	float wall = smoothstep(0.45, 0.62, a) * (1.0 - smoothstep(0.66, 0.80, a));
	float lip = smoothstep(0.70, 0.82, a) * (1.0 - smoothstep(0.86, 1.0, a));
	// Čist rez ostavlja usku oštru crtu uz rubnik, a proklizavanje poprečne struge.
	float cut = exp(-pow((x - 0.38) * 6.0, 2.0)) * (1.0 - skid);
	float s = sign(x) * (lip * 0.45 - wall * 0.85) + (x - 0.38) * cut * 6.0 + (g.r - 0.5) * 1.1 * skid * inside;
	vec2 slope = across * s;
	float rib = fwidth(info.y) * 9.0;
	slope += vec2(-across.y, across.x) * sin(info.y * 42.0 + g.a * 9.0) * 0.26 * skid * inside * (1.0 - smoothstep(0.2, 0.6, rib));
	float bump = dot(slope, sun_dir.xz) * depth;
	vec3 albedo = vec3(0.875, 0.905, 0.950) * (1.0 - depth * (inside * 0.07 + cut * 0.16 + wall * 0.12));
	float vis = smoothstep(0.22, 0.78, l.g);
	float lit = clamp(l.r * l.r + bump, 0.0, 1.15);
	vec3 c = albedo * (sun_color * lit * mix(0.14, 1.0, vis) * mix(vec3(0.62, 0.80, 1.0), vec3(1.0), clamp(lit * 2.4, 0.0, 1.0))
			+ (amb_sky + sun_color * 0.045) * (1.0 + (slope.x + slope.y) * 0.22 * depth));
	if (flood > 0.0) {
		float f = texture(flood_map, uv).r;
		c += albedo * LAMP * f * f * 1.75 * flood * (1.0 + (slope.x + slope.y) * 0.4 * depth);
	}
	ALBEDO = tone(c * trans + scatter);
	ALPHA = (1.0 - smoothstep(0.84, 1.0, a)) * clamp(depth * 2.0, 0.0, 1.0) * mix(0.55, 0.95, near) * (1.0 - smoothstep(160.0, 280.0, dist));
}
