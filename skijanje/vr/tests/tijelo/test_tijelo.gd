extends SceneTree
## Provjere upravljanja tijelom. Pokretanje: tools/godot.sh --path vr --script res://tests/tijelo/test_tijelo.gd

const DT := 1.0 / 72.0

var _failures := 0
var _checks := 0

# Trag zadnje puštene snimke, po okviru.
var _time := PackedFloat32Array()
var _steer := PackedFloat32Array()
var _edge := PackedFloat32Array()
var _wedge := PackedFloat32Array()
var _brake := PackedFloat32Array()
var _tuck := PackedFloat32Array()
var _pole := PackedFloat32Array()
var _jump := PackedFloat32Array()
var _side := PackedFloat32Array()


func _initialize() -> void:
	_turns()
	_quiet()
	_actions()
	_robustness()
	_clip_file()
	print("TIJELO: %d provjera, %d neuspjelih" % [_checks, _failures])
	quit(1 if _failures > 0 else 0)


func _check(ok: bool, text: String) -> void:
	_checks += 1
	if not ok:
		_failures += 1
	print("%s  %s" % ["ok   " if ok else "PAD  ", text])


func _run(clip_name: String, body: BodyControl = null, speed := 8.0, seconds := 14.0) -> BodyControl:
	if body == null:
		body = BodyControl.new()
	var clip := PoseLibrary.build(clip_name, seconds)
	for a: PackedFloat32Array in [_time, _steer, _edge, _wedge, _brake, _tuck, _pole, _jump, _side]:
		a.clear()
	var t := 0.0
	while t < seconds - 0.05:
		clip.sample(t)
		body.skier_speed = speed
		var o := body.update(DT, clip.head, clip.left, clip.right, clip.buttons, clip.head_valid, clip.left_valid, clip.right_valid)
		_time.append(t)
		_steer.append(o.steer)
		_edge.append(o.edge)
		_wedge.append(o.wedge)
		_brake.append(o.brake)
		_tuck.append(o.tuck)
		_pole.append(o.pole)
		_jump.append(1.0 if o.jump else 0.0)
		_side.append(body.lateral)
		t += DT
	return body


func _peak(a: PackedFloat32Array, from := 0.0, to := 99.0) -> float:
	var best := 0.0
	for i in a.size():
		if _time[i] >= from and _time[i] <= to:
			best = maxf(best, absf(a[i]))
	return best


func _mean(a: PackedFloat32Array, from: float, to: float) -> float:
	var sum := 0.0
	var n := 0
	for i in a.size():
		if _time[i] >= from and _time[i] <= to:
			sum += a[i]
			n += 1
	return sum / maxi(n, 1)


## Broj odvojenih razdoblja u kojima je signal iznad praga.
func _bursts(a: PackedFloat32Array, level: float) -> int:
	var n := 0
	var on := false
	for v in a:
		if v > level and not on:
			n += 1
		on = v > level
	return n


func _turns() -> void:
	for item: Array in [["zavoji", 6.0, 0.7], ["zavoji_brzi", 3.0, 0.9], ["zavoji_dugi", 10.0, 0.8], ["zavoji_sjedeci", 6.0, 0.7],
			["zavoji_visok", 6.0, 0.7], ["zavoji_nizak", 6.0, 0.6], ["zavoji_ruke", 6.0, 0.6]]:
		var clip_name: String = item[0]
		var period: float = item[1]
		_run(clip_name)
		var right := _mean(_steer, 2.0 + period * 0.1, 2.0 + period * 0.4)
		var left := _mean(_steer, 2.0 + period * 0.6, 2.0 + period * 0.9)
		var top := _peak(_steer, 2.0, 2.0 + period)
		_check(right > 0.3 and left < -0.3 and top >= float(item[2]), "%s: desno %.2f, lijevo %.2f, vrh %.2f" % [clip_name, right, left, top])
		_check(_peak(_wedge) < 0.05 and _peak(_brake) == 0.0 and _peak(_pole) == 0.0 and _peak(_jump) == 0.0 and _peak(_tuck) < 0.1,
			"%s: bez lažnih radnji (plug %.2f, spust %.2f, štap %.2f)" % [clip_name, _peak(_wedge), _peak(_tuck), _peak(_pole)])
	_run("zavoji_brzi")
	_check(_peak(_edge) > 0.5, "dublji nagib zareže rub: %.2f" % _peak(_edge))
	_latency()


## Kašnjenje na nagibu od 0 do 12 cm u 0,4 s: vrijeme prelaska polovice u odnosu na stvarni položaj vrata.
func _latency() -> void:
	var body := BodyControl.new()
	var model := BodyModel.new(5)
	var real := -1.0
	var measured := -1.0
	var t := 0.0
	while t < 5.0:
		model.relax()
		model.side = 0.12 * BodyModel.move(t, 3.0, 0.4)
		model.solve(t)
		body.skier_speed = 8.0
		body.update(DT, model.head_pose, model.left_pose, model.right_pose, model.buttons)
		if real < 0.0 and (model.head_pose * BodyControl.NECK - body.neutral_neck).x > 0.06 and body.calibrated:
			real = t
		if measured < 0.0 and body.lateral > 0.06:
			measured = t
		t += DT
	_check(measured - real < 0.05, "kašnjenje mjerenja nagiba %.0f ms" % ((measured - real) * 1000.0))


func _quiet() -> void:
	for clip_name: String in ["mirno", "ljuljanje", "razgledavanje", "naginjanje_glave", "razgovor", "namjestanje", "hod_na_mjestu", "polagano_ustajanje"]:
		_run(clip_name)
		var limit := 0.18 if clip_name == "ljuljanje" else 0.12
		_check(_peak(_steer) < limit, "%s: skretanje najviše %.3f" % [clip_name, _peak(_steer)])
		_check(_peak(_wedge) < 0.05 and _peak(_brake) == 0.0 and _peak(_pole) == 0.0 and _peak(_jump) == 0.0,
			"%s: plug %.2f, štap %.2f, skok %.0f" % [clip_name, _peak(_wedge), _peak(_pole), _peak(_jump)])
		if clip_name != "polagano_ustajanje":
			_check(_peak(_tuck) < 0.12, "%s: spust %.2f" % [clip_name, _peak(_tuck)])


func _actions() -> void:
	_run("odguravanje", null, 2.0)
	_check(absi(_bursts(_pole, 0.05) - 10) <= 1 and _peak(_pole) > 0.55, "odguravanje: %d zamaha, snaga %.2f" % [_bursts(_pole, 0.05), _peak(_pole)])
	_check(_peak(_steer) < 0.15 and _peak(_jump) == 0.0 and _peak(_tuck) < 0.15, "odguravanje: skretanje %.2f, spust %.2f" % [_peak(_steer), _peak(_tuck)])
	# Zamah počinje u u = 0,45 s i traje 0,42 s; najbrži je na polovici.
	var first := 0.0
	for i in _pole.size():
		if _pole[i] > 0.0:
			first = _time[i]
			break
	_check(first > 2.45 and first < 2.45 + 0.42 * 0.62, "prvi zamah javljen %.0f ms nakon početka pokreta" % ((first - 2.45) * 1000.0))
	_run("odguravanje_jednom", null, 2.0)
	_check(_bursts(_pole, 0.05) >= 9 and _peak(_pole) < 0.75, "jedna ruka: %d zamaha, snaga %.2f" % [_bursts(_pole, 0.05), _peak(_pole)])

	_run("spust")
	_check(_mean(_tuck, 4.5, 9.0) > 0.9 and _peak(_tuck, 12.0) < 0.05 and _peak(_tuck, 0.0, 3.0) < 0.05 and _peak(_jump) == 0.0, "spust %.2f" % _mean(_tuck, 4.5, 9.0))
	_run("spust_sjedeci")
	_check(_mean(_tuck, 4.5, 9.0) > 0.85 and _peak(_tuck, 11.5) < 0.1, "spust sjedeći %.2f" % _mean(_tuck, 4.5, 9.0))
	_run("plug_ruke")
	_check(_mean(_wedge, 4.0, 9.0) > 0.85 and _peak(_wedge, 10.5) < 0.05 and _peak(_steer) < 0.12, "plug rukama %.2f" % _mean(_wedge, 4.0, 9.0))
	_run("plug_drske")
	_check(_mean(_wedge, 4.0, 9.0) > 0.9 and _peak(_brake) == 0.0, "plug drškama %.2f" % _mean(_wedge, 4.0, 9.0))
	_run("bocno")
	_check(_mean(_brake, 5.4, 7.2) > 0.95 and _mean(_steer, 5.4, 7.2) > 0.8 and _peak(_brake, 9.0) == 0.0, "bočno zaustavljanje udesno %.2f" % _mean(_brake, 5.4, 7.2))
	_run("skok")
	_check(_bursts(_jump, 0.5) == 1, "skok: %d odraz" % _bursts(_jump, 0.5))
	var release := 0.0
	for i in range(1, _jump.size()):
		if _jump[i - 1] > 0.5 and _jump[i] < 0.5:
			release = _time[i]
	_check(release > 4.68 and release < 4.92, "odraz u %.2f s (tijelo ispruženo oko 4,80)" % release)

	var stick := BodyControl.new()
	stick.mode = BodyControl.Mode.STICK
	_run("palica", stick)
	_check(_peak(_steer) > 0.85 and _mean(_steer, 2.5, 4.5) > 0.3 and _mean(_tuck, 12.5, 13.5) > 0.9, "palica %.2f" % _peak(_steer))
	stick = BodyControl.new()
	stick.mode = BodyControl.Mode.STICK
	_run("palica_jednom_rukom", stick)
	_check(_peak(_steer) > 0.85 and _peak(_pole, 2.0, 2.4) > 0.8 and _peak(_brake) == 0.0, "palica jednom rukom %.2f" % _peak(_steer))


func _robustness() -> void:
	_run("lose_umjeravanje")
	_check(_peak(_steer, 7.0) < 0.12 and _peak(_tuck, 4.0) < 0.05, "loše umjeravanje: skretanje nakon 5 s %.2f" % _peak(_steer, 7.0))
	_run("dugi_zavoj")
	_check(_mean(_steer, 3.6, 7.8) > 0.75 and _peak(_steer, 8.7) < 0.15, "dug zavoj %.2f, povratak %.2f" % [_mean(_steer, 3.6, 7.8), _peak(_steer, 8.7)])
	_run("korak")
	var blip := 0.0
	for i in _steer.size():
		blip += absf(_steer[i]) * DT
	_check(blip < 0.55 and _peak(_steer, 6.4) < 0.12, "korak u stranu: ukupno %.2f s skretanja, poslije %.2f" % [blip, _peak(_steer, 6.4)])
	_run("gubitak_rucice")
	_check(_mean(_steer, 5.6, 7.4) < -0.3 and _peak(_wedge) == 0.0 and _peak(_pole) == 0.0, "gubitak ručice: zavoj se nastavlja %.2f" % _mean(_steer, 5.6, 7.4))
	_run("gubitak_glave")
	_check(_peak(_steer, 6.6, 6.95) < 0.02, "gubitak praćenja glave smiri skretanje: %.3f" % _peak(_steer, 6.6, 6.95))
	_run("zavoji", null, 8.0, 60.0)
	_check(_peak(_steer, 50.0) > 0.7 and absf(_mean(_steer, 26.0, 56.0)) < 0.06, "sredina ne bježi u minuti zavoja: %.3f" % _mean(_steer, 26.0, 56.0))
	# Igrač smije biti okrenut bilo kamo u sobi.
	var body := BodyControl.new()
	var model := BodyModel.new(9)
	var room := Transform3D(Basis(Vector3.UP, 2.2), Vector3(0.8, 0.0, -0.5))
	var best := 0.0
	var t := 0.0
	while t < 4.0:
		model.relax()
		model.side = 0.12 * BodyModel.move(t, 2.0, 0.5)
		model.solve(t)
		best = body.update(DT, room * model.head_pose, room * model.left_pose, room * model.right_pose, model.buttons).steer
		t += DT
	_check(best > 0.7, "okrenut u sobi: %.2f" % best)


func _clip_file() -> void:
	var clip := PoseLibrary.build("zavoji", 3.0)
	var path := "user://snimke/provjera.json"
	_check(clip.save(path) == OK, "snimka zapisana")
	var copy := PoseClip.load_file(path)
	clip.sample(2.5)
	copy.sample(2.5)
	_check(copy.count == clip.count and copy.head.is_equal_approx(clip.head) and copy.right_valid, "snimka pročitana jednako")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
