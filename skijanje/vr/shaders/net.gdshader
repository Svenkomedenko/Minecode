shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled, depth_draw_never, blend_mix;
// Zaštitna mreža: jedna traka s nacrtanim okom; kad oko postane manje od piksela, prelazi u ravnomjernu prozirnost.

#include "common.gdshaderinc"
#include "object.gdshaderinc"

varying vec3 lit;

void vertex() {
	float vis = dot(CUSTOM0, cond_mask);
	vec3 alb = COLOR.rgb * COLOR.rgb;
	vec3 c = alb * (sun_color * vis * (0.35 + 0.65 * abs(dot(NORMAL, sun_dir))) + mix(amb_ground, amb_sky, 0.5) + vec3(0.25, 0.22, 0.18) * flood);
	vec3 t;
	vec3 s;
	fog_at(VERTEX, CAMERA_POSITION_WORLD, t, s);
	lit = c * t + s;
}

void fragment() {
	vec2 g = vec2(UV.x + UV.y, UV.x - UV.y) / 0.115;
	vec2 w = fwidth(g);
	vec2 a = 1.0 - smoothstep(vec2(0.055), vec2(0.055) + w, abs(fract(g) - 0.5));
	float far = smoothstep(0.22, 0.6, max(w.x, w.y));
	ALBEDO = tone(lit);
	ALPHA = max(mix(max(a.x, a.y), 0.28, far), (1.0 - smoothstep(0.03, 0.05, UV.y)) * 0.9);
}
