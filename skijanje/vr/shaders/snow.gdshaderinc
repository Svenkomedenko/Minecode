// Izgled snijega za teren i skakaonice. Uzorci: svjetlo, maske, detalj dvaput (noću i lokve reflektora).
uniform sampler2D detail_map : repeat_enable, filter_linear_mipmap_anisotropic;
uniform int quality = 0;

vec2 hash22(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.xx + q.yz) * q.zy);
}

// cord: bočni pomak (m), smjer poprijeko staze (x, z), pouzdanost. face: nagib plohe koja nije u ispečenoj karti (-1 = teren).
vec3 shade_snow(vec3 wp, vec3 n, vec3 eye, vec4 cord, float dist, float face) {
	vec2 uv = map_uv(wp.xz);
	vec2 light = texture(light_map, uv).rg;
	vec4 mask = texture(mask_map, uv);
	vec4 d1 = texture(detail_map, wp.xz / 14.0);
	vec4 d2 = texture(detail_map, wp.zx / 2.3 + d1.a * 0.06);
	float near = exp(-dist / 30.0);
	float mid = exp(-dist / 160.0);
	float dif = face >= 0.0 ? face : light.r * light.r;
	// Karta ima 1,5 m po točki; zaoštravanje vraća rub sjene blizu oka, daleko bi samo treperilo.
	float vis = mix(light.g, smoothstep(0.22, 0.78, light.g), mid);
	float sdf = (mask.r * 255.0 - 128.0) * 0.25;
	float groomed = smoothstep(-0.4, 0.4, sdf + (d1.a - 0.5) * 1.4);
	float ice = clamp((0.5 - mask.g) * 2.0 + (d1.a - 0.5) * 0.5 - 0.05, 0.0, 1.0);
	ice = smoothstep(0.3, 0.75, ice);
	float powder = 1.0 - groomed;

	vec3 albedo = vec3(0.905, 0.930, 0.965);
	vec2 b = (d1.rg - 0.5) * mix(0.16, 0.75, powder) * (0.35 + 0.65 * mid);
	b += (d2.rg - 0.5) * mix(0.55, 0.85, powder) * near;
	float keep = groomed * cord.w * (1.0 - ice) * (1.0 - 0.85 * fresh);
	float worn = smoothstep(0.50, 0.72, d1.a);
	// Brazde ratraka: pojedinačni žlijeb nestaje prije nego što postane sitniji od piksela.
	float u = cord.x / 0.115;
	float fw = fwidth(u);
	float fine = 1.0 - smoothstep(0.10, 0.34, fw);
	float amp = keep * (1.0 - 0.75 * worn);
	float ph = u * 6.2831853;
	b += cord.yz * cos(ph) * 0.34 * amp * fine;
	float groove = 0.5 - 0.5 * sin(ph);
	albedo *= 1.0 - vec3(0.16, 0.12, 0.07) * amp * mix(0.42, groove * groove, fine);
	// Prolazi ratraka široki 5,2 m: jedva vidljiva razlika tona drži čitljivost staze i u daljini.
	float pass = cord.x / 5.2;
	float seam = abs(fract(pass) - 0.5);
	float wide = 1.0 - smoothstep(0.03, 0.16, fwidth(pass));
	albedo *= 1.0 + keep * wide * (0.030 * smoothstep(-0.12, 0.12, sin(pass * 3.1415927)) - 0.015 - 0.05 * smoothstep(0.488, 0.497, seam));
	// Stari tragovi i nasip na rubu staze.
	float busy = groomed * (1.0 - fresh) * smoothstep(0.35, 0.60, d1.a + 0.08) * (1.0 - 0.6 * ice) * (0.25 + 0.75 * mid);
	float cut = d1.b - 0.5;
	b.x += cut * 1.3 * busy;
	albedo *= 1.0 - abs(cut) * 0.22 * busy;
	float edge = (sdf + 0.45 + (d1.a - 0.5) * 1.4) * 2.0;
	b += sign(cord.x) * cord.yz * edge * exp(-edge * edge) * 0.55 * cord.w;

	albedo = mix(albedo, vec3(0.66, 0.77, 0.88) * (0.82 + 0.3 * d2.a), ice * 0.62);
	b *= 1.0 - 0.7 * ice;

	float bump = dot(b, sun_dir.xz);
	float snow = 1.0;
	float rock = smoothstep(0.06, 0.45, (mask.g - 0.5) * 2.0 + (d1.a - 0.5) * 0.9 + (0.70 - n.y) * 1.2) * powder * step(0.505, mask.g);
	if (rock > 0.01) {
		// Slojevita stijena; na policama ostaje snijeg.
		vec2 side = vec2(wp.x * 0.81 + wp.z * 0.59, wp.y);
		vec4 r1 = texture(detail_map, vec2(side.x * 0.6, side.y * 1.7) / 34.0);
		vec4 r2 = texture(detail_map, side / vec2(9.0, 5.0));
		float bed = 0.5 + 0.5 * sin((wp.y + side.x * 0.22) * 1.15 + r1.a * 9.0);
		float relief = r1.a * 0.6 + mix(0.5, r2.a, mid) * 0.4 + (bed - 0.5) * 0.16;
		float ledge = smoothstep(0.62, 0.80, n.y + (r1.g - 0.5) * 0.9 + (0.5 - relief) * 0.5);
		rock *= 1.0 - ledge;
		vec3 rc = mix(vec3(0.085, 0.083, 0.090), vec3(0.30, 0.275, 0.25), smoothstep(0.32, 0.66, relief));
		albedo = mix(albedo, rc, rock);
		bump = mix(bump, ((r1.r - 0.5) * 1.4 + (r2.r - 0.5) * 1.6 * mid) * 0.8, rock);
		snow = 1.0 - rock;
	}

	float lit = clamp(dif + bump, 0.0, 1.15);
	float through = mix(0.14, 1.0, vis);
	// Svjetlo ulazi u snijeg i izlazi malo dalje: prijelaz u sjenu je mekan i hladan.
	vec3 tint = mix(vec3(0.62, 0.80, 1.0), vec3(1.0), clamp(lit * 2.4 + rock, 0.0, 1.0));
	float ao = mask.a;
	vec3 amb = mix(amb_ground, amb_sky, n.y * 0.5 + 0.5) + sun_color * 0.045;
	vec3 c = albedo * (sun_color * lit * through * tint + amb * ao * (1.0 + (b.x + b.y) * 0.30));
	vec3 v = (eye - wp) / dist;
	vec3 h = normalize(sun_dir + v);
	float ndv = max(dot(n, v), 0.02);
	float ndh = clamp(dot(normalize(n + vec3(b.x, 0.0, b.y) * 0.5), h), 0.0, 1.0);
	vec3 sun = sun_color * vis * snow;
	c += sun * (0.09 * pow(ndh, 14.0) + ice * (pow(ndh, 160.0) * 1.6 + 0.22 * pow(ndh, 30.0)));
	c = mix(c, horizon * 0.8 + zenith * 0.2, ice * snow * (0.04 + 0.5 * pow(1.0 - ndv, 5.0)) * ao);
	if (flood > 0.0) {
		float f = texture(flood_map, uv).r;
		c += albedo * LAMP * (f * f * 1.75 * flood * (1.0 + (b.x + b.y) * 0.45));
	}
	if (quality > 0 && dist < 45.0) {
		// Rijetke iskrice vezane za točku u svijetu; ćelija raste s udaljenošću pa nikad nije manja od piksela.
		float level = floor(log2(max(dist * 0.42, 1.0)));
		float cell = 0.010 * exp2(level);
		vec2 q = wp.xz / cell;
		vec2 id = floor(q);
		vec2 r = hash22(id + level * 17.0);
		vec2 o = q - id - 0.5;
		float a = r.x * 6.2831853;
		vec3 f = normalize(n + vec3(cos(a), 0.0, sin(a)) * r.y * 0.8);
		float hit = smoothstep(0.9965, 0.9995, dot(f, h));
		c += sun * hit * (1.0 - smoothstep(0.02, 0.16, dot(o, o))) * 3.2 * (1.0 - smoothstep(22.0, 45.0, dist)) * (1.0 - ice);
	}
	return c;
}
