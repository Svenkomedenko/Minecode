shader_type spatial;
render_mode unshaded, blend_mix, depth_test_disabled, depth_draw_never, cull_disabled, fog_disabled, shadows_disabled;

#include "res://shaders/common.gdshaderinc"

uniform float amount = 0.0;

void fragment() {
	// Danju snježna bjelina, noću tamna boja obzora: nagla bjelina u mraku zaslijepi.
	ALBEDO = mix(tone(horizon), tone(amb_sky + sun_color * 0.6), 0.6);
	ALPHA = amount;
}
