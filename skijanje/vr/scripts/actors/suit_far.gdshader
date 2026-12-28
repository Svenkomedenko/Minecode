shader_type spatial;
render_mode diffuse_lambert, specular_disabled, shadows_disabled;

// Daleki skijaši u jednom pozivu: mreža nosi uspravan stav, a CUSTOM0 pomak vrha za puni nagib udesno.
// INSTANCE_CUSTOM: rgb jakna; a = redni broj odijela + 0,5 + 0,45 x nagib (-1..1).
uniform vec4 trousers[5] : source_color;
uniform vec4 helmets[5] : source_color;

varying vec3 suit;

void vertex() {
	int index = int(INSTANCE_CUSTOM.a);
	float lean = (fract(INSTANCE_CUSTOM.a) - 0.5) / 0.45;
	VERTEX += CUSTOM0.xyz * lean;
	float region = (1.0 - COLOR.a) * 5.0;
	vec3 tint = region < 0.5 ? vec3(1.0) : region < 2.5 ? INSTANCE_CUSTOM.rgb : region < 3.5 ? trousers[index].rgb : helmets[index].rgb;
	suit = COLOR.rgb * tint;
}

void fragment() {
	ALBEDO = suit;
}
