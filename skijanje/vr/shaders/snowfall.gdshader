shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled, depth_draw_never, blend_mix, skip_vertex_transform;
// Pahulje u kutiji oko glave; položaj je vezan za svijet i samo se prelijeva preko rubova kutije, pa oba oka vide istu dubinu.

#include "common.gdshaderinc"

uniform vec3 eye;
uniform vec3 drift = vec3(0.0);
uniform vec3 streak = vec3(0.0);

const vec3 BOX = vec3(24.0, 14.0, 24.0);
varying float alpha;

void vertex() {
	vec3 seed = MODEL_MATRIX[3].xyz;
	vec3 r = fract(seed + (drift * (0.75 + 0.5 * seed.y) - eye) / BOX) - 0.5;
	r.x = fract(r.x + 0.5 + 0.018 * sin(drift.y * 1.7 + seed.z * 60.0)) - 0.5;
	vec3 v = mat3(VIEW_MATRIX) * (r * BOX) + (VIEW_MATRIX * vec4(eye, 1.0)).xyz;
	float d = length(v);
	vec3 s = mat3(VIEW_MATRIX) * streak;
	float size = 0.010 + 0.012 * seed.x;
	vec2 dir = s.xy;
	float l = length(dir);
	dir = l > 1e-4 ? dir / l : vec2(0.0, 1.0);
	vec2 q = UV - 0.5;
	v.xy += vec2(-dir.y, dir.x) * q.x * size + dir * q.y * (size + min(l, 0.30));
	vec3 e = abs(r) * 2.0;
	alpha = (1.0 - smoothstep(0.75, 1.0, max(e.x, max(e.y, e.z)))) * smoothstep(0.5, 1.3, d) * 0.85;
	VERTEX = v;
}

void fragment() {
	vec2 q = UV * 2.0 - 1.0;
	ALBEDO = tone((amb_sky + sun_color) * 1.15);
	ALPHA = alpha * (1.0 - smoothstep(0.2, 1.0, dot(q, q)));
}
