// Zajedničko svjetlo, nebo, magla i tonska krivulja. Vrijednosti postavlja WorldView.register_material().
// Sve boje su linearne. Magla se računa po vrhu: mreže su dovoljno guste, a piksel na Questu 2 je skup.
uniform vec3 sun_dir = vec3(0.4, 0.5, 0.6);
uniform vec3 sun_color = vec3(1.0);
uniform vec3 amb_sky = vec3(0.3);
uniform vec3 amb_ground = vec3(0.3);
uniform vec3 zenith = vec3(0.1, 0.2, 0.5);
uniform vec3 horizon = vec3(0.5, 0.6, 0.8);
uniform vec3 glow = vec3(0.4);
uniform float glow_power = 9.0;
uniform vec4 fog = vec4(0.0001, 0.0002, 1150.0, 90.0);
uniform vec3 extinction = vec3(1.0);
uniform float exposure = 1.0;
uniform float flood = 0.0;
uniform float windows = 0.0;
uniform float fresh = 0.0;
// Koji od četiri ispečena uvjeta vrijedi (dan, zalazak, noć, sniježenje).
uniform vec4 cond_mask = vec4(1.0, 0.0, 0.0, 0.0);

vec3 sky_base(vec3 d) {
	float up = clamp(d.y, 0.0, 1.0);
	vec3 c = mix(horizon, zenith, 1.0 - pow(1.0 - up, 3.2));
	float s = max(dot(d, sun_dir), 0.0);
	float band = exp(-up * 5.0);
	return c + glow * (pow(s, glow_power) * (0.45 + 0.55 * band) + 0.22 * band * pow(s, 1.5));
}

// Propusnost zraka po kanalu i svjetlo raspršeno prema oku.
void fog_at(vec3 wp, vec3 eye, out vec3 trans, out vec3 scatter) {
	vec3 v = wp - eye;
	float dist = length(v);
	float a = exp(-max(eye.y - fog.z, -40.0) / fog.w);
	float b = exp(-max(wp.y - fog.z, -40.0) / fog.w);
	float dy = v.y / fog.w;
	float mean = abs(dy) < 0.01 ? 0.5 * (a + b) : (a - b) / dy;
	trans = exp(-extinction * dist * (fog.x + fog.y * max(mean, 0.0)));
	vec3 d = v / max(dist, 0.01);
	d.y = clamp(d.y, 0.0, 1.0) * 0.6 + 0.015;
	scatter = sky_base(normalize(d)) * (vec3(1.0) - trans);
}

// Linearna do 0,62, zatim meko rame: snijeg na suncu ostaje bijel s vidljivim reljefom. Daje linearnu boju zaslona.
vec3 tone(vec3 c) {
	c = max(c * exposure, vec3(0.0));
	vec3 m = min(c, vec3(0.62)) + 0.38 * (1.0 - exp(-max(c - 0.62, vec3(0.0)) / 0.38));
	return clamp(mix(vec3(dot(m, vec3(0.2126, 0.7152, 0.0722))), m, 1.05), 0.0, 1.0);
}

vec2 map_uv(vec2 xz) { return (xz + 1536.0) / 3072.0; }
