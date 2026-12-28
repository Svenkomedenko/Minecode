class_name SkiPole
extends RefCounted
## Štap u ruci: vrh je čestica na kraju krute motke. Ruka ga vodi, teža i zrak ga njišu, a snijeg zaustavlja.

const LENGTH := 1.13
const GUIDE := 95.0
const DAMPING := 9.0
## Najveći otklon od smjera drške; više zglob ne dopušta.
const MAX_SWING := 0.7

var tip := Vector3.ZERO
var touching := false
## Ubod u ovom okviru: jačina 0..1, inače 0.
var plant := 0.0

var _velocity := Vector3.ZERO
var _ready := false
var _stuck := false


func reset() -> void:
	_ready = false
	touching = false
	_stuck = false
	plant = 0.0


## `grip` je sredina šake, `down` smjer motke prema vrhu kako je drži ruka, `carried` pomak igrača u okviru,
## `snow` visina snijega ispod vrha, `pushing` traje li zamah.
func update(dt: float, grip: Vector3, down: Vector3, carried: Vector3, travel: Vector3, snow: float, pushing: bool) -> void:
	plant = 0.0
	if not _ready:
		tip = grip + down * LENGTH
		_velocity = Vector3.ZERO
		_ready = true
	if _stuck:
		# Zaboden vrh ostaje u snijegu dok ga ruka ne prođe ili ne podigne.
		var reach := grip - tip
		if not pushing or reach.length() > LENGTH * 1.12:
			_stuck = false
		else:
			tip.y = snow
			_velocity = Vector3.ZERO
			return
	tip += carried
	var goal := grip + down * LENGTH
	_velocity += ((goal - tip) * GUIDE - _velocity * DAMPING + Vector3.DOWN * 9.81 - travel * 0.25) * dt
	tip += _velocity * dt
	var arm := (tip - grip).normalized()
	var swing := down.angle_to(arm)
	if swing > MAX_SWING:
		arm = down.slerp(arm, MAX_SWING / swing)
	tip = grip + arm * LENGTH
	if tip.y < snow:
		if not touching:
			plant = clampf((-_velocity.y - 0.4) / 2.5, 0.0, 1.0)
			if pushing:
				plant = maxf(plant, 0.5)
			_stuck = pushing
		touching = true
		# Ruka je preniska: vrh klizi po snijegu dalje od nje, umjesto da propadne.
		var rise := minf(grip.y - snow, LENGTH)
		var flat := Vector3(arm.x, 0.0, arm.z)
		if flat.length_squared() < 1e-4:
			flat = Vector3(-travel.x, 0.0, -travel.z) if travel.length_squared() > 0.01 else Vector3.BACK
		flat = flat.normalized() * sqrt(maxf(0.0, LENGTH * LENGTH - rise * rise))
		tip = Vector3(grip.x + flat.x, snow, grip.z + flat.z)
		_velocity.y = maxf(0.0, _velocity.y)
	elif tip.y > snow + 0.02:
		touching = false
