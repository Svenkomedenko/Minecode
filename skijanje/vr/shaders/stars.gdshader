shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled, depth_draw_never, blend_add, skip_vertex_transform;
// Zvijezde su male plohe, ne točke u teksturi: u naočalama tako ostaju mirne i oštre. Sjaj je u COLOR.
varying vec3 shine;
void vertex() {
	VERTEX = mat3(VIEW_MATRIX) * VERTEX;
	vec4 p = PROJECTION_MATRIX * vec4(VERTEX, 0.0);
	POSITION = vec4(p.xy, 0.0, p.w);
	shine = COLOR.rgb;
}
void fragment() {
	vec2 q = UV * 2.0 - 1.0;
	ALBEDO = shine * max(1.0 - dot(q, q), 0.0);
}
