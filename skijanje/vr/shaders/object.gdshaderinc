// Svjetlo za predmete, računato po vrhu. vis: koliko sunca stiže do vrha; soft: koliko je ploha rahla (snijeg, krošnja).
vec3 shade_object(vec3 albedo, vec3 n, float vis, float ao, float soft) {
	float w = 0.12 + 0.26 * soft;
	float dif = clamp((dot(n, sun_dir) + w) / (1.0 + w), 0.0, 1.0);
	vec3 amb = (mix(amb_ground, amb_sky, n.y * 0.5 + 0.5) + sun_color * 0.05) * ao;
	return albedo * (sun_color * dif * vis + amb);
}
