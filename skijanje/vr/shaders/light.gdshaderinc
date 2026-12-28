// Ispečeno svjetlo na tlu: R korijen upada sunca na snijeg, G propuštena svjetlost (sjene).
uniform sampler2D light_map : repeat_disable, filter_linear_mipmap_anisotropic;
uniform sampler2D mask_map : repeat_disable, filter_linear_mipmap;
uniform sampler2D flood_map : repeat_disable, filter_linear_mipmap;
const vec3 LAMP = vec3(1.0, 0.90, 0.72);
