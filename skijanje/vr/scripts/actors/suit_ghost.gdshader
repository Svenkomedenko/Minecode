shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_always, shadows_disabled, ambient_light_disabled, fog_disabled;

#include "res://shaders/common.gdshaderinc"

// Duh: zasićena boja s gustim rubom, da se čita na bijelom snijegu, a kroz sredinu se vidi staza.
// Boja ne ovisi o svjetlu (jednako je vidljiv i noću), ali nestaje u magli kao i sve ostalo.
instance uniform vec4 jacket : source_color = vec4(0.05, 0.32, 1.0, 1.0);

varying vec3 trans;
varying vec3 scatter;

void vertex() {
	vec3 ft;
	vec3 fs;
	fog_at((MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz, CAMERA_POSITION_WORLD, ft, fs);
	trans = ft;
	scatter = fs;
}

void fragment() {
	float rim = 1.0 - clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	ALBEDO = mix(jacket.rgb, jacket.rgb * 0.45, rim) * trans + tone(scatter);
	ALPHA = mix(0.42, 0.95, smoothstep(0.15, 0.8, rim));
}
