shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled;
// Stupovi, nosači i putnici. COLOR je boja po vrhu puta boja primjerka; alfa 0 = prozor ili žarulja koja noću svijetli.

#include "res://shaders/common.gdshaderinc"
#include "res://shaders/light.gdshaderinc"
#include "res://shaders/object.gdshaderinc"

varying vec3 lit;

void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 n = normalize(mat3(MODEL_MATRIX) * NORMAL);
	vec2 uv = map_uv(MODEL_MATRIX[3].xz);
	// Nosači vise iznad krošanja: vrijedi im samo široka sjena planine, pa se čita jako zaglađena karta.
	vec3 c = shade_object(COLOR.rgb, n, textureLod(light_map, uv, 4.0).g, 1.0, 0.1);
	c += COLOR.rgb * (1.0 - COLOR.a) * windows * 2.4;
	if (flood > 0.0) {
		float f = textureLod(flood_map, uv, 0.0).r;
		c += COLOR.rgb * LAMP * f * f * 0.8 * flood;
	}
	vec3 trans;
	vec3 scatter;
	fog_at(w, CAMERA_POSITION_WORLD, trans, scatter);
	lit = c * trans + scatter;
}

void fragment() { ALBEDO = tone(lit); }
