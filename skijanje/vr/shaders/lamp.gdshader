shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled, depth_draw_never, blend_add, skip_vertex_transform;
// Sjaj žarulje: mala ploha okrenuta oku. VERTEX je položaj žarulje, UV kut plohe.
uniform float flood = 0.0;
varying float power;
void vertex() {
	vec3 v = (VIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float d = length(v);
	// Pomak prema oku sprječava da sjaj zareže u vlastito kućište.
	v *= 1.0 - min(0.9 / d, 0.4);
	v.xy += (UV - 0.5) * (1.5 + d * 0.032);
	power = flood * (0.35 + 0.65 * exp(-d / 500.0));
	VERTEX = flood > 0.0 ? v : vec3(0.0);
}
void fragment() {
	float k = max(1.0 - length(UV * 2.0 - 1.0), 0.0);
	ALBEDO = min(vec3(1.0, 0.92, 0.76) * (smoothstep(0.86, 0.95, k) * 2.0 + 0.5 * pow(k, 5.0) + 0.07 * k * k) * power, vec3(1.0));
}
