shader_type spatial;
render_mode diffuse_lambert, specular_disabled, shadows_disabled;

// Boja po vrhu; alfa označava područje odijela (vidi shared/modeli/POPIS.md) i množi se bojom igrača.
instance uniform vec4 jacket : source_color = vec4(0.72, 0.16, 0.12, 1.0);
instance uniform vec4 accent : source_color = vec4(0.93, 0.93, 0.9, 1.0);
instance uniform vec4 trousers : source_color = vec4(0.10, 0.14, 0.22, 1.0);
instance uniform vec4 helmet : source_color = vec4(0.9, 0.9, 0.92, 1.0);

varying vec3 suit;

void vertex() {
	float region = (1.0 - COLOR.a) * 5.0;
	vec3 tint = region < 0.5 ? vec3(1.0) : region < 1.5 ? jacket.rgb : region < 2.5 ? accent.rgb : region < 3.5 ? trousers.rgb : helmet.rgb;
	suit = COLOR.rgb * tint;
}

void fragment() {
	ALBEDO = suit;
}
