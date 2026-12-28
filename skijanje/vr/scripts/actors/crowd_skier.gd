class_name CrowdSkier
extends RefCounted
## Skijaš iz publike bez simulacije sila. Vijuga oko osi staze istim stilovima kao `FreeDriver`, ali se položaj dobiva
## ravno iz putanje: puni model skijaša stoji oko 0,15 ms po otkucaju, pa bi ih deset pojelo cijeli proračun okvira.

const REST_TIME := 9.0
const POLE_PERIOD := 0.8

var state := SkierState.new()
var style: FreeDriver.Style

var _mountain: Mountain
var _line: RaceLine
var _widths := PackedFloat32Array()
var _lane := 0.0
var _cruise := 0.0
var _swing := 0.0
var _wave := 0.0
var _carving := 0.0
var _wedge := 0.0
var _gravity := 9.81
var _stance := 0.13

var _s := 0.0
var _i := 0
var _lateral := 0.0
var _phase := 0.0
var _speed := 0.0
var _rest := 0.0


## `index` određuje stil, traku i početno mjesto, pa je raspored ponovljiv.
func _init(mountain: Mountain, physics: Dictionary, piste: Dictionary, line: RaceLine, index: int) -> void:
	var rng := RaceRandom.new(RaceRandom.hash_text(piste["id"]) + index * 7919)
	var mix: Array = FreeDriver.MIX[piste["color"]]
	style = mix[int(rng.next() * mix.size())]
	var spec: Array = FreeDriver.STYLES[style]
	var tempo := rng.between(0.85, 1.15)
	_mountain = mountain
	_line = line
	_gravity = physics["gravity"]
	_stance = physics["stanceWidth"] / 2.0
	for p: Array in piste["line"]:
		_widths.append(p[2])
	_lane = rng.between(-0.55, 0.55)
	_phase = rng.between(0.0, TAU)
	_cruise = spec[0] * tempo
	_swing = spec[1]
	_wave = spec[2] * tempo
	_carving = spec[3]
	_wedge = spec[4]
	_begin(fmod(index * 0.381966 + rng.next() * 0.1, 0.92))


## Skijaš je na udjelu 0..1 staze od vrha.
func _begin(t: float) -> void:
	_s = t * _line.length
	_i = _line.index(_s, 0)
	_lateral = _lane * _half_width()
	_speed = _cruise * 0.6 if t > 0.02 else 0.0
	_rest = 0.0
	state.distance = 0.0
	state.heading = _axis_heading()
	update(0.0)


func update(dt: float) -> void:
	var left := _line.length - _s
	if left < 6.0:
		_rest += dt
		if _rest > REST_TIME:
			_begin(0.0)
			return
	var h := _axis_heading()
	var normal := state.normal
	var slope := -(normal.x * sin(h) + normal.z * cos(h)) / normal.y
	# Na ravnom se odguruje, u strmini drži svoju brzinu, a na dnu se zaustavlja.
	var wanted := _cruise * clampf(0.45 + slope * 3.5, 0.3, 1.1)
	wanted = minf(wanted, sqrt(maxf(0.0, left - 5.0) * 3.0))
	_speed = move_toward(_speed, wanted, (3.5 if wanted < _speed else 1.6) * dt)
	var poling := slope < 0.05 and _speed < 4.0 and left > 12.0 and _wedge == 0.0
	state.pole_phase = fmod(state.pole_phase + dt / POLE_PERIOD, 1.0) if poling else 0.0

	_phase = fmod(_phase + TAU * _speed * dt / _wave, TAU)
	var room := smoothstep(0.0, 30.0, left)
	var back := clampf((_lane * _half_width() - _lateral) / 14.0, -0.7, 0.7)
	var away := _swing * sin(_phase) * room - back
	_lateral -= _speed * sin(away) * dt
	_s = minf(_s + _speed * maxf(0.1, cos(away)) * dt, _line.length)
	_i = _line.index(_s, _i)
	h = _axis_heading()
	var heading := h + away
	var turned := wrapf(heading - state.heading, -PI, PI)
	var axis := _line.point(_s, _i)
	_fill(axis.x + cos(h) * _lateral, axis.y - sin(h) * _lateral, heading, turned / dt if dt > 0.0 else 0.0, dt)


func _fill(x: float, z: float, heading: float, rate: float, dt: float) -> void:
	var s := state
	var ground := _mountain.probe(x, z)
	var ahead_x := -sin(heading)
	var ahead_z := -cos(heading)
	# `probe` daje (nagib po x, visinu, nagib po z).
	var climb := ground.x * ahead_x + ground.z * ahead_z
	var tilt := ground.x * -ahead_z + ground.z * ahead_x
	s.normal = Vector3(-ground.x, 1.0, -ground.z).normalized()
	s.pos = Vector3(x, ground.y, z)
	s.heading = heading
	s.speed = _speed
	s.vel = Vector3(ahead_x, climb, ahead_z) * _speed
	s.pitch = atan(climb)
	s.roll = -atan(tilt)
	s.distance += _speed * dt
	# Nagib koji uravnotežuje centrifugalnu silu; u plugu tijelo ostaje uspravno.
	var lean := clampf(-atan(_speed * rate / _gravity), -0.9, 0.9) * (0.35 if _wedge > 0.0 else 1.0)
	s.lean = lerpf(lean, s.lean, exp(-dt / 0.12)) if dt > 0.0 else lean
	s.load = 1.0 / cos(s.lean)
	s.wedge = _wedge * smoothstep(0.5, 2.0, _speed)
	s.skid = (1.0 - _carving) * minf(1.0, absf(s.lean) * 2.0)
	s.carve = _carving * minf(1.0, absf(s.lean) * 2.0)
	_ski(s.left, -1.0, ahead_x, ahead_z, tilt)
	_ski(s.right, 1.0, ahead_x, ahead_z, tilt)


func _ski(ski: SkierState.SkiPose, k: float, ahead_x: float, ahead_z: float, tilt: float) -> void:
	var s := state
	var out := (_stance + 0.12 * s.wedge) * k
	ski.pos = s.pos + Vector3(-ahead_z * out, tilt * out, ahead_x * out)
	ski.heading = s.heading + s.wedge * 0.4 * k
	ski.edge = s.lean - s.wedge * 0.25 * k
	ski.load = clampf(0.5 - s.lean * k * 0.5, 0.1, 0.9)


func _half_width() -> float:
	return maxf(3.0, _widths[roundi(_s / _line.length * (_widths.size() - 1))] / 2.0 - 4.0)


## Smjer osi bez loma na spojevima odsječaka; inače bi skijaš daleko od osi na svakom spoju skočio u stranu.
func _axis_heading() -> float:
	var span := _line.s[_i + 1] - _line.s[_i]
	var t := (_s - _line.s[_i]) / span - 0.5 if span > 0.0 else 0.0
	var other := _i + (1 if t > 0.0 else -1)
	return lerp_angle(_line.heading(_i), _line.heading(maxi(other, 0)), absf(t))
