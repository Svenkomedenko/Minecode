shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_always, shadows_disabled;

// Duh: jedna boja, gušća prema rubu obrisa, da se čita i na bijelom snijegu i ne zaklanja stazu.
instance uniform vec4 jacket : source_color = vec4(0.62, 0.83, 1.0, 1.0);

void fragment() {
	float rim = 1.0 - clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	ALBEDO = jacket.rgb * mix(0.45, 0.95, rim * rim);
	ALPHA = mix(0.22, 0.75, rim);
}
