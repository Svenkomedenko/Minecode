shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled, cull_disabled;
// Vrata: motka se savija oko zgloba na snijegu. INSTANCE_CUSTOM: savijanje (rad), istaknutost.

#include "common.gdshaderinc"
#include "light.gdshaderinc"
#include "object.gdshaderinc"

uniform float time = 0.0;
uniform float slim = 1.0;

varying vec3 lit;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float d = distance(root, CAMERA_POSITION_WORLD);
	vec3 p = VERTEX;
	// Tanka motka iz daljine bila bi uža od piksela i treperila bi; blago se podeblja.
	p.xz *= mix(1.0, max(1.0, d * 0.022), slim);
	float bend = INSTANCE_CUSTOM.x * clamp(p.y / 1.2, 0.0, 1.0);
	p = vec3(p.x, p.y * cos(bend) + p.z * sin(bend), p.z * cos(bend) - p.y * sin(bend));
	VERTEX = p;
	vec3 w = (MODEL_MATRIX * vec4(p, 1.0)).xyz;
	vec3 n = normalize(mat3(MODEL_MATRIX) * NORMAL);
	vec2 uv = map_uv(root.xz);
	vec3 alb = COLOR.rgb * COLOR.rgb;
	vec3 c = shade_object(alb, n, textureLod(light_map, uv, 0.0).g, 1.0, 0.3);
	if (flood > 0.0) {
		float f = textureLod(flood_map, uv, 0.0).r;
		c += alb * LAMP * f * f * 1.4 * flood;
	}
	// Iduća vrata mirno pulsiraju da se nađu pogledom i u sjeni ili magli.
	c += alb * INSTANCE_CUSTOM.y * (0.40 + 0.25 * sin(time * 4.0));
	vec3 ft;
	vec3 fs;
	fog_at(w, CAMERA_POSITION_WORLD, ft, fs);
	lit = c * ft + fs;
}

void fragment() { ALBEDO = tone(lit); }
