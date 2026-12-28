class_name SkierPose
extends RefCounted
## Položaj tijela skijaša iz stanja simulacije; prijenos `web/src/actors/pose.ts` bez prvog lica i vučnica, koje
## protivnici, publika i duh nemaju. Sve je u sustavu skijaša: ishodište na snijegu između skija, x desno, y gore, z natrag.
##
## Ciljne veličine stava -> kritično prigušene opruge -> zdjelica iznad oslonca -> trup -> noge i ruke inverznom
## kinematikom. Rezultat ide ravno u kosti, koje su sve pod korijenom, pa se hijerarhija ne preračunava.

## Isti redoslijed i brojke kao u tools/modeli/skijas.py.
const NAMES: Array[StringName] = [&"pelvis", &"spine", &"chest", &"neck", &"head", &"upperArmL", &"foreArmL", &"handL",
	&"thighL", &"shinL", &"footL", &"upperArmR", &"foreArmR", &"handR", &"thighR", &"shinR", &"footR", &"skiL", &"poleL", &"skiR", &"poleR"]
const REST: Array[Vector3] = [
	Vector3(0, 1.03, 0), Vector3(0, 1.13, 0.005), Vector3(0, 1.29, 0.01), Vector3(0, 1.52, 0.012), Vector3(0, 1.62, 0),
	Vector3(-0.185, 1.465, 0.005), Vector3(-0.3683, 1.2467, 0.005), Vector3(-0.5322, 1.0514, 0.005),
	Vector3(-0.095, 1.005, 0), Vector3(-0.1, 0.565, -0.012), Vector3(-0.105, 0.145, 0.03),
	Vector3(0.185, 1.465, 0.005), Vector3(0.3683, 1.2467, 0.005), Vector3(0.5322, 1.0514, 0.005),
	Vector3(0.095, 1.005, 0), Vector3(0.1, 0.565, -0.012), Vector3(0.105, 0.145, 0.03),
	Vector3(-0.105, 0, 0), Vector3(-0.5869, 0.9863, 0.005), Vector3(0.105, 0, 0), Vector3(0.5869, 0.9863, 0.005),
]
const PELVIS := 0
const SPINE := 1
const CHEST := 2
const NECK := 3
const HEAD := 4
## Prva kost ruke i noge po strani, lijeva pa desna; ostale dvije slijede.
const ARM: Array[int] = [5, 11]
const LEG: Array[int] = [8, 14]
const SKI: Array[int] = [17, 19]
const POLE: Array[int] = [18, 20]

const THIGH := 0.44019
const SHIN := 0.42213
const UPPER_ARM := 0.285
const FOREARM := 0.255
const HAND := 0.085
const POLE_LENGTH := 1.13
const ANKLE := Vector3(0.0, 0.145, 0.03)
const REACH := (THIGH + SHIN) * 0.992
## Visina zgloba kuka ispod zgloba zdjelice.
const HIP_DROP := 0.025
## Trajanje uboda štapa pri ulasku u zavoj.
const PLANT_TIME := 0.5

## Brzine opruga (1/s): noge su brze jer upijaju teren, trup i glava miruju.
const LEG_RATE := Vector4(13.0, 13.0, 14.0, 12.0)
const TRUNK_RATE := Vector4(7.0, 9.0, 8.0, 7.0)
const HEAD_RATE := Vector4(6.0, 6.0, 9.0, 16.0)
const HAND_RATE := 9.0


## Točno rješenje kritično prigušene opruge: stabilno i pri rijetkom osvježavanju dalekih skijaša.
class Spring4:
	extends RefCounted
	var value := Vector4.ZERO
	var _speed := Vector4.ZERO

	func jump(to: Vector4) -> void:
		value = to
		_speed = Vector4.ZERO

	func update(to: Vector4, rate: Vector4, h: float) -> void:
		var e := Vector4(exp(-rate.x * h), exp(-rate.y * h), exp(-rate.z * h), exp(-rate.w * h))
		var x := value - to
		var j := _speed + rate * x
		value = to + (x + j * h) * e
		_speed = (_speed - rate * j * h) * e


class Spring3:
	extends RefCounted
	var value := Vector3.ZERO
	var _speed := Vector3.ZERO

	func jump(to: Vector3) -> void:
		value = to
		_speed = Vector3.ZERO

	func update(to: Vector3, e: float, h: float) -> void:
		var x := value - to
		var j := _speed + HAND_RATE * x
		value = to + (x + j * h) * e
		_speed = (_speed - HAND_RATE * j * h) * e


## Svjetski položaj i smjer korijena.
var root := Vector3.ZERO
var heading := 0.0
## Kotrljanje pri padu: zakret cijelog tijela u sustavu skijaša.
var tumble := Transform3D.IDENTITY

var _bones: Skeleton3D
var _fresh := true
var _time := 0.0
var _plant := 0.0
var _plant_side := 1.0
var _last_lean := 0.0
var _tumble_angle := 0.0

# Opruge: noge (koljeno, gležanj, nagib, uzdužni nagib), trup (pregib, nagib, zakret, lakat), glava (zakret, pregib, kotrljanje, dodir).
var _legs := Spring4.new()
var _trunk := Spring4.new()
var _head := Spring4.new()
var _hands: Array[Spring3] = [Spring3.new(), Spring3.new()]
var _poles: Array[Spring3] = [Spring3.new(), Spring3.new()]
var _fall := 0.0
var _fall_speed := 0.0

var _to_legs := Vector4.ZERO
var _to_trunk := Vector4.ZERO
var _to_head := Vector4.ZERO
var _to_hands: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO]
var _to_poles: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO]

var _snow := Vector3.UP
var _ahead := Vector3.FORWARD
var _right := Vector3.RIGHT
var _ankles: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO]
var _ski_turn: Array[Quaternion] = [Quaternion.IDENTITY, Quaternion.IDENTITY]
var _bend := Vector3.FORWARD
var _mid := Vector3.ZERO
var _rest_thigh: Array[Quaternion] = []
var _rest_shin: Array[Quaternion] = []
var _rest_arm: Array[Quaternion] = []


## Kosti u `bones` moraju biti redom kao u `NAMES`; `phase` razdvaja disanje i osvrtanje susjednih skijaša.
func _init(bones: Skeleton3D, phase := 0.0) -> void:
	_bones = bones
	_time = phase * 7.3
	for i in 2:
		var k := -1.0 if i == 0 else 1.0
		_rest_thigh.append(_rest_inverse(Vector3(0.005 * k, -0.44, -0.012)))
		_rest_shin.append(_rest_inverse(Vector3(0.005 * k, -0.42, 0.042)))
		_rest_arm.append(_rest_inverse(Vector3(0.643 * k, -0.766, 0.0)))


## Sljedeće osvježavanje skače ravno u ciljni položaj, bez opruga.
func reset() -> void:
	_fresh = true


func update(dt: float, s: SkierState) -> void:
	_time += dt
	# Premještanje (novi start, ustajanje) ne smije razvući tijelo preko planine.
	if absf(s.pos.x - root.x) + absf(s.pos.z - root.z) > 12.0:
		_fresh = true
	root = s.pos
	heading = s.heading
	_aim(dt, s)
	_settle(dt, 11.0 if s.mode == SkierState.Mode.FALLEN else 4.2, 1.0 if s.mode == SkierState.Mode.FALLEN else 0.0)
	_solve(s)


func _aim(dt: float, s: SkierState) -> void:
	var t := _time
	var speed := s.speed
	var moving := smoothstep(0.4, 2.5, speed)
	var fast := smoothstep(6.0, 16.0, speed)
	var air := smoothstep(0.03, 0.2, s.air_time) if s.mode == SkierState.Mode.AIR else 0.0
	var fallen := s.mode == SkierState.Mode.FALLEN
	var powder := s.surface.powder * moving * (1.0 - air)
	var tuck := s.tuck * (1.0 - air)
	var wedge := s.wedge
	var lean := clampf(s.lean, -1.0, 1.0)
	var across := s.vel.x * cos(heading) - s.vel.z * sin(heading)
	var along := -s.vel.x * sin(heading) - s.vel.z * cos(heading)
	# Kut brzine prema skijama, + lijevo; pri kočenju je blizu pravog kuta.
	var drift := clampf(atan2(-across, absf(along) + 0.05), -1.4, 1.4) * smoothstep(0.6, 3.0, speed)
	var stop := smoothstep(0.45, 1.1, absf(drift)) * s.skid * (1.0 - air)

	var knee := 0.34 + 0.38 * moving + 0.08 * fast + 0.12 * absf(lean)
	var ankle := 0.15 + 0.17 * moving + 0.03 * fast
	var torso := 0.12 + 0.30 * moving + 0.10 * fast
	knee = lerpf(lerpf(knee, 0.52, wedge * 0.8), 1.02, stop)
	torso = lerpf(lerpf(torso, 0.34, wedge * 0.7), 0.42, stop)
	knee += powder * (0.18 + 0.30 * sin(s.distance * 0.75)) + 0.035 * fast * sin(t * 13.0) * (1.0 - tuck)
	knee = lerpf(lerpf(knee, 1.40, s.crouch * 0.85 * (1.0 - air)), 1.66, tuck)
	ankle = lerpf(lerpf(ankle, 0.42, s.crouch), 0.46, tuck)
	torso = lerpf(lerpf(torso, 0.78, s.crouch * 0.8), 1.24, tuck)
	if s.mode == SkierState.Mode.SKI:
		knee += clampf((s.load - 1.0) * 0.42, -0.22, 0.65) * (1.0 - 0.5 * tuck)

	# Prijelaz iz zavoja u zavoj: tijelo se kratko podigne, a štap ubode na novoj unutarnjoj strani.
	if _last_lean * lean < 0.0 and absf(s.lean - _last_lean) < 0.5 and speed > 3.0 and speed < 19.0 and _plant <= 0.0 \
			and tuck < 0.3 and wedge < 0.3 and s.mode == SkierState.Mode.SKI and s.crouch < 0.5:
		_plant = PLANT_TIME
		_plant_side = signf(lean)
	if absf(lean) > 0.015:
		_last_lean = lean
	_plant = maxf(0.0, _plant - dt)
	var plant := sin(PI * (1.0 - _plant / PLANT_TIME)) if _plant > 0.0 else 0.0
	knee -= 0.20 * plant

	# Dvostruki odguraj: ruke naprijed, ubod, guranje trupom, pa povratak.
	var phase := s.pole_phase
	var push := 0.0
	var reach_out := 0.0
	if phase > 0.0:
		push = smoothstep(0.10, 0.52, phase) * (1.0 - smoothstep(0.62, 0.95, phase))
		reach_out = 1.0 - smoothstep(0.12, 0.5, phase) + smoothstep(0.8, 1.0, phase) * 0.6
		knee += 0.42 * push - 0.12 * reach_out
		torso += 0.62 * push
	if air > 0.0:
		var gather := smoothstep(0.25, 0.7, s.air_time) * smoothstep(-9.0, -1.0, s.vel.y)
		knee = lerpf(knee, 0.48 + 0.95 * gather, air)
		ankle = lerpf(ankle, 0.16 + 0.14 * gather, air)
		torso = lerpf(torso, 0.30 + 0.30 * gather, air)

	# Tijelo se naginje kao klatno, a trup ostaje uspravniji: kut između njih je angulacija.
	var edge := (s.left.edge + s.right.edge) / 2.0
	var tilt := lean - signf(across) * stop * 0.34 * smoothstep(1.0, 6.0, speed)
	var angulation := clampf(0.30 * tilt + 0.22 * (edge - tilt), -0.42, 0.42) * (1.0 - 0.6 * tuck) * (1.0 - wedge)
	_to_legs = Vector4(clampf(knee, 0.08, 2.1), clampf(ankle, 0.02, 0.5),
		tilt + 0.35 * angulation + 0.05 * wedge * clampf(-lean * 2.0, -1.0, 1.0), s.pitch)
	# Ramena gledaju niz padinu i prema vanjskoj skiji.
	var down := 0.0
	if s.normal.x * s.normal.x + s.normal.z * s.normal.z > 0.0025:
		var fall_line := wrapf(atan2(-s.normal.x, -s.normal.z) - heading, -PI, PI)
		if absf(fall_line) < 2.4:
			down = clampf(fall_line, -1.2, 1.2) * smoothstep(1.5, 6.0, speed)
	var twist := (0.30 * down + 0.26 * tilt + 0.75 * drift * stop) * (1.0 - 0.8 * tuck) * (1.0 - 0.6 * wedge) * (1.0 - air)
	_to_trunk = Vector4(torso, tilt - angulation, clampf(twist, -1.0, 1.0), 1.0 - 0.85 * tuck)

	var idle := 1.0 - moving
	var glance := sin(t * 0.37 + 1.3 * sin(t * 0.13)) * smoothstep(0.35, 0.8, absf(sin(t * 0.21)))
	# Pad: kotrljanje dok traje brzina, zatim sjed s jednom rukom u snijegu.
	var roll := smoothstep(2.0, 7.0, speed) if fallen else 0.0
	if fallen:
		_tumble_angle += dt * minf(8.0, speed * 0.62) * roll
	var turn_end := ceilf(_tumble_angle / TAU) * TAU
	# Kotrljanje uvijek završi na nogama, inače bi se skijaš u sjed vratio kroz snijeg.
	if roll < 0.35:
		_tumble_angle = turn_end - (turn_end - _tumble_angle) * exp(-5.0 * dt)
	if _tumble_angle >= turn_end - 0.002:
		_tumble_angle = 0.0
	# Vrh štapa smije dotaknuti snijeg samo kad se njime stvarno upire.
	_to_head = Vector4(clampf(-0.45 * tilt + 0.8 * drift, -1.0, 1.0) + idle * glance * 0.75,
		lerpf(0.06, 0.18, moving) - 0.10 * tuck + idle * 0.06 * sin(t * 0.5) + 0.12 * air,
		roll, 1.0 if fallen else maxf(maxf(plant, push), idle))

	for i in 2:
		var k := -1.0 if i == 0 else 1.0
		# Unutarnja ruka zavoja je niže, vanjska u visini ramena i šire. Vektori su (van, gore, naprijed).
		var inner := clampf(k * tilt * 1.6, -1.0, 1.0)
		var hand := Vector3(lerpf(0.33, 0.36, moving) - 0.07 * inner + 0.07 * powder + 0.05 * stop,
			lerpf(0.02, 0.13, moving) - 0.10 * inner + 0.008 * sin(t * 1.7) * idle + 0.12 * powder + 0.08 * stop + 0.02 * wedge,
			lerpf(0.24, 0.43, moving) + 0.03 * inner)
		var pole := Vector3(0.16, lerpf(-1.0, -0.72, moving), lerpf(0.02, -0.72, moving))
		if phase > 0.0:
			hand.x = lerpf(hand.x, 0.30, maxf(push, reach_out))
			hand.y = lerpf(lerpf(hand.y, 0.40, reach_out), -0.02, push)
			hand.z = lerpf(lerpf(hand.z, 0.58, reach_out), -0.34, push)
			pole = Vector3(0.08, lerpf(-0.96, -0.55, push), lerpf(-0.22, -0.84, push))
		if plant > 0.0 and k == _plant_side:
			hand.z = lerpf(hand.z, 0.55, plant)
			hand.y = lerpf(hand.y, 0.10, plant)
			pole = pole.lerp(Vector3(0.10, -0.96, 0.42 - 0.75 * (1.0 - _plant / PLANT_TIME)), plant)
		if tuck > 0.0:
			hand = hand.lerp(Vector3(0.075, 0.16, 0.66), tuck)
			pole = pole.lerp(Vector3(0.17, -0.10, -1.0), tuck)
		if air > 0.0:
			hand = hand.lerp(Vector3(0.50, 0.24 + 0.05 * sin(t * 5.0 + k), 0.30), air)
			pole = pole.lerp(Vector3(0.25, -0.6, -0.75), air)
		_to_hands[i] = Vector3(hand.x * k, hand.y, -hand.z)
		_to_poles[i] = Vector3(pole.x * k, pole.y, -pole.z)


func _settle(dt: float, fall_rate: float, fall: float) -> void:
	if _fresh:
		_fresh = false
		_legs.jump(_to_legs)
		_trunk.jump(_to_trunk)
		_head.jump(_to_head)
		for i in 2:
			_hands[i].jump(_to_hands[i])
			_poles[i].jump(_to_poles[i])
		_fall = fall
		_fall_speed = 0.0
		return
	var h := minf(dt, 0.1)
	_legs.update(_to_legs, LEG_RATE, h)
	_trunk.update(_to_trunk, TRUNK_RATE, h)
	_head.update(_to_head, HEAD_RATE, h)
	var e := exp(-HAND_RATE * h)
	for i in 2:
		_hands[i].update(_to_hands[i], e, h)
		_poles[i].update(_to_poles[i], e, h)
	var x := _fall - fall
	var j := _fall_speed + fall_rate * x
	e = exp(-fall_rate * h)
	_fall = fall + (x + j * h) * e
	_fall_speed = (_fall_speed - fall_rate * j * h) * e


func _solve(s: SkierState) -> void:
	var fall := clampf(_fall, 0.0, 1.0)
	var tumbling := clampf(_head.value.z, 0.0, 1.0)
	var pitch := _legs.value.w
	# Ravnina snijega u sustavu skijaša.
	_ahead = Vector3(0.0, sin(pitch), -cos(pitch))
	_right = Vector3(cos(s.roll), -sin(s.roll), 0.0)
	_snow = _right.cross(_ahead).normalized()
	_right = _ahead.cross(_snow).normalized()
	_place_ski(0, -1.0, s.left, s, fall)
	_place_ski(1, 1.0, s.right, s, fall)

	# Oslonac je bliže opterećenoj skiji; zdjelica stoji iznad njega u ravnini noge zadanih kutova.
	var knee := _legs.value.x
	var ankle := _legs.value.y
	var lean := _legs.value.z
	var up := SHIN * cos(ankle) + THIGH * cos(knee - ankle) + HIP_DROP
	var ahead := SHIN * sin(ankle) - THIGH * sin(knee - ankle) + 0.02
	var tip := pitch * 0.88
	var p := _ankles[0].lerp(_ankles[1], clampf(0.5 + (s.right.load - 0.5) * 1.5, 0.15, 0.85))
	p += Vector3(sin(lean) * up, cos(lean) * cos(tip) * up + sin(tip) * ahead, cos(lean) * sin(tip) * up - cos(tip) * ahead)
	var sit := fall * (1.0 - tumbling)
	if fall > 0.0:
		p = p.lerp(Vector3(0.02, lerpf(0.17, 0.42, tumbling), 0.10), fall)

	var standing := 1.0 - fall
	var forward := lerpf(lerpf(_trunk.value.x, -0.10, sit), 0.75, tumbling * fall) - tip * 0.75 * standing
	var trunk := _trunk.value.y * standing
	var twist := _trunk.value.z * standing
	var turn := _euler(twist * 0.35, lerpf(lean, trunk, 0.65) * standing, forward * 0.62)
	# Zglob kuka ne smije biti dalje od gležnja nego što je noga duga.
	var hip_left := turn * Vector3(-0.095, -HIP_DROP, 0.0)
	var hip_right := turn * Vector3(0.095, -HIP_DROP, 0.0)
	for _pass in 3:
		var pull := _ankles[0] - p - hip_left
		var d := pull.length()
		if d > REACH:
			p += pull * ((d - REACH) / d)
		pull = _ankles[1] - p - hip_right
		d = pull.length()
		if d > REACH:
			p += pull * ((d - REACH) / d)
	_write(PELVIS, p, turn)
	var at := p + turn * Vector3(0.0, 0.10, 0.005)
	var q := _euler(twist * 0.65, lerpf(lean, trunk, 0.85) * standing, forward * 0.92)
	_write(SPINE, at, q)
	var chest := at + q * Vector3(0.0, 0.16, 0.005)
	var chest_turn := _euler(twist, trunk, forward * 1.16 + 0.012 * sin(_time * 1.7))
	_write(CHEST, chest, chest_turn)
	var yaw := _head.value.x * (1.0 - fall * 0.7)
	var nod := _head.value.y
	at = chest + chest_turn * Vector3(0.0, 0.23, 0.002)
	q = _euler(lerpf(twist, yaw, 0.5), trunk * 0.55, lerpf(forward, nod, 0.45))
	_write(NECK, at, q)
	_write(HEAD, at + q * Vector3(0.0, 0.10, -0.012), _euler(yaw, trunk * 0.22, nod + 0.105 * sit * sin(_time * 0.9)))

	# Ruke prate ramena, ali ne puni nagib trupa: šake ostaju ispred tijela.
	var arms := _euler(twist * 0.8, trunk * 0.75, -pitch * 0.55)
	_leg(0, -1.0, p + hip_left, sit)
	_leg(1, 1.0, p + hip_right, sit)
	_arm(0, -1.0, p, chest + chest_turn * Vector3(-0.185, 0.175, -0.005), arms, fall, tumbling)
	_arm(1, 1.0, p, chest + chest_turn * Vector3(0.185, 0.175, -0.005), arms, fall, tumbling)
	_spin(fall)


## Skija iz simulacije, odnosno ispružena ispred tijela u snijegu.
func _place_ski(i: int, k: float, ski: SkierState.SkiPose, s: SkierState, fall: float) -> void:
	var d := ski.pos - s.pos
	var at := Vector3(d.x * cos(heading) - d.z * sin(heading), clampf(d.y, -1.0, 1.0), d.x * sin(heading) + d.z * cos(heading))
	var yaw := wrapf(ski.heading - heading, -PI, PI)
	var edge := ski.edge
	if fall > 0.0:
		var kick := sin(_time * 9.0 + k) * 0.12 * _head.value.z
		at = at.lerp(_right * ((0.17 + kick) * k) + _ahead * (0.56 + kick * 0.5) + Vector3(0.0, 0.03, 0.0), fall)
		yaw = lerpf(yaw, -0.10 * k + kick, fall)
		edge = lerpf(edge, 0.12 * k, fall)
	# z skije je natrag; prvo zakret u ravnini snijega, zatim rubljenje oko uzdužne osi.
	var back := _right * sin(yaw) - _ahead * cos(yaw)
	var side := _snow.cross(back).normalized()
	var up := _reject(_snow * cos(edge) + side * sin(edge), back, Vector3.UP)
	var turn := Quaternion(Basis(up.cross(back), up, back))
	# Skija stoji na rubu, ne na sredini plohe.
	at += _snow * (0.034 * absf(sin(edge)))
	_ankles[i] = at + turn * ANKLE
	_ski_turn[i] = turn
	_write(SKI[i], at, turn)


func _leg(i: int, k: float, hip: Vector3, sit: float) -> void:
	var turn := _ski_turn[i]
	var ankle := _ankles[i]
	# Koljeno ide preko prstiju; u sjedu prema gore.
	_bend = turn * Vector3(0.10 * k, 0.15 + 0.9 * sit, -1.0)
	_joint(hip, ankle, THIGH, SHIN)
	_limb(LEG[i], hip, _mid, -_bend, _rest_thigh[i])
	_limb(LEG[i] + 1, _mid, ankle, -_bend, _rest_shin[i])
	_write(LEG[i] + 2, ankle, turn)


func _arm(i: int, k: float, pelvis: Vector3, shoulder: Vector3, turn: Quaternion, fall: float, tumbling: float) -> void:
	var grip := pelvis + turn * _hands[i].value
	var pole := _poles[i].value
	if fall > 0.0:
		var flail := 0.22 * tumbling * sin(_time * 7.0 + k * 2.0)
		# Desna ruka u snijegu iza tijela, lijeva na koljenu; pri kotrljanju obje široko.
		var resting := Vector3(0.40, -0.05, 0.24) if k > 0.0 else Vector3(-0.24, 0.30, -0.38)
		grip = grip.lerp(pelvis + resting.lerp(Vector3(0.55 * k, 0.35 + flail, -0.25 + flail), tumbling), fall)
		pole = pole.lerp(Vector3(0.75, 0.02, 0.45) if k > 0.0 else Vector3(-0.65, -0.25, -0.75), fall)
	# Laktovi vise prema dolje i van i kad je trup vodoravan.
	var spread := _trunk.value.w
	var elbow := turn * Vector3((0.10 + 0.63 * spread) * k, -0.75, 0.10 + 0.45 * spread)
	pole = pole.normalized()
	# Vrh štapa ostaje iznad snijega ili ga točno dotiče kad se njime upire.
	var deepest := clampf((grip.dot(_snow) - lerpf(0.09, -0.02, clampf(_head.value.w, 0.0, 1.0))) / POLE_LENGTH, 0.03, 0.999)
	var down := -pole.dot(_snow)
	if down > deepest:
		pole += _snow * down
		if pole.length_squared() < 1e-4:
			pole = Vector3(0.12 * k, 0.0, 1.0)
		pole = _reject(pole, _snow, Vector3.BACK) * sqrt(1.0 - deepest * deepest) - _snow * deepest
	# Najprije približno s krutom šakom, zatim točno do zapešća: šaka je okomita na dršku.
	_bend = elbow
	_joint(shoulder, grip, UPPER_ARM, FOREARM + HAND)
	var along := (grip - _mid).normalized()
	var across := _reject(along, pole, Vector3.FORWARD)
	_write(POLE[i], grip, Quaternion(Basis(-across.cross(pole), -across, pole)) * _rest_arm[i])
	# Držak se u šaci malo nakosi, pa zapešće preuzima samo dio kuta između podlaktice i štapa.
	across = across.lerp(along, 0.5).normalized()
	pole = _reject(pole, across, Vector3.BACK)
	var wrist := grip - across * HAND
	_write(ARM[i] + 2, wrist, Quaternion(Basis(-across.cross(pole), -across, pole)) * _rest_arm[i])
	_bend = elbow
	_joint(shoulder, wrist, UPPER_ARM, FOREARM)
	_limb(ARM[i], shoulder, _mid, _bend, _rest_arm[i])
	_limb(ARM[i] + 1, _mid, wrist, _bend, _rest_arm[i])


## Dvije kosti između `from` i `to`; `_bend` je strana na koju se zglob lomi. Zglob ostaje u `_mid`.
func _joint(from: Vector3, to: Vector3, first: float, second: float) -> void:
	var d := to - from
	var length := clampf(d.length(), absf(first - second) + 0.01, (first + second) * 0.9995)
	d = d.normalized()
	_bend = _reject(_bend, d, Vector3.FORWARD)
	var a := (first * first - second * second + length * length) / (2.0 * length)
	_mid = from + d * a + _bend * sqrt(maxf(0.0, first * first - a * a))


## Kost od `from` prema `to`; `back` je smjer koji u mirnom položaju gleda natrag (+z).
func _limb(index: int, from: Vector3, to: Vector3, back: Vector3, rest: Quaternion) -> void:
	var y := (from - to).normalized()
	var z := _reject(back, y, Vector3.BACK)
	_write(index, from, Quaternion(Basis(y.cross(z), y, z)) * rest)


## Kotrljanje cijelog tijela, podignuto toliko da ništa ne prođe kroz snijeg.
func _spin(fall: float) -> void:
	if fall <= 0.001 or _tumble_angle <= 0.0:
		tumble = Transform3D.IDENTITY
		return
	var basis := Basis(_euler(0.5 * sin(_tumble_angle * 0.5), 0.35 * sin(_tumble_angle), _tumble_angle))
	var pivot := Vector3(0.0, 0.45, 0.0)
	var from := pivot - basis * pivot
	var low := 0.0
	for i in NAMES.size():
		low = minf(low, (from + basis * _bones.get_bone_pose_position(i)).dot(_snow) - 0.10)
	tumble = Transform3D(basis, from - Vector3(0.0, low, 0.0))


func _write(index: int, at: Vector3, turn: Quaternion) -> void:
	_bones.set_bone_pose_position(index, at)
	_bones.set_bone_pose_rotation(index, turn)


## Zakret oko okomice (+ lijevo), zatim nagib udesno, zatim naprijed.
static func _euler(yaw: float, roll: float, forward: float) -> Quaternion:
	return Quaternion(Vector3.UP, yaw) * Quaternion(Vector3.BACK, -roll) * Quaternion(Vector3.RIGHT, -forward)


## Uklanja dio duž jediničnog `n` i vraća jedinični ostatak; ako ga nema, uzima zamjenski smjer.
static func _reject(v: Vector3, n: Vector3, fallback: Vector3) -> Vector3:
	var rest := v - n * v.dot(n)
	if rest.length_squared() < 1e-8:
		rest = fallback - n * fallback.dot(n)
	return rest.normalized()


## Obrnuti zakret mirnog položaja uda, izražen istim osima kao u `_limb`.
static func _rest_inverse(along: Vector3) -> Quaternion:
	var y := -along.normalized()
	var z := _reject(Vector3.BACK, y, Vector3.BACK)
	return Quaternion(Basis(y.cross(z), y, z)).inverse()
