shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled;
// Skakaonice: isti snijeg kao teren, ali s vlastitom normalom jer nisu u ispečenoj karti.

#include "common.gdshaderinc"
#include "light.gdshaderinc"
#include "snow.gdshaderinc"

varying vec3 wp;
varying vec3 nrm;
varying vec3 trans;
varying vec3 scatter;

void vertex() {
	wp = VERTEX;
	nrm = NORMAL;
	vec3 ft;
	vec3 fs;
	fog_at(wp, CAMERA_POSITION_WORLD, ft, fs);
	trans = ft;
	scatter = fs;
}

void fragment() {
	vec3 n = normalize(nrm);
	float dif = clamp((dot(n, sun_dir) + 0.18) / 1.18, 0.0, 1.0);
	vec3 c = shade_snow(wp, n, CAMERA_POSITION_WORLD, vec4(0.0), max(length(VERTEX), 0.05), dif);
	ALBEDO = tone(c * trans + scatter);
}
