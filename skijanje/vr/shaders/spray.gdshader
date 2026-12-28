shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled, depth_draw_never, blend_mix, skip_vertex_transform;
// Snježni prah bez računanja na CPU-u: primjerak nosi početni položaj i brzinu, a let je zatvoren izraz u vremenu.
// Stupci matrice: brzina; (rođenje, trajanje, veličina); (širenje, neprozirnost, otpor); početni položaj.

#include "common.gdshaderinc"
#include "light.gdshaderinc"

uniform float time = 0.0;
uniform vec3 wind = vec3(0.0);

varying vec4 shade;

void vertex() {
	mat4 m = MODEL_MATRIX;
	float t = time - m[1].x;
	float k = clamp(t / m[1].y, 0.0, 1.0);
	bool alive = t >= 0.0 && k < 1.0;
	float drag = m[2].z;
	float e = (1.0 - exp(-drag * t)) / drag;
	vec3 p = m[3].xyz + m[0].xyz * e + wind * (t - e) * 0.6;
	p.y -= 9.81 / drag * (t - e) * 0.55;
	vec3 v = (VIEW_MATRIX * vec4(p, 1.0)).xyz;
	float d = length(v);
	float size = min(m[1].z * (1.0 + m[2].x * k), d * 0.16);
	v.xy += (UV - 0.5) * size;
	vec2 l = textureLod(light_map, map_uv(p.xz), 0.0).rg;
	vec3 c = vec3(0.92, 0.94, 0.97) * (sun_color * mix(0.15, 1.0, l.g) * 0.72 + (amb_sky + amb_ground) * 0.5);
	if (flood > 0.0) {
		float f = textureLod(flood_map, map_uv(p.xz), 0.0).r;
		c += LAMP * f * f * 1.4 * flood;
	}
	vec3 ft;
	vec3 fs;
	fog_at(p, CAMERA_POSITION_WORLD, ft, fs);
	// Oblak neposredno pred očima smetao bi u oba oka i skupo se crtao.
	shade = vec4(c * ft + fs, m[2].y * (1.0 - k) * smoothstep(0.0, 0.05, k) * smoothstep(0.6, 1.6, d));
	VERTEX = alive ? v : vec3(0.0);
}

void fragment() {
	vec2 q = UV * 2.0 - 1.0;
	float r = max(1.0 - dot(q, q), 0.0);
	ALBEDO = tone(shade.rgb);
	ALPHA = shade.a * r * r;
}
