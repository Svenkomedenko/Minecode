shader_type spatial;
render_mode unshaded, blend_mix, depth_test_disabled, depth_draw_never, cull_disabled, fog_disabled, shadows_disabled;

// Prsten pred očima: crta se samo ono što pokriva, bez providnosti preko sredine slike.
#include "res://shaders/common.gdshaderinc"

uniform vec4 tint : source_color = vec4(0.05, 0.07, 0.1, 1.0);
// Koliko rub preuzima prigušenu boju obzora umjesto `tint`: tako noću ne svijetli, a danju ne blješti kao snijeg.
uniform float scene = 1.0;
uniform float inner = 0.9;
uniform float feather = 0.25;
uniform float strength = 0.0;
// 0 = krug, 1 = oblik skijaških naočala.
uniform float goggles = 0.0;

varying float cover;

void vertex() {
	float a = UV.y;
	// `pow` s negativnom bazom nije određen, pa se kvadrat množi.
	float down = (a + 1.5708) * 3.2;
	float nose = exp(-down * down);
	float edge = inner * mix(1.0, 0.80 + 0.20 * abs(cos(a)) - 0.10 * nose, goggles);
	// UV.x: 0 unutarnji rub, 0..0.5 meki prijelaz, 1 izvan vidnog polja.
	float ring = UV.x < 0.5 ? edge + feather * UV.x * 2.0 : mix(edge + feather, 1.45, UV.x * 2.0 - 1.0);
	VERTEX = vec3(cos(a) * sin(ring), sin(a) * sin(ring), -cos(ring)) * 2.0;
	cover = smoothstep(0.0, 0.5, UV.x);
}

void fragment() {
	vec3 haze = tone(horizon);
	haze = mix(vec3(dot(haze, vec3(0.2126, 0.7152, 0.0722))), haze, 0.6) * 0.5;
	ALBEDO = mix(tint.rgb, haze, scene);
	ALPHA = cover * strength;
}
