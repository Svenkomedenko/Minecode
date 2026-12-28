shader_type spatial;
render_mode unshaded, blend_mix, depth_test_disabled, depth_draw_never, cull_disabled, fog_disabled, shadows_disabled;

uniform vec4 tint : source_color = vec4(0.93, 0.96, 0.99, 1.0);
uniform float amount = 0.0;

void fragment() {
	ALBEDO = tint.rgb;
	ALPHA = amount;
}
