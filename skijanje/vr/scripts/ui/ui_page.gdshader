shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, fog_disabled, depth_draw_never, blend_mix;
// Četiri uzorka po pikselu (zakrenuta mreža): slova ostaju mirna i oštra i kad je stranica gušća od zaslona.
uniform sampler2D page : filter_linear, repeat_disable;
uniform float fade = 1.0;

vec3 to_linear(vec3 c) {
	return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, lessThan(c, vec3(0.04045)));
}

void fragment() {
	vec2 dx = dFdx(UV);
	vec2 dy = dFdy(UV);
	vec4 c = texture(page, UV + dx * 0.125 + dy * 0.375) + texture(page, UV - dx * 0.125 - dy * 0.375)
		+ texture(page, UV + dx * 0.375 - dy * 0.125) + texture(page, UV - dx * 0.375 + dy * 0.125);
	c *= 0.25;
	ALBEDO = to_linear(c.rgb / max(c.a, 0.001));
	ALPHA = c.a * fade;
}
