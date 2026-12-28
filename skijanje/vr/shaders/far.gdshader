shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled;
// Daleke planine: R korijen osvjetljenja, G vrsta tla (0 šuma, 0,5 stijena, 1 snijeg), oboje ispečeno.

#include "common.gdshaderinc"

uniform sampler2D far_map : repeat_disable, filter_linear_mipmap_anisotropic;
uniform sampler2D detail_map : repeat_enable, filter_linear_mipmap;
uniform float extent = 24576.0;

varying vec3 wp;
varying vec3 trans;
varying vec3 scatter;
varying float up;

void vertex() {
	wp = VERTEX;
	up = NORMAL.y;
	vec3 ft;
	vec3 fs;
	fog_at(wp, CAMERA_POSITION_WORLD, ft, fs);
	trans = ft;
	scatter = fs;
}

void fragment() {
	vec2 m = texture(far_map, wp.xz / extent + 0.5).rg;
	float grain = texture(detail_map, vec2(wp.x + wp.y * 0.7, wp.z - wp.y * 0.6) / 620.0).a - 0.5;
	float kind = clamp(m.g + grain * 0.35, 0.0, 1.0);
	vec3 rock = vec3(0.21, 0.20, 0.205) * (1.0 + grain);
	vec3 alb = kind < 0.5 ? mix(vec3(0.045, 0.062, 0.060), rock, smoothstep(0.18, 0.5, kind)) : mix(rock, vec3(0.88, 0.91, 0.95), smoothstep(0.52, 0.78, kind));
	float dif = m.r * m.r * (1.0 + grain * 0.5);
	vec3 c = alb * (sun_color * dif + mix(amb_ground, amb_sky, 0.5 + 0.5 * up) + sun_color * 0.03);
	ALBEDO = tone(c * trans + scatter);
}
