shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled, ambient_light_disabled, fog_disabled;
// Staklo kabine: odsjaj neba danju, topla rasvjeta iznutra noću.

#include "res://shaders/common.gdshaderinc"

varying vec3 lit;
varying float cover;

void vertex() {
	vec3 trans;
	vec3 scatter;
	fog_at((MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz, CAMERA_POSITION_WORLD, trans, scatter);
	float inside = smoothstep(0.75, 1.0, windows);
	lit = (mix(horizon, zenith, 0.35) * 0.9 + vec3(0.42, 0.24, 0.08) * inside) * trans + scatter;
	cover = mix(0.16, 0.22, inside);
}

void fragment() {
	ALBEDO = tone(lit);
	ALPHA = cover;
}
