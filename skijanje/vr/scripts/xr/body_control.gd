class_name BodyControl
extends RefCounted
## Pretvara položaj glave i ruku u namjere skijaša.
##
## Pravila:
## - Skreće se težinom: mjeri se bočni pomak **vrata**, a ne očiju. Okretanje i naginjanje same glave vrat ne pomiču,
##   pa razgledavanje nikad ne skreće.
## - Nagib glave i ruke samo pojačavaju nagib koji već postoji; sami ne skreću.
## - Lažan okidač gori je od sporog odziva: sve što nije sigurno ostaje nula.
## Sve je u prostoru igranja (metri, y uvis) i ne ovisi o čvorovima, pa isti kod radi u igri i u testovima.

enum Mode { BODY, STICK }
enum Posture { AUTO, STANDING, SEATED }

## Od očiju do vrata, u okviru glave. Okretanje i kimanje zbivaju se oko te točke.
const NECK := Vector3(0.0, -0.10, 0.09)
const DEFAULT_EYE := 1.65
const TUCK_START := 0.92
const TUCK_FULL := 0.72
const JUMP_SPEED := 1.4
const GRIP_ON := 0.6

var mode := Mode.BODY
var posture := Posture.AUTO
## 0,5 .. 2; veće traži manji nagib.
var sensitivity := 1.0
## 0..1 koliko ruke pojačavaju nagib.
var hands_assist := 1.0
var grip_brake := true
var body_jump := true

## Smjer „naprijed“ u prostoru igranja. Postavlja ga `XrRig`, jer u načinu u kojem se igrač sam okreće prati skije.
var facing_yaw := 0.0
## Brzina skijaša (m/s); u mirovanju se nova sredina smije uzeti brže.
var skier_speed := 0.0

var calibrated := false
var seated := false
## Vrat u neutralnom stavu, u prostoru igranja.
var neutral_neck := Vector3(0.0, DEFAULT_EYE + NECK.y, NECK.z)
var neutral_yaw := 0.0
var eye_height := DEFAULT_EYE
## Bočni pomak za puno skretanje, u metrima, prije množenja osjetljivošću.
var lean_range_standing := 0.13
var lean_range_seated := 0.08

## Izmjereno u zadnjem okviru, za upute i prikaz: bočni pomak (m, + desno), dubina nagiba (1 = puno skretanje), visina (1 = uspravno).
var lateral := 0.0
var depth := 0.0
var height_ratio := 1.0
var tracking := false
## Zamah lijeve i desne ruke, za štapove i titranje.
var left_stroke := PoleStroke.new()
var right_stroke := PoleStroke.new()
## Ruka uz naočale: igrač ih namješta.
var adjusting := false

var _out := SkiInput.new()
var _x := OneEuro.new(4.0, 14.0)
var _z := OneEuro.new(2.5, 8.0)
var _y := OneEuro.new(5.0, 10.0)
var _roll := OneEuro.new(2.5, 5.0)
var _still := 0.0
var _still_height := 0.0
var _touch := 0.0
var _off_step := false
var _low := 0.0
var _jump_time := -1.0
var _jump_peak := 0.0
var _since_jump := 9.0
var _since_pole := 9.0
var _brake_lean := false
var _warmup := 0.0
var _range_peak_left := 0.0
var _range_peak_right := 0.0
var _measuring_range := false


## Uzima trenutačni stav kao neutralan: položaj, smjer i visinu očiju.
func calibrate(head: Transform3D) -> void:
	neutral_yaw = yaw_of(head.basis)
	facing_yaw = neutral_yaw
	# Pri namještanju igrač smije gledati malo dolje ili u stranu, pa se visina očiju računa iz vrata.
	neutral_neck = head * NECK
	eye_height = neutral_neck.y - NECK.y
	match posture:
		Posture.STANDING: seated = false
		Posture.SEATED: seated = true
		Posture.AUTO: seated = eye_height > 0.6 and eye_height < 1.28
	if eye_height < 0.6 or eye_height > 2.3:
		# Pod nije poznat (prostor „local“); mjeri se samo pomak, a mjerilo je prosječna visina.
		eye_height = DEFAULT_EYE
	calibrated = true
	_restart_filters()


## Upute traže da se igrač nagne ulijevo i udesno koliko mu je ugodno.
func begin_range_measurement() -> void:
	_measuring_range = true
	_range_peak_left = 0.0
	_range_peak_right = 0.0


## Istina ako su obje strane izmjerene; tada se raspon primjenjuje.
func finish_range_measurement() -> bool:
	_measuring_range = false
	var smaller := minf(_range_peak_left, _range_peak_right)
	if smaller < 0.045:
		return false
	# Puno skretanje mora biti udobno, ne krajnji doseg.
	if seated:
		lean_range_seated = clampf(smaller * 0.7, 0.05, 0.12)
	else:
		lean_range_standing = clampf(smaller * 0.7, 0.08, 0.18)
	return true


func lean_range() -> float:
	return (lean_range_seated if seated else lean_range_standing) / clampf(sensitivity, 0.5, 2.0)


static func yaw_of(basis: Basis) -> float:
	# Kad igrač gleda ravno dolje, smjer pogleda nema yaw, ali ga ima tjeme.
	var forward := -basis.z
	if absf(forward.y) > 0.9:
		forward = basis.y * -signf(forward.y)
	return atan2(-forward.x, -forward.z)


func update(dt: float, head: Transform3D, left: Transform3D, right: Transform3D, buttons: XrButtons,
		head_valid := true, left_valid := true, right_valid := true) -> SkiInput:
	dt = clampf(dt, 0.0001, 0.1)
	tracking = head_valid
	_since_jump += dt
	_since_pole += dt
	if head_valid and not calibrated:
		_warmup += dt
		# Prvih pola sekunde naočale još traže prostor.
		if _warmup > 0.5:
			calibrate(head)
	if mode == Mode.STICK:
		_update_stick(dt, buttons, left_valid, right_valid)
		return _out
	if not head_valid or not calibrated:
		_fade(dt)
		if not head_valid:
			_warmup = 0.0
		return _out
	if _warmup == 0.0:
		_restart_filters()
	_warmup += dt
	_update_body(dt, head, left, right, buttons, left_valid, right_valid)
	return _out


# ---------------------------------------------------------------- tijelo

func _update_body(dt: float, head: Transform3D, left: Transform3D, right: Transform3D, buttons: XrButtons,
		left_valid: bool, right_valid: bool) -> void:
	var side := Vector3(cos(facing_yaw), 0.0, -sin(facing_yaw))
	var ahead := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
	var size := clampf(eye_height / DEFAULT_EYE, 0.7, 1.2)
	var both := left_valid and right_valid
	var neck := head * NECK
	var offset := neck - neutral_neck
	var look := wrapf(yaw_of(head.basis) - facing_yaw, -PI, PI)

	var hand_l := _in_body(left.origin - neck, side, ahead)
	var hand_r := _in_body(right.origin - neck, side, ahead)
	left_stroke.update(hand_l, left_valid, size, dt)
	right_stroke.update(hand_r, right_valid, size, dt)

	var touching := (left_valid and _near_head(left.origin, head, size)) or (right_valid and _near_head(right.origin, head, size))
	_touch = move_toward(_touch, 1.0 if touching else 0.0, dt * (12.0 if touching else 2.0))
	adjusting = _touch > 0.5

	lateral = _x.update(offset.dot(side), dt)
	var forward := _z.update(offset.dot(ahead), dt)
	# Nagnuto tijelo je niže i bez čučnja.
	var height := _y.update(offset.y + lateral * lateral / (2.0 * eye_height), dt)
	var roll := _roll.update(asin(clampf(-head.basis.x.y, -1.0, 1.0)), dt) * maxf(0.0, cos(look))
	height_ratio = 1.0 + height / eye_height
	if _measuring_range:
		_range_peak_left = maxf(_range_peak_left, -lateral)
		_range_peak_right = maxf(_range_peak_right, lateral)

	var poling := _update_poles(buttons)
	var steer := _steer(lateral, roll, look, hand_l, hand_r, both, poling)
	steer = lerpf(steer, _stick_curve(buttons.left_stick.x), smoothstep(0.2, 0.45, absf(buttons.left_stick.x)))
	# Ograničen porast briše skokove pri novoj sredini, a najbrži nagib gotovo ne usporava.
	_out.steer = move_toward(_out.steer, steer, dt * 14.0)

	var grips := minf(buttons.left_grip, buttons.right_grip) if both else 0.0
	_update_brake(buttons, grips)
	var wedge := maxf(buttons.left_trigger, _hands_wedge(hand_l, hand_r, size, both, poling))
	if grip_brake:
		wedge = maxf(wedge, clampf((grips - GRIP_ON) / 0.3, 0.0, 1.0))
	_out.wedge = move_toward(_out.wedge, wedge * (1.0 - _out.brake), dt * 6.0)

	var turning := absf(_out.steer)
	_out.edge = clampf((0.2 + 0.65 * smoothstep(0.8, 1.7, depth)) * turning + buttons.right_trigger, 0.0, 1.0)
	_out.tuck = move_toward(_out.tuck, _tuck(forward, hand_l, hand_r, size, both) * (1.0 - _touch), dt * 5.0)
	var reach := 0.10 if seated else 0.14
	_out.fore_aft = clampf(_beyond(forward, 0.03) / reach, -1.0, 1.0) * (0.5 if seated else 1.0)
	_out.jump = _jump(dt, height) or buttons.a

	_follow_neutral(dt, side, ahead, forward, height, roll, look, poling)


static func _in_body(v: Vector3, side: Vector3, ahead: Vector3) -> Vector3:
	return Vector3(v.dot(side), v.y, v.dot(ahead))


static func _near_head(hand: Vector3, head: Transform3D, size: float) -> bool:
	return hand.distance_to(head.origin) < 0.23 * size and hand.y > head.origin.y - 0.14 * size


func _steer(x: float, roll: float, look: float, hand_l: Vector3, hand_r: Vector3, hands_valid: bool, poling: bool) -> float:
	var reach := lean_range()
	var small := 0.7 if seated else 1.0
	# Pogled jako u stranu povuče i ramena, pa je mrtva zona tada šira.
	var turned := smoothstep(0.6, 1.4, absf(look))
	var dead := (0.02 + 0.02 * turned + (0.02 if poling else 0.0)) * small
	var agree := smoothstep(dead * 0.6, dead * 1.8, absf(x)) * signf(x)
	var extra := 0.02 * small * clampf(roll * agree / 0.2, 0.0, 1.0)
	if hands_valid:
		extra += 0.025 * small * hands_assist * clampf(_hands_turn(hand_l, hand_r) * agree, 0.0, 1.0)
	var total := absf(x) + extra
	depth = total / reach
	var t := clampf((total - dead) / maxf(0.01, reach - dead), 0.0, 1.0)
	# Meki početak: prvih nekoliko stupnjeva nagiba tek najavljuje zavoj.
	var steer := t * (0.55 + 0.45 * t) * signf(x)
	# Dalje od dosega nagiba je korak u stranu, a ne skretanje.
	var limit := 0.21 if seated else 0.31
	steer *= 1.0 - smoothstep(limit, limit + 0.08, absf(x))
	return steer * (1.0 - 0.75 * _touch)


## Ruke kao volan: niža desna ruka ili obje pomaknute udesno znače desno.
func _hands_turn(l: Vector3, r: Vector3) -> float:
	if l.y > -0.12 or r.y > -0.12 or l.z < -0.1 or r.z < -0.1 or left_stroke.moving or right_stroke.moving:
		return 0.0
	return _beyond(l.y - r.y, 0.06) / 0.2 + _beyond((l.x + r.x) * 0.5, 0.05) / 0.2


static func _beyond(v: float, dead: float) -> float:
	return signf(v) * maxf(0.0, absf(v) - dead)


## Plug: obje ruke raširene i spuštene. Ruke koje samo vise ili stoje pred tijelom nisu dovoljno široko.
func _hands_wedge(l: Vector3, r: Vector3, size: float, valid: bool, poling: bool) -> float:
	if not valid or poling or l.y > -0.22 * size or r.y > -0.22 * size:
		return 0.0
	var wide := minf(-l.x, r.x) / size
	var back := smoothstep(0.1, -0.15, (l.z + r.z) * 0.5)
	return smoothstep(0.43 - 0.04 * back, 0.62 - 0.05 * back, wide)


func _tuck(forward: float, l: Vector3, r: Vector3, size: float, valid: bool) -> float:
	# Zamah štapovima sagiba trup, a doskok koljena; ni jedno nije spust.
	if _since_pole < 0.7 or _jump_time >= 0.0:
		return 0.0
	var crouch := clampf((TUCK_START - height_ratio) / (TUCK_START - TUCK_FULL), 0.0, 1.0)
	if seated:
		crouch = maxf(crouch * 0.5, smoothstep(0.07, 0.24, forward))
	var together := 0.0
	if valid:
		var middle := (l + r) * 0.5
		if middle.z > 0.08 and middle.z < 0.55 and middle.y < -0.02 and middle.y > -0.45 * size:
			together = 1.0 - smoothstep(0.24, 0.4, l.distance_to(r))
	if seated:
		return clampf(maxf(crouch, 0.6 * together) + 0.4 * together * crouch, 0.0, 1.0)
	return clampf(crouch + 0.35 * together * smoothstep(0.1, 0.4, crouch), 0.0, 1.0)


func _update_brake(buttons: XrButtons, grips: float) -> void:
	var reach := lean_range()
	if _brake_lean:
		_brake_lean = grips > 0.4 and absf(lateral) > 0.3 * reach
	elif grips > GRIP_ON and grip_brake:
		var quick := 0.3 if seated else 0.42
		_brake_lean = absf(_x.rate) > quick and _x.rate * lateral > 0.0 and absf(lateral) > 0.55 * reach and not adjusting
	_out.brake = 1.0 if buttons.b or _brake_lean else 0.0


func _update_poles(buttons: XrButtons) -> bool:
	var l := left_stroke.strength
	var r := right_stroke.strength
	var power := 0.0
	if l > 0.0 and r > 0.0:
		power = maxf(l, r)
	elif l > 0.0 or r > 0.0:
		# Druga ruka možda kasni samo okvir ili dva; fizika snagu pamti na početku zamaha.
		var other := right_stroke if l > 0.0 else left_stroke
		if not other.moving or other.speed < 0.8:
			power = 0.65 * maxf(l, r)
	_out.pole = maxf(power, 0.9 if buttons.x else 0.0)
	if l > 0.0 or r > 0.0:
		_since_pole = 0.0
	return _since_pole < 0.3 or (left_stroke.moving and left_stroke.speed > 0.9) or (right_stroke.moving and right_stroke.speed > 0.9)


## Skok: brzo pružanje iz čučnja. Fizika skače pri otpuštanju, pa se otpušta kad se tijelo ispruži.
func _jump(dt: float, height: float) -> bool:
	_low = minf(_low + maxf(0.0, height - _low) * dt / 0.5, height)
	if _jump_time >= 0.0:
		_jump_time += dt
		_jump_peak = maxf(_jump_peak, _y.rate)
		if height > -0.02 or _y.rate < 0.5 * _jump_peak or _jump_time > 0.25:
			_jump_time = -1.0
			_since_jump = 0.0
			return false
		return true
	if not body_jump or seated or adjusting or _since_jump < 0.6 or _since_pole < 0.8:
		return false
	if _y.rate > JUMP_SPEED and height - _low > 0.05 and _low < -0.06:
		_jump_time = 0.0
		_jump_peak = _y.rate
		return true
	return false


# ---------------------------------------------------------------- neutralni stav

## Sredina polako prati igrača. Brzo samo kad je sigurno da je zakoračio ili stoji na mjestu.
func _follow_neutral(dt: float, side: Vector3, ahead: Vector3, forward: float, height: float, roll: float, look: float, poling: bool) -> void:
	var calm := absf(_x.rate) < 0.05 and absf(_z.rate) < 0.1
	_still = _still + dt if calm else 0.0
	var rest := skier_speed < 0.7
	var limit := 0.21 if seated else 0.31
	if absf(lateral) > limit:
		_off_step = true
	if _off_step and _still > 0.35 and absf(lateral) > limit * 0.6:
		_move_neutral(side * lateral + ahead * forward, side, ahead)
		_off_step = false
		return
	if absf(lateral) < limit * 0.5:
		_off_step = false

	if not adjusting and not poling and absf(look) < 0.7:
		var move_x := 0.0
		if absf(_out.steer) < 0.1 and absf(_x.rate) < 0.12:
			move_x = lateral * dt / (1.0 if rest and _still > 1.2 else 8.0)
		elif _still > 1.5 and absf(roll) < 0.06:
			# Miran pomak bez ikakva nagiba glave vjerojatnije je promijenjen položaj stopala nego zavoj;
			# što je pomak veći, to je vjerojatnije namjeran.
			move_x = signf(lateral) * lerpf(0.016, 0.005, smoothstep(0.4, 0.9, absf(lateral) / lean_range())) * dt
		var follow_z := 0.0
		if absf(forward) < 0.06:
			follow_z = dt / 6.0
		elif not seated or _out.tuck < 0.05:
			follow_z = dt / 15.0
		elif rest and _still > 3.0:
			follow_z = dt
		_move_neutral(side * move_x + ahead * (forward * follow_z), side, ahead)
	_follow_height(dt, height, rest)


func _follow_height(dt: float, height: float, rest: bool) -> void:
	_still_height = _still_height + dt if absf(_y.rate) < 0.05 else 0.0
	var move := 0.0
	if height > 0.02 and _still_height > 0.7:
		# Umjeravanje u polučučnju: uspravan igrač ne može biti viši od svoje visine.
		move = height * dt / 0.4
	elif height < -0.02 and rest and _still_height > 3.0:
		move = height * dt
	elif height < -0.02 and _still_height > 15.0:
		move = -0.01 * dt
	if move == 0.0:
		return
	neutral_neck.y += move
	_y.shift(-move)
	_low -= move
	var floor_eye := neutral_neck.y - NECK.y
	if floor_eye < 0.6:
		return
	eye_height = floor_eye
	if posture == Posture.AUTO:
		if seated and floor_eye > 1.38:
			seated = false
		elif not seated and rest and floor_eye < 1.2:
			seated = true


func _move_neutral(by: Vector3, side: Vector3, ahead: Vector3) -> void:
	neutral_neck += by
	_x.shift(-by.dot(side))
	_z.shift(-by.dot(ahead))
	lateral = _x.value


func _restart_filters() -> void:
	_x.forget()
	_z.forget()
	_y.forget()
	_roll.forget()
	left_stroke.reset()
	right_stroke.reset()
	_low = 0.0
	_still = 0.0
	_still_height = 0.0
	_jump_time = -1.0
	_since_jump = 0.0
	_brake_lean = false
	_off_step = false


## Izgubljeno praćenje: namjere se smire u četvrt sekunde, bez trzaja.
func _fade(dt: float) -> void:
	var keep := exp(-dt / 0.12)
	_out.steer *= keep
	_out.edge *= keep
	_out.wedge *= keep
	_out.tuck *= keep
	_out.fore_aft *= keep
	_out.brake = 0.0
	_out.pole = 0.0
	_out.jump = false
	_jump_time = -1.0


# ---------------------------------------------------------------- palica

static func _stick_curve(v: float) -> float:
	var t := clampf((absf(v) - 0.12) / 0.83, 0.0, 1.0)
	return signf(v) * t * (0.45 + 0.55 * t)


## Obje ručice: lijeva palica skreće, desni okidač spust, lijevi okidač plug, B bočno, A skok, X štapovi.
## Kad je dostupna samo jedna, ona preuzima sve: palica skreće i gore/dolje daje spust/plug, okidač je plug, stisak bočno.
func _update_stick(dt: float, b: XrButtons, left_valid: bool, right_valid: bool) -> void:
	var steer := b.left_stick.x
	var tuck := b.right_trigger
	var wedge := b.left_trigger
	var brake := b.b
	var jump := b.a
	var pole := b.x
	var edge := b.right_grip
	if left_valid != right_valid:
		var stick := b.left_stick if left_valid else b.right_stick
		steer = stick.x
		tuck = smoothstep(0.5, 0.95, stick.y)
		wedge = maxf(b.left_trigger if left_valid else b.right_trigger, smoothstep(0.5, 0.95, -stick.y))
		brake = (b.left_grip if left_valid else b.right_grip) > GRIP_ON
		jump = b.y if left_valid else b.a
		pole = b.x if left_valid else b.b
		edge = 0.0
	depth = absf(steer)
	_out.steer = move_toward(_out.steer, _stick_curve(steer), dt * 10.0)
	_out.brake = 1.0 if brake else 0.0
	_out.wedge = move_toward(_out.wedge, wedge * (1.0 - _out.brake), dt * 8.0)
	_out.tuck = move_toward(_out.tuck, tuck, dt * 6.0)
	_out.edge = clampf(0.45 * smoothstep(0.5, 1.0, absf(_out.steer)) + edge, 0.0, 1.0)
	_out.pole = 0.9 if pole else 0.0
	_out.jump = jump
	_out.fore_aft = 0.0
