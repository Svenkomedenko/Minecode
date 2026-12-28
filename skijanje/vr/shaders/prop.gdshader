shader_type spatial;
render_mode unshaded, shadows_disabled, ambient_light_disabled, fog_disabled, specular_disabled;
// Spojeni predmeti staze i zgrade. CUSTOM0 je ispečena osunčanost, CUSTOM1 središte predmeta i udaljenost izmjene razina.

#include "common.gdshaderinc"
#include "light.gdshaderinc"
#include "object.gdshaderinc"

varying vec3 lit;

void vertex() {
	float d = distance(CUSTOM1.xyz, CAMERA_POSITION_WORLD);
	float swap = floor(CUSTOM1.w);
	float reach = fract(CUSTOM1.w) * 10000.0;
	bool hidden = reach > 0.5 ? (d < swap || d > reach) : d >= swap;
	vec3 alb = COLOR.rgb * COLOR.rgb;
	float white = smoothstep(0.45, 0.75, min(alb.r, alb.g));
	vec3 c = shade_object(alb, NORMAL, dot(CUSTOM0, cond_mask), 1.0, white * 0.6);
	c += alb * (1.0 - COLOR.a) * windows * 2.4;
	if (flood > 0.0) {
		float f = textureLod(flood_map, map_uv(VERTEX.xz), 0.0).r;
		c += alb * LAMP * f * f * 1.4 * flood * exp(-max(VERTEX.y - CUSTOM1.y - 4.0, 0.0) * 0.2);
	}
	vec3 ft;
	vec3 fs;
	fog_at(VERTEX, CAMERA_POSITION_WORLD, ft, fs);
	lit = c * ft + fs;
	// Skriveni predmet sruši se u jednu točku: bez piksela i bez zasebnog poziva crtanja.
	if (hidden) { VERTEX = CUSTOM1.xyz; }
}

void fragment() { ALBEDO = tone(lit); }
