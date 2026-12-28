shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled;

#include "actor_light.gdshaderinc"

// Daleki skijaši u jednom pozivu: mreža nosi uspravan stav, a CUSTOM0 pomak vrha za puni nagib udesno.
// INSTANCE_CUSTOM: rgb jakna; a = redni broj odijela + 0,5 + 0,45 x nagib (-1..1).
uniform vec4 trousers[5] : source_color;
uniform vec4 helmets[5] : source_color;

varying vec3 lit;

void vertex() {
	int index = int(INSTANCE_CUSTOM.a);
	float lean = (fract(INSTANCE_CUSTOM.a) - 0.5) / 0.45;
	VERTEX += CUSTOM0.xyz * lean;
	float region = (1.0 - COLOR.a) * 5.0;
	vec3 tint = region < 0.5 ? vec3(1.0) : region < 2.5 ? INSTANCE_CUSTOM.rgb : region < 3.5 ? trousers[index].rgb : helmets[index].rgb;
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	lit = actor_light(COLOR.rgb * tint, w, normalize(mat3(MODEL_MATRIX) * NORMAL), MODEL_MATRIX[3].xz, CAMERA_POSITION_WORLD);
}

void fragment() { ALBEDO = tone(lit); }
