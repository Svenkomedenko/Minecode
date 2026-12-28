class_name BodyModel
extends RefCounted
## Pojednostavljeno ljudsko tijelo za izradu snimki: iz stava trupa i glave računa što bi javile naočale i ručice.
## Položaj vrata namjerno nije isti kao u `BodyControl`, jer se ni stvarni ljudi ne poklapaju s modelom.

const NECK_DOWN := 0.118
const NECK_BACK := 0.103
const READY := Vector3(0.29, -0.42, 0.33)

var eye := 1.65
## Pomak trupa: udesno, naprijed i prema dolje.
var side := 0.0
var ahead := 0.0
var crouch := 0.0
var yaw := 0.0
var pitch := 0.0
## + udesno.
var roll := 0.0
## Ruke u odnosu na vrat: x prema van, y uvis, z naprijed; za tijelo visoko 1,65 m do očiju.
var left := READY
var right := READY
## Pomak naočala na licu (namještanje).
var slip := Vector3.ZERO
var buttons := XrButtons.new()
var left_valid := true
var right_valid := true

var head_pose := Transform3D.IDENTITY
var left_pose := Transform3D.IDENTITY
var right_pose := Transform3D.IDENTITY

var _random := RandomNumberGenerator.new()
var _phase := 0.0


func _init(seed_value: int) -> void:
	_random.seed = seed_value
	_phase = _random.randf() * TAU


func relax() -> void:
	side = 0.0
	ahead = 0.0
	crouch = 0.0
	yaw = 0.0
	pitch = 0.0
	roll = 0.0
	left = READY
	right = READY
	slip = Vector3.ZERO
	buttons.clear()
	left_valid = true
	right_valid = true


func solve(t: float) -> void:
	# Prirodno ljuljanje pri stajanju i drhtaj praćenja.
	var sway_x := 0.006 * sin(TAU * 0.23 * t + _phase) + 0.003 * sin(TAU * 0.61 * t + 2.0 * _phase)
	var sway_z := 0.007 * sin(TAU * 0.19 * t + 3.0 * _phase)
	var turned := 0.35 * yaw
	# Pogled jako u stranu povuče i trup.
	var x := side + sway_x - 0.02 * sin(turned)
	var neck := Vector3(x, eye - NECK_DOWN - crouch - x * x / (2.0 * eye), NECK_BACK - ahead - sway_z)
	var basis := Basis.from_euler(Vector3(pitch, yaw, -roll))
	head_pose = Transform3D(basis, neck + basis * (Vector3(0.0, NECK_DOWN, -NECK_BACK) + slip) + _noise(0.0004))
	var size := eye / 1.65
	# Drška štapa ide kroz šaku (-Z prema palcu), vrh štapa je malo iza ruke.
	var grip := Basis(Vector3.RIGHT, 1.13)
	left_pose = Transform3D(grip, neck + Vector3(-left.x, left.y, -left.z) * size + _noise(0.0012))
	right_pose = Transform3D(grip, neck + Vector3(right.x, right.y, -right.z) * size + _noise(0.0012))


func _noise(amount: float) -> Vector3:
	return Vector3(_random.randfn(), _random.randfn(), _random.randfn()) * amount


## Gladak prijelaz 0..1 kakav radi ljudski pokret (najmanji trzaj).
static func move(t: float, start: float, length: float) -> float:
	var u := clampf((t - start) / length, 0.0, 1.0)
	return u * u * u * (10.0 + u * (6.0 * u - 15.0))


static func pulse(t: float, start: float, rise: float, hold: float, fall: float) -> float:
	return move(t, start, rise) - move(t, start + rise + hold, fall)
