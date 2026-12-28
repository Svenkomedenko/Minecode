shader_type spatial;
// Uže kao traka okrenuta kameri. Tanja je od točke zaslona već na dvadesetak metara, pa se širi na jednu točku,
// a prozirnost joj pada koliko je proširena: tako ne treperi i ne postaje deblja od stvarne.
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled, skip_vertex_transform, fog_disabled;

uniform vec3 cable_color : source_color = vec3(0.14, 0.16, 0.18);
uniform vec3 haze_color : source_color = vec3(0.75, 0.82, 0.9);
// Eksponencijalna izmaglica po metru; 0 je isključuje.
uniform float haze_density = 0.0;

varying float cover;
varying float haze;

void vertex() {
	vec3 to_eye = CAMERA_POSITION_WORLD - VERTEX;
	float reach = length(to_eye);
	// NORMAL nosi smjer užeta, UV stranu trake i polumjer; širina točke slijedi iz projekcije.
	float pixel = 2.0 / (abs(PROJECTION_MATRIX[1][1]) * VIEWPORT_SIZE.y);
	float half_width = max(UV.y, reach * pixel * 0.62);
	cover = clamp(UV.y / half_width, 0.0, 1.0);
	haze = 1.0 - exp(-reach * haze_density);
	vec3 across = cross(NORMAL, to_eye);
	VERTEX = (VIEW_MATRIX * vec4(VERTEX + across / max(length(across), 1e-4) * UV.x * half_width, 1.0)).xyz;
}

void fragment() {
	ALBEDO = mix(cable_color, haze_color, haze);
	ALPHA = mix(0.3, 1.0, cover);
}
