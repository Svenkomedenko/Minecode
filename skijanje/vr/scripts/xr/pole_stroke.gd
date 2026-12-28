class_name PoleStroke
extends RefCounted
## Prepoznaje zamah jednom rukom: ruka krene sprijeda, u visini između kuka i ramena, i brzo ide unatrag.
##
## Položaji su u okviru tijela (x udesno, y uvis, z naprijed) u odnosu na vrat, pa sagibanje trupa pojačava zamah,
## a hod i naginjanje ga ne stvaraju.

const START_SPEED := 0.5
const STOP_SPEED := 0.3
const MIN_PEAK := 1.1
const MIN_TRAVEL := 0.12
const START_FORWARD := 0.16
## Snaga se čita na vrhu brzine, ali najviše ovoliko nakon prelaska praga; dulje bi se osjetilo kao kašnjenje.
const PEAK_WAIT := 0.06

## 0 ako zamaha nema, inače snaga 0..1 dok ruka ide unatrag.
var strength := 0.0
var moving := false
## Trenutačna brzina ruke unatrag (m/s), za titranje i zvuk.
var speed := 0.0

var _position := Vector3.ZERO
var _velocity := Vector3.ZERO
var _start := Vector3.ZERO
var _peak := 0.0
var _fast_time := 0.0
var _rejected := false
var _known := false


func reset() -> void:
	strength = 0.0
	moving = false
	speed = 0.0
	_velocity = Vector3.ZERO
	_known = false


func update(position: Vector3, valid: bool, size: float, dt: float) -> void:
	if not valid:
		reset()
		return
	if not _known:
		_position = position
		_known = true
		return
	# 14 Hz: šum praćenja nestaje, a kašnjenje brzine ostaje oko 11 ms.
	_velocity += ((position - _position) / dt - _velocity) * (1.0 - exp(-TAU * 14.0 * dt))
	_position = position
	speed = maxf(0.0, -_velocity.z)
	if speed < STOP_SPEED:
		moving = false
		strength = 0.0
		return
	if not moving:
		if speed < START_SPEED:
			return
		moving = true
		_start = position
		_peak = 0.0
		_fast_time = 0.0
		# Njihanje ruku pri hodu kreće niže, a ruka koja ide prema naočalama kreće više ili se diže.
		_rejected = position.z < START_FORWARD * size or position.y < -0.62 * size or position.y > -0.1 * size
	if position.y > -0.12 * size or (_velocity.y > 0.45 * speed and strength == 0.0):
		_rejected = true
	if _rejected:
		strength = 0.0
		return
	_peak = maxf(_peak, speed)
	if _peak < MIN_PEAK:
		return
	_fast_time += dt
	if strength == 0.0 and _start.z - position.z > MIN_TRAVEL * size and (speed < _peak * 0.97 or _fast_time >= PEAK_WAIT):
		strength = clampf(remap(_peak, 1.0, 2.4, 0.35, 1.0), 0.35, 1.0)
