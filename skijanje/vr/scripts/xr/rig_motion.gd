class_name RigMotion
extends RefCounted
## Računa gdje u svijetu stoji prostor igranja. Bez čvorova, da se udobnost može mjeriti u testovima.
##
## Skijaš drži trup mirno niz padinu dok noge vrludaju ispod njega. Isto radi i pogled: prati **zaglađen smjer gibanja**,
## pa u kratkim zavojima gotovo miruje, a u dugima polako dolazi za skijama. Obzor je uvijek vodoravan.

enum Turn { SMOOTH, SNAP, FIXED }

const SKI_EYE := 1.62
## Brže okretanje slike većini je neugodno i s vinjetom.
const MAX_RATE := 0.95
const MAX_RATE_ACCEL := 2.0
const FOLLOW_TIME := 1.0
## U mirovanju se skije smiju prestupati ovoliko prije nego što se pogled okrene za njima.
const REST_FREE := 0.87
const RIDE_ACCEL := 1.0
const JUMP_DISTANCE := 3.0

var turn_mode := Turn.SMOOTH
var snap_angle := PI / 6.0
## Kružna frekvencija okomitog prigušenja (1/s): manja jače smiruje neravnine.
var bump_rate := 10.0

## Smjer pogleda igrača u svijetu kad gleda ravno naprijed, i brzina kojom se slika okreće (rad/s, + ulijevo).
var yaw := 0.0
var yaw_rate := 0.0
## Položaj neutralnog vrata iznad skija, bez visine: točka na snijegu, s prigušenom visinom.
var ground := Vector3.ZERO
## Zaglađeno ubrzanje slike (m/s²), za vinjetu.
var acceleration := 0.0
## Skočilo se na novo mjesto (povratak na vrh, ustajanje); prikaz treba prekriti sliku.
var jumped := false
var riding := false
var frozen := false

var _vertical := 0.0
var _slope_speed := 0.0
var _velocity := Vector3.ZERO
var _offset := Vector3.ZERO
var _offset_rate := Vector3.ZERO
var _target := Vector3.ZERO
var _snap_wait := 0.0
var _placed := false
var _joining := false


## Trenutačno postavljanje, dok je slika prekrivena.
func place(state: SkierState, keep_yaw := false) -> void:
	ground = state.pos
	_target = state.pos
	_vertical = state.vel.y
	_slope_speed = state.vel.y
	_velocity = state.vel
	_offset = Vector3.ZERO
	_offset_rate = Vector3.ZERO
	acceleration = 0.0
	yaw_rate = 0.0
	_snap_wait = 0.0
	if keep_yaw:
		# Ustajanje poprijeko na padinu: pogled ostaje, osim koliko mora da skije ne budu iza leđa.
		var off := wrapf(state.heading - yaw, -PI, PI)
		yaw = wrapf(yaw + signf(off) * maxf(0.0, absf(off) - REST_FREE), -PI, PI)
	elif turn_mode != Turn.FIXED:
		yaw = travel_yaw(state)
	_placed = true


func update(dt: float, state: SkierState) -> void:
	jumped = false
	frozen = state.mode == SkierState.Mode.FALLEN
	if frozen:
		# Svijet stane; ustajanje slijedi iza prekrivene slike.
		yaw_rate = 0.0
		acceleration = 0.0
		return
	if riding:
		_change_carrier(state.pos, state.vel)
		riding = false
	if not _placed or state.pos.distance_to(_target) > JUMP_DISTANCE + state.speed * dt * 2.0:
		jumped = _placed
		place(state, _placed)
		return
	_target = state.pos
	_measure(state.vel, dt)
	_settle_offset(dt)
	_follow_height(state, dt)
	ground.x = state.pos.x + _offset.x
	ground.z = state.pos.z + _offset.z
	if turn_mode == Turn.FIXED:
		yaw_rate = 0.0
		return
	var goal := travel_yaw(state)
	if state.speed < 1.0:
		var off := wrapf(goal - yaw, -PI, PI)
		goal = yaw + signf(off) * maxf(0.0, absf(off) - REST_FREE)
	if turn_mode == Turn.SNAP:
		_snap(goal, dt)
	else:
		_turn(goal, dt)


## Vožnja liftom: `seat` je točka vrata igrača na sjedalu.
func ride(dt: float, seat: Vector3, heading: float) -> void:
	jumped = false
	frozen = false
	var speed := Vector3.ZERO
	if not riding:
		riding = true
		_joining = true
		speed = _velocity
		_offset = ground - seat
		_offset_rate = Vector3.ZERO
		if not _placed or _offset.length() > JUMP_DISTANCE:
			jumped = _placed
			_joining = false
			_offset = Vector3.ZERO
			speed = Vector3.ZERO
			_velocity = Vector3.ZERO
			if turn_mode != Turn.FIXED:
				yaw = heading
			_placed = true
	else:
		speed = (seat - _target) / dt
		if _joining:
			# Tek drugi okvir otkriva brzinu sjedala; do tada se zadržava igračeva.
			_joining = false
			_offset_rate = _velocity - speed
	_target = seat
	_measure(speed, dt)
	_settle_offset(dt)
	ground = seat + _offset
	_vertical = speed.y
	if turn_mode != Turn.FIXED:
		_turn(heading, dt)


## Okret palicom; pozitivno ulijevo.
func snap_turn(angle: float) -> void:
	yaw = wrapf(yaw + angle, -PI, PI)


static func travel_yaw(state: SkierState) -> float:
	var flat := state.vel.x * state.vel.x + state.vel.z * state.vel.z
	# Pri klizanju unatrag i u mjestu vrijedi smjer skija.
	if flat < 0.6 or -state.vel.x * sin(state.heading) - state.vel.z * cos(state.heading) < -0.3 * sqrt(flat):
		return state.heading
	var travel := atan2(-state.vel.x, -state.vel.z)
	return lerp_angle(state.heading, travel, smoothstep(0.8, 2.5, state.speed))


func _turn(goal: float, dt: float) -> void:
	var off := wrapf(goal - yaw, -PI, PI)
	var wish := clampf(off / FOLLOW_TIME * (1.0 + off * off / 1.2), -MAX_RATE, MAX_RATE)
	# Pred ciljem se koči na vrijeme, inače bi se slika prenjihala.
	var brake := sqrt(2.0 * MAX_RATE_ACCEL * absf(off))
	wish = clampf(wish, -brake, brake)
	yaw_rate = move_toward(yaw_rate, wish, MAX_RATE_ACCEL * dt)
	yaw = wrapf(yaw + yaw_rate * dt, -PI, PI)


func _snap(goal: float, dt: float) -> void:
	yaw_rate = 0.0
	var off := wrapf(goal - yaw, -PI, PI)
	_snap_wait = _snap_wait + dt if absf(off) > snap_angle * 0.7 else 0.0
	if _snap_wait > 0.15:
		_snap_wait = 0.0
		yaw = wrapf(yaw + signf(off) * snap_angle * maxf(1.0, roundf(absf(off) / snap_angle)), -PI, PI)


func _follow_height(state: SkierState, dt: float) -> void:
	var blend := 1.0 if state.mode == SkierState.Mode.AIR else 1.0 - exp(-dt / 0.12)
	_slope_speed += (state.vel.y - _slope_speed) * blend
	var y := ground.y - _offset.y
	var steps := maxi(1, ceili(dt * 120.0))
	var h := dt / steps
	for i in steps:
		_vertical += (bump_rate * bump_rate * (state.pos.y - y) - 2.0 * bump_rate * (_vertical - _slope_speed)) * h
		y += _vertical * h
	# Koljena imaju kraj: pogled nikad ne zaostane toliko da skije propadnu ili uđu u tijelo.
	var limited := clampf(y, state.pos.y - 0.3, state.pos.y + 0.22)
	if limited != y:
		_vertical = state.vel.y
	ground.y = limited + _offset.y


## Prelazak sa skija na sjedalo i natrag: razlika nestaje uz ubrzanje do 1 m/s².
func _settle_offset(dt: float) -> void:
	if _offset == Vector3.ZERO:
		return
	var pull := (_offset * -2.2 - _offset_rate * 2.9).limit_length(RIDE_ACCEL)
	_offset_rate += pull * dt
	_offset += _offset_rate * dt
	if _offset.length_squared() < 1e-6 and _offset_rate.length_squared() < 1e-5:
		_offset = Vector3.ZERO
		_offset_rate = Vector3.ZERO


func _change_carrier(to: Vector3, velocity: Vector3) -> void:
	if ground.distance_to(to) > JUMP_DISTANCE:
		return
	_offset = ground - to
	_offset_rate = _velocity - velocity
	_target = to
	_velocity = velocity
	_vertical = velocity.y
	_slope_speed = velocity.y


func _measure(velocity: Vector3, dt: float) -> void:
	var now := minf((velocity - _velocity).length() / maxf(dt, 0.001), 20.0)
	acceleration += (now - acceleration) * (1.0 - exp(-dt / 0.15))
	_velocity = velocity
