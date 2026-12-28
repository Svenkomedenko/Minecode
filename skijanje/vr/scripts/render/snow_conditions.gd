class_name SnowConditions
extends RefCounted
## Zapis iz uvjeti.json preveden u uniforme shadera (linearne boje).

const NAMES: Array[String] = ["day", "sunset", "night", "snow"]

var name := ""
var index := 0
var snowfall := 0.0
var wind := Vector3.ZERO
var sun_dir := Vector3.UP
## Uniform -> vrijednost za sve materijale prikaza.
var params := {}
var sky := {}


static func parse(id: String, raw: Dictionary) -> SnowConditions:
	var c := SnowConditions.new()
	c.name = id
	c.index = NAMES.find(id)
	c.snowfall = raw["snowfall"]
	c.wind = Vector3(raw["wind"][0], 0.0, raw["wind"][1])
	var el := deg_to_rad(raw["sunElevation"])
	var az := deg_to_rad(raw["sunAzimuth"])
	c.sun_dir = Vector3(sin(az) * cos(el), sin(el), -cos(az) * cos(el))
	var v: Dictionary = raw["valleyFog"]
	var e: Array = raw["extinction"]
	var mask := Vector4.ZERO
	mask[c.index] = 1.0
	c.params = {
		&"sun_dir": c.sun_dir,
		&"sun_color": _linear(raw["sunColor"], raw["sunIntensity"]),
		&"amb_sky": _linear(raw["ambientSky"], raw["ambientIntensity"]),
		&"amb_ground": _linear(raw["ambientGround"], raw["ambientIntensity"]),
		&"zenith": _linear(raw["skyZenith"], 1.0), &"horizon": _linear(raw["skyHorizon"], 1.0),
		&"glow": _linear(raw["skyGlow"], raw["glowIntensity"]), &"glow_power": float(raw["glowPower"]),
		&"fog": Vector4(raw["fogDensity"], v["density"], v["base"], v["height"]), &"extinction": Vector3(e[0], e[1], e[2]),
		&"exposure": float(raw["exposure"]), &"flood": float(raw["flood"]), &"windows": float(raw["windows"]), &"fresh": float(raw["fresh"]),
		&"cond_mask": mask,
	}
	var clouds: Dictionary = raw["clouds"]
	c.sky = {
		&"cloud_light": _linear(clouds["light"], 1.0), &"cloud_dark": _linear(clouds["dark"], 1.0),
		&"cover": float(clouds["cover"]), &"moon": float(raw["moon"]),
	}
	return c


static func _linear(hex: String, k: float) -> Vector3:
	var c := Color.html(hex).srgb_to_linear()
	return Vector3(c.r, c.g, c.b) * k
