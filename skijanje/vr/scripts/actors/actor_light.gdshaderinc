// Isto sunce, nebo, reflektori i magla kao na drveću i kućama; sve po vrhu.
#include "res://shaders/common.gdshaderinc"
#include "res://shaders/light.gdshaderinc"
#include "res://shaders/object.gdshaderinc"

// `w` i `n` su svjetski položaj i normala, a sjena i reflektori čitaju se na tlu ispod `foot`,
// da tijelo ne dobije mrlju sjene po dijelovima. Vraća boju s maglom, prije tonske krivulje.
vec3 actor_light(vec3 alb, vec3 w, vec3 n, vec2 foot, vec3 eye) {
	vec2 uv = map_uv(foot);
	vec3 c = shade_object(alb, n, textureLod(light_map, uv, 1.0).g, 1.0, 0.3);
	if (flood > 0.0) {
		float f = textureLod(flood_map, uv, 0.0).r;
		// Reflektori svijetle odozgo; bez toga je tijelo noću jedna ploha.
		c += alb * LAMP * f * f * 1.4 * flood * (0.65 + 0.35 * n.y);
	}
	vec3 trans;
	vec3 scatter;
	fog_at(w, eye, trans, scatter);
	return c * trans + scatter;
}
