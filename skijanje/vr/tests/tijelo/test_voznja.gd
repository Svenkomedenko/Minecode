extends SceneTree
## Cijeli lanac na pravoj planini: snimka pokreta -> XrRig -> BodyControl -> SkierSim -> XrRig.
## Pokretanje: tools/godot.sh --path vr --script res://tests/tijelo/test_voznja.gd [-- --trag]

const DT := 1.0 / 72.0
## Čovjek vidi, odluči i nagne se tek nakon ovoliko.
const REACTION := 0.22

var _failures := 0
var _checks := 0
var _mountain: Mountain
var _sim: SkierSim
var _rig: XrRig

var _peak_yaw := 0.0
var _peak_accel := 0.0
var _tilt := 0.0
var _lag := 0.0
var _turns := 0
var _falls := 0
var _top_speed := 0.0
var _swing := 0.0
var _flights := 0
var _flying := false


func _initialize() -> void:
	_mountain = Mountain.load_from()
	_sim = SkierSim.new(_mountain, Mountain.read_json("res://podaci/fizika.json"))
	_rig = XrRig.new()
	root.add_child(_rig)
	await process_frame
	_rig.hands.mountain = _mountain
	# Provjere ne smiju ovisiti o postavkama spremljenima na stroju.
	_rig.comfort.settings = Comfort.DEFAULTS.duplicate()
	_rig.apply_settings({})
	_clips()
	_human()
	_comfort()
	_ride()
	print("VOZNJA: %d provjera, %d neuspjelih" % [_checks, _failures])
	quit(1 if _failures > 0 else 0)


func _check(ok: bool, text: String) -> void:
	_checks += 1
	if not ok:
		_failures += 1
	print("%s  %s" % ["ok   " if ok else "PAD  ", text])


func _spawn(id: String) -> Dictionary:
	for s: Dictionary in _mountain.data["spawns"]:
		if s["id"] == id:
			return s
	return {}


## Pušta snimku; kad je zadana, `speed` je početna brzina niz padinu.
func _drive(clip_name: String, seconds: float, x: float, z: float, heading: float, speed: float) -> SkierState:
	_sim.reset(x, z, heading, speed)
	_rig.teleport(_sim.state)
	_rig.start_playback(PoseLibrary.build(clip_name, seconds))
	_clear()
	var t := 0.0
	while t < seconds - 0.05:
		_step(t)
		t += DT
	return _sim.state


func _clear() -> void:
	_peak_yaw = 0.0
	_peak_accel = 0.0
	_tilt = 0.0
	_lag = 0.0
	_turns = 0
	_falls = 0
	_top_speed = 0.0
	_swing = 0.0
	_flights = 0


var _last_side := 0
var _last_eye := 0.0
var _last_rate := 0.0
var _was_fallen := false


func _step(t: float) -> void:
	var s := _sim.state
	var input := _rig.sample(DT, s.speed)
	_sim.update(DT, input)
	_rig.follow(DT, s)
	_note(t, input)


func _note(t: float, _input: SkiInput) -> void:
	var s := _sim.state
	var basis := _rig.origin.transform.basis
	_tilt = maxf(_tilt, basis.y.angle_to(Vector3.UP))
	if t > 1.0 and s.mode == SkierState.Mode.SKI:
		_peak_yaw = maxf(_peak_yaw, absf(_rig.motion.yaw_rate))
		_lag = maxf(_lag, absf(_rig.motion.ground.y - s.pos.y))
		_swing = maxf(_swing, absf(wrapf(s.heading - _rig.motion.yaw, -PI, PI)))
	var rate := (_rig.motion.ground.y - _last_eye) / DT
	if t > 1.5 and s.mode == SkierState.Mode.SKI:
		_peak_accel = maxf(_peak_accel, absf(rate - _last_rate) / DT)
	_last_eye = _rig.motion.ground.y
	_last_rate = rate
	_top_speed = maxf(_top_speed, s.speed)
	var side := 1 if s.left.edge + s.right.edge > 0.25 else -1 if s.left.edge + s.right.edge < -0.25 else 0
	if side != 0 and side != _last_side and s.speed > 2.0:
		_turns += 1
		_last_side = side
	var flying := s.mode == SkierState.Mode.AIR
	if flying and not _flying:
		_flights += 1
	_flying = flying
	var fallen := s.mode == SkierState.Mode.FALLEN
	if fallen and not _was_fallen:
		_falls += 1
	_was_fallen = fallen
	if fallen:
		_sim.recover()


func _clips() -> void:
	var s := _spawn("smrekova")
	var x: float = s["x"]
	var z: float = s["z"]
	var h: float = s["heading"]
	var from := Vector2(x, z)

	var end := _drive("zavoji", 20.0, x, z, h, 5.0)
	_check(_turns >= 4 and _falls == 0, "povezani zavoji niz Smrekovu: %d zavoja, %.0f m, najviše %.0f km/h, padova %d" % [
		_turns, end.distance, _top_speed * 3.6, _falls])
	_check(Vector2(end.pos.x, end.pos.z).distance_to(from) > 30.0, "stvaran spust: %.0f m od polaska" % Vector2(end.pos.x, end.pos.z).distance_to(from))
	_check(_tilt < 0.0001, "obzor ostaje vodoravan")
	_check(_peak_yaw < 1.0, "slika se okreće najviše %.0f °/s, skije se od pogleda odmaknu do %.0f°" % [rad_to_deg(_peak_yaw), rad_to_deg(_swing)])
	_check(_lag < 0.12, "visina očiju zaostaje najviše %.0f mm" % (_lag * 1000.0))

	_drive("zavoji_sjedeci", 20.0, x, z, h, 5.0)
	_check(_turns >= 4 and _falls == 0, "sjedeći zavoji: %d zavoja, najviše %.0f km/h" % [_turns, _top_speed * 3.6])
	var eye := (_rig.origin.transform * _rig.camera.transform).origin.y - _sim.state.pos.y
	_check(absf(eye - 1.62) < 0.1, "sjedeći igrač ima oči %.2f m iznad skija" % eye)

	end = _drive("razgledavanje", 10.0, x, z, h, 5.0)
	var straight := absf(wrapf(end.heading - atan2(-end.vel.x, -end.vel.z), -PI, PI))
	_check(_turns <= 1 and straight < 0.15, "razgledavanje ne skreće: %d zavoja" % _turns)

	end = _drive("plug_ruke", 9.0, x, z, h, 7.0)
	_check(end.speed < 2.5 and _falls == 0, "plug rukama uspori sa %.0f na %.1f km/h" % [_top_speed * 3.6, end.speed * 3.6])
	end = _drive("bocno", 7.6, x, z, h, 5.0)
	_check(end.speed < 1.0, "bočno zaustavljanje sa %.0f km/h na %.1f km/h" % [_top_speed * 3.6, end.speed * 3.6])
	_drive("skok", 6.5, x, z, h, 5.0)
	_check(_flights == 1 and _falls == 0 and _sim.state.mode == SkierState.Mode.SKI, "skok: %d let i siguran doskok, padova %d" % [_flights, _falls])

	# Odguravanje na najravnijem dijelu staza, poprijeko na pad.
	var m := _flattest()
	end = _drive("odguravanje", 14.0, m.x, m.y, m.z, 0.0)
	var poled := end.distance
	_drive("mirno", 14.0, m.x, m.y, m.z, 0.0)
	_check(poled > _sim.state.distance + 15.0, "odguravanje štapovima: %.0f m prema %.0f m bez njega" % [poled, _sim.state.distance])


## x, z i smjer poprijeko na pad na najravnijem mjestu osi staza.
func _flattest() -> Vector3:
	var best := Vector3.ZERO
	var top := 0.0
	for p: Dictionary in _mountain.data["pistes"]:
		for at: Array in p["line"]:
			var n := _mountain.normal(at[0], at[1])
			if n.y > top:
				top = n.y
				best = Vector3(at[0], at[1], atan2(-n.x, -n.z) + PI / 2.0)
	return best


## Zatvorena petlja: „čovjek“ gleda stazu i naginje se, uz vrijeme reakcije i tromost tijela. Ne zna ništa o brojevima u BodyControl.
func _human() -> void:
	for item: Array in [["medvjeda", 1.65, 90.0, 0.0], ["smrekova", 1.65, 90.0, 0.0], ["smrekova", 1.18, 90.0, 0.0], ["orlov", 1.8, 80.0, 0.0], ["smrekova", 1.65, 60.0, 30.0]]:
		_follow_piste(item[0], item[1], item[2], int(item[3]))


func _follow_piste(id: String, eye: float, seconds: float, limit: int) -> void:
	_rig.apply_settings({"speed_limit": limit})
	var s := _spawn(id)
	_sim.reset(s["x"], s["z"], s["heading"], 4.0)
	_rig.teleport(_sim.state)
	_rig.body.calibrated = false
	_rig.body.posture = BodyControl.Posture.AUTO
	var model := BodyModel.new(id.hash())
	model.eye = eye
	var clip := PoseClip.new()
	clip.reserve(0.2, 72.0)
	_rig.playback = clip
	_clear()
	var hit := Mountain.PisteHit.new()
	var intent := 0.0
	var lean := 0.0
	var lean_rate := 0.0
	var queue: Array[float] = []
	var off_time := 0.0
	var worst := 0.0
	var full := 0.075 if eye < 1.3 else 0.13
	var line: Array = []
	for p: Dictionary in _mountain.data["pistes"]:
		if p["id"] == id:
			line = p["line"]
	var t := 0.0
	while t < seconds:
		var state := _sim.state
		# Skijaš u glavi crta zmiju: cilja točku ispred sebe, naizmjence lijevo i desno od osi staze.
		var ahead := _look_ahead(line, state.pos, 14.0 + state.speed * 1.2)
		var center := _look_ahead(line, state.pos, 0.0)
		var dir := (ahead - center).normalized()
		var across := Vector3(-dir.z, 0.0, dir.x)
		var aim := ahead + across * (8.0 * sin(TAU * t / 7.0)) - state.pos
		var bearing := atan2(-aim.x, -aim.z)
		var travel := RigMotion.travel_yaw(state)
		intent = clampf(-wrapf(bearing - travel, -PI, PI) * 1.6, -1.0, 1.0)
		queue.append(intent)
		var seen := 0.0
		if queue.size() > int(REACTION / DT):
			seen = queue.pop_front()
		# Trup se naginje kao prigušeno njihalo, oko 1 Hz.
		lean_rate += ((seen * full - lean) * 45.0 - lean_rate * 12.0) * DT
		lean += lean_rate * DT
		model.relax()
		if t > 1.0:
			model.side = lean
			model.roll = lean * 0.6
			model.yaw = 0.3 * sin(t * 0.8)
		if state.speed > 15.0 and limit == 0:
			# Prebrzo: raširi ruke u plug.
			model.left = Vector3(0.6, -0.55, 0.0)
			model.right = model.left
		model.solve(t)
		clip.count = 0
		clip.record(0.0, model.head_pose, model.left_pose, model.right_pose, model.buttons, true, true, true)
		clip.rewind()
		_step(t)
		_mountain.nearest_piste(state.pos.x, state.pos.z, hit)
		if state.surface.sdf < 0.0:
			off_time += DT
		worst = minf(worst, state.surface.sdf)
		if "--trag" in OS.get_cmdline_user_args() and fmod(t, 1.0) < DT:
			print("  t=%.0f v=%.1f steer=%.2f lean=%.3f wedge=%.2f sdf=%.1f mode=%d" % [t, state.speed, _rig.body._out.steer, lean, _rig.body._out.wedge, state.surface.sdf, state.mode])
		t += DT
	_rig.playback = null
	var label := "%s, oči %.2f m%s" % [id, eye, ", ograničeno na %d km/h" % limit if limit > 0 else ""]
	_check(_falls == 0 and off_time < 2.0 and _turns >= int(seconds / 6.0), "čovjek vozi %s: %.0f m, %d zavoja, najviše %.0f km/h, izvan staze %.1f s (%.1f m), padova %d" % [
		label, _sim.state.distance, _turns, _top_speed * 3.6, off_time, worst, _falls])
	if limit > 0:
		_check(_top_speed * 3.6 < limit + 8.0, "ograničenje brzine drži: %.0f km/h" % (_top_speed * 3.6))
	_check(_peak_yaw < RigMotion.MAX_RATE + 0.01 and _tilt < 0.0001, "%s: okretanje slike do %.0f °/s, okomito zaostajanje %.0f mm, okomito ubrzanje do %.0f m/s²" % [
		label, rad_to_deg(_peak_yaw), _lag * 1000.0, _peak_accel])
	_rig.apply_settings({"speed_limit": 0})


static func _look_ahead(line: Array, pos: Vector3, distance: float) -> Vector3:
	var best := 0
	var least := INF
	for i in line.size():
		var p: Array = line[i]
		var d := (float(p[0]) - pos.x) ** 2 + (float(p[1]) - pos.z) ** 2
		if d < least:
			least = d
			best = i
	var left := distance
	while left > 0.0 and best < line.size() - 1:
		var a: Array = line[best]
		var b: Array = line[best + 1]
		left -= Vector2(float(b[0]) - float(a[0]), float(b[1]) - float(a[1])).length()
		best += 1
	var at: Array = line[best]
	return Vector3(at[0], 0.0, at[1])


func _comfort() -> void:
	# Pad: slika se prekrije, prostor igranja miruje, a ustajanje ne okreće pogled.
	var s := _spawn("smrekova")
	_sim.reset(s["x"], s["z"], s["heading"], 8.0)
	_rig.teleport(_sim.state)
	_rig.start_playback(PoseLibrary.build("mirno", 8.0))
	for i in 60:
		_step(i * DT)
	_sim.state.mode = SkierState.Mode.FALLEN
	var at := _rig.origin.transform
	var yaw := _rig.motion.yaw
	for i in 30:
		_rig.sample(DT, 0.0)
		_rig.follow(DT, _sim.state)
	_check(_rig.origin.transform == at and _rig.comfort.cover == 1.0, "pad: slika miruje iza bjeline")
	_sim.state.mode = SkierState.Mode.SKI
	_sim.state.heading = yaw + PI / 2.0
	_sim.state.vel = Vector3.ZERO
	_sim.state.speed = 0.0
	_rig.follow(DT, _sim.state)
	_check(absf(wrapf(_rig.motion.yaw - yaw, -PI, PI)) < 0.8, "ustajanje: pogled se pomakne %.0f° iza bjeline" % rad_to_deg(absf(wrapf(_rig.motion.yaw - yaw, -PI, PI))))
	for i in 60:
		_rig.sample(DT, 0.0)
		_rig.follow(DT, _sim.state)
	_check(_rig.comfort.cover == 0.0, "slika se vrati")
	# Skokovito okretanje.
	_rig.apply_settings({"turn": "snap", "snap_angle": 30})
	_drive("zavoji_dugi", 16.0, s["x"], s["z"], s["heading"], 5.0)
	_check(_peak_yaw == 0.0, "skokovito okretanje nema polaganog zakretanja")
	_rig.apply_settings({"turn": "fixed"})
	var before := _rig.motion.yaw
	_drive("zavoji", 12.0, s["x"], s["z"], s["heading"], 5.0)
	_check(is_equal_approx(_rig.motion.yaw, before), "nepomičan svijet se ne okreće")
	_rig.apply_settings({"turn": "smooth"})

	var before_calls := _rig.haptics.calls
	_drive("zavoji_brzi", 14.0, s["x"], s["z"], s["heading"], 10.0)
	var rate := (_rig.haptics.calls - before_calls) / 14.0
	_check(rate <= 30.0 and rate > 5.0, "titranje: %.1f poziva u sekundi" % rate)
	_check(_rig.hands.position == Vector3.ZERO, "prikaz tijela je u svjetskom prostoru")

	var test := Comfort.new()
	test.apply({"vignette": 3.0, "sensitivity": 9.0, "turn": "nepoznato", "junk": 1, "goggles": true})
	_check(test.settings["vignette"] == 3 and test.settings["sensitivity"] == 2.0 and test.settings["turn"] == "smooth" and not test.settings.has("junk"), "postavke se provjeravaju pri učitavanju")
	test.free()


func _ride() -> void:
	var s := _spawn("smrekova")
	_sim.reset(s["x"], s["z"], s["heading"], 0.0)
	_rig.teleport(_sim.state)
	_rig.start_playback(PoseLibrary.build("mirno", 14.0))
	for i in 72:
		_step(i * DT)
	# Sjedalo naiđe brzinom 1 m/s i odveze igrača; oči stojećeg igrača moraju se spustiti na visinu sjedećih.
	var start := _sim.state.pos
	var heading := _sim.state.heading
	var along := Vector3(-sin(heading), 0.12, -cos(heading))
	var previous := Vector3.ZERO
	var velocity := Vector3.ZERO
	var worst := 0.0
	var gap := 0.0
	for i in 72 * 8:
		var t := i * DT
		var eye := start + Vector3(0.0, 1.25, 0.0) + along * (1.0 * t)
		_sim.attach(eye - Vector3(0.0, 1.2, 0.0), heading)
		_rig.sample(DT, 0.0)
		_rig.follow_ride(DT, _sim.state, eye, heading, true)
		# Na visini od 1700 m 32-bitni broj ima korak 0,1 mm, pa se ubrzanje mjeri preko šest okvira.
		if i > 0 and i % 6 == 0:
			var ground := _rig.motion.ground
			var now := (ground - previous) / (6.0 * DT)
			if i > 12:
				worst = maxf(worst, (now - velocity).length() / (6.0 * DT))
			velocity = now
			previous = ground
		gap = (_rig.origin.transform * _rig.camera.transform).origin.distance_to(eye)
	_check(worst < 1.3, "ukrcaj ubrzava pogled najviše %.2f m/s²" % worst)
	_check(gap < 0.06, "oči su na sjedalu s točnošću %.0f mm" % (gap * 1000.0))
