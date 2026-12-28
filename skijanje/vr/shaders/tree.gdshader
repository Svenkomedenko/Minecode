shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled;
// Raslinje kao MultiMesh. Custom primjerka je osunčanost u četiri uvjeta.
// Razine se ne miješaju prozirnošću: dvije se mreže u uskom pojasu preklope, jedna raste dok se druga povlači.

#include "common.gdshaderinc"
#include "light.gdshaderinc"
#include "object.gdshaderinc"

uniform sampler2D detail_map : repeat_enable, filter_linear_mipmap;
uniform vec3 eye;
uniform float near_from = 0.0;
uniform float far_to = 100.0;
uniform float band = 6.0;
uniform float fine = 0.0;
uniform float soft = 1.0;

varying vec3 sun_part;
varying vec3 sky_part;
varying vec3 trans;
varying vec3 scatter;
varying vec3 tint;
varying vec3 alb;
varying vec3 local;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float d = distance(root, eye);
	float enter = near_from > 0.0 ? clamp((d - near_from + band) / band, 0.0, 1.0) : 1.0;
	float leave = clamp((far_to - d) / band, 0.0, 1.0);
	float k = min(enter, leave);
	local = VERTEX;
	vec3 vert = VERTEX * vec3(min(1.0, 0.72 + 0.6 * k), min(1.0, 0.86 + 0.3 * k), min(1.0, 0.72 + 0.6 * k)) * step(1e-4, k);
	vec3 w = (MODEL_MATRIX * vec4(vert, 1.0)).xyz;
	vec3 n = normalize(mat3(MODEL_MATRIX) * NORMAL);
	float vis = dot(INSTANCE_CUSTOM, cond_mask);
	// Donje grane dobivaju manje neba; krošnja je sama sebi sjenilo.
	float ao = mix(0.62, 1.0, clamp(VERTEX.y / 9.0, 0.0, 1.0));
	float white = 0.4 + 0.6 * soft;
	float wrap = 0.12 + 0.26 * white;
	float back = pow(max(dot(normalize(w - CAMERA_POSITION_WORLD), sun_dir), 0.0), 5.0) * 0.3 * soft;
	sun_part = sun_color * vis * (clamp((dot(n, sun_dir) + wrap) / (1.0 + wrap), 0.0, 1.0) + back);
	sky_part = (mix(amb_ground, amb_sky, n.y * 0.5 + 0.5) + sun_color * 0.05) * ao;
	if (flood > 0.0) {
		float f = textureLod(flood_map, map_uv(root.xz), 0.0).r;
		sky_part += LAMP * f * f * 1.2 * flood * exp(-max(vert.y - 5.0, 0.0) * 0.2);
	}
	vec3 ft;
	vec3 fs;
	fog_at(w, CAMERA_POSITION_WORLD, ft, fs);
	trans = ft;
	scatter = fs;
	alb = COLOR.rgb * COLOR.rgb;
	// Nijansa razlikuje susjedna stabla; izvodi se iz položaja pa je ista u svim razinama.
	tint = mix(vec3(0.70, 0.84, 0.94), vec3(1.30, 1.12, 0.86), fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453));
	VERTEX = vert;
}

void fragment() {
	vec3 c = alb;
	float lum = dot(c, vec3(0.3, 0.4, 0.3));
	float snow = smoothstep(0.14, 0.34, lum);
	if (fine > 0.0) {
		// Boje po vrhu daju samo grubu podjelu snijeg/iglice; izbliza granicu zaoštrava šum, a iglice dobiju građu.
		vec4 t = texture(detail_map, vec2(local.x + local.z * 0.73, local.y * 0.8 + (local.z - local.x) * 0.41) * 0.21);
		vec4 g = texture(detail_map, vec2(local.x - local.z, local.y * 0.5) * 0.9);
		snow = smoothstep(0.13, 0.27, lum + (t.a - 0.5) * 0.42 + (g.r - 0.5) * 0.5);
		vec3 needle = mix(vec3(0.010, 0.022, 0.017), vec3(0.052, 0.082, 0.046), smoothstep(0.3, 0.75, g.a * 0.5 + g.g * 0.5)) * (0.55 + 3.5 * min(lum, 0.13));
		needle = c.r > c.g * 1.25 ? c : needle;
		c = mix(needle, vec3(0.86, 0.90, 0.95) * mix(0.66, 1.0, smoothstep(0.12, 0.5, lum)), snow);
	}
	c *= mix(tint, vec3(1.0), snow * soft);
	ALBEDO = vec3(max(dot(normalize(vec3(0.0,0.0,1.0)),sun_dir),0.0)*0.5);
}
