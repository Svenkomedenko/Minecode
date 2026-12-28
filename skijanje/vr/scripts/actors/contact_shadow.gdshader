shader_type spatial;
render_mode unshaded, blend_mul, depth_draw_never, shadows_disabled, ambient_light_disabled, fog_disabled;

#include "res://shaders/common.gdshaderinc"

// Meka mrlja ispod skije. INSTANCE_CUSTOM.r je jačina. Množi snijeg, pa vrijedi za svako svjetlo, a u magli blijedi.
varying float dark;

void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 to_eye = CAMERA_POSITION_WORLD - w;
	vec3 trans;
	vec3 scatter;
	fog_at(w, CAMERA_POSITION_WORLD, trans, scatter);
	dark = INSTANCE_CUSTOM.r * trans.g;
	// Mreža snijega dalje od oka je grublja od same plohe; mrlja se zato primakne oku da ne propadne kroz nju.
	float far_off = length(to_eye);
	w += to_eye / max(far_off, 0.01) * min(0.012 * far_off, 0.25);
	VERTEX = (inverse(MODEL_MATRIX) * vec4(w, 1.0)).xyz;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float soft = clamp(1.0 - p.x * p.x, 0.0, 1.0) * clamp(1.0 - p.y * p.y * p.y * p.y, 0.0, 1.0);
	ALBEDO = mix(vec3(1.0), vec3(0.30, 0.36, 0.50), soft * soft * dark);
}
