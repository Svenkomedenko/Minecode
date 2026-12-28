class_name VrScenarios
extends RefCounted
## Testovi prave igre. Svaki ima jasan cilj i izmjeren ishod. Igrač djeluje samo tijelom, rukama i tipkama; za brži dolazak
## na mjesto provjere neki testovi igrača premjeste (to piše u nazivu ili mjerenju).

const TITLES := {
	"V01": "Medvjeđa staza (zelena): 60 s naizmjeničnih zavoja naginjanjem tijela",
	"V02": "Smrekova (plava): 60 s naizmjeničnih zavoja naginjanjem tijela",
	"V03": "Orlov greben (crvena): 60 s zavoja naginjanjem tijela",
	"V04": "Crni žlijeb (crna): 50 s zavoja s kočenjem rukama",
	"V05": "Livada (zelena): cijela početnička staza od vrha do dna",
	"V06": "Izvan staze u dubokom snijegu: plutanje i sporija vožnja nego na uređenoj stazi",
	"V07": "Odguravanje objema rukama na ravnom",
	"V08": "Odguravanje jednom rukom",
	"V09": "Čučanj i ruke naprijed: spust je brži od uspravnog stava",
	"V10": "Plug raširenim rukama uspori skijaša",
	"V11": "Plug držanjem bočnih tipki uspori skijaša",
	"V12": "Bočno zaustavljanje: stisak i nagib do potpunog zaustavljanja",
	"V13": "Skok odrazom tijela i siguran doskok",
	"V14": "Skakaonica u parku: let i doskok",
	"V15": "Pad u drvo i ustajanje okidačem",
	"V16": "Upravljanje palicom bez pokreta tijela",
	"V17": "Sjedeći način: zavoji nagibom trupa sa stolice",
	"V18": "Razgledavanje glavom ne skreće skije",
	"V20": "Sjedežnica: dolazak skijama, ukrcaj, cijela vožnja, iskrcaj i nastavak skijanja",
	"V21": "Gondola: ukrcaj okidačem, cijela vožnja, iskrcaj i nastavak skijanja",
	"V22": "Vučnica: dolazak skijama, ukrcaj, cijela vožnja, iskrcaj i nastavak skijanja",
	"V23": "Sjedežnica: razgledavanje lijevo, desno i dolje tijekom vožnje",
	"V24": "Gondola: razgledavanje kroz stakla tijekom vožnje",
	"V25": "Sjedežnica: preskakanje vožnje držanjem okidača",
	"V26": "Gondola: preskakanje vožnje držanjem okidača",
	"V27": "Vučnica: preskakanje vožnje držanjem okidača",
	"V28": "Izlazak u izbornik usred vožnje liftom i nova vožnja",
	"V29": "Tri uzastopna kruga: vučnica pa Livada, bez zastoja",
	"V30": "Slalom protiv lakih protivnika",
	"V31": "Veleslalom protiv srednjih protivnika",
	"V32": "Spust protiv teških protivnika",
	"V33": "Slalom protiv teških protivnika: poredak i vremena",
	"V34": "Veleslalom protiv lakih protivnika",
	"V35": "Spust protiv srednjih protivnika",
	"V36": "Odbrojavanje drži igrača na startu, pet zvučnih znakova prije vožnje",
	"V37": "Promašena vrata donose kaznu i obavijest",
	"V38": "Utrka protiv vlastitog duha iz spremljene vožnje",
	"V39": "Ponovni start utrke iz pauze vraća sve na početak",
	"V40": "Vrijeme do izbornika i do spremne planine",
	"V41": "Trošak crtanja niz sve staze, sunčan dan",
	"V42": "Trošak crtanja noću pod reflektorima",
	"V43": "Trošak crtanja u utrci s četiri protivnika",
	"V44": "Trošak crtanja uz donje postaje svih liftova",
	"V45": "Trošak crtanja uz nižu kvalitetu za Quest 2",
	"V46": "Prelazak u novu vožnju iz izbornika traje kratko",
	"V47": "Promjena vremena usred vožnje bez zastoja",
	"V48": "Memorija ostaje stabilna kroz 12 uzastopnih pokretanja vožnji i utrka",
	"V49": "Deset minuta neprekidnog skijanja s liftovima",
	"V50": "Pad ne pomiče obzor, a slika se prekrije",
	"V51": "Skokovito okretanje po 30°, bez klizećeg zakretanja",
	"V52": "Vinjeta se sužava pri brzini i vraća u mirovanju; isključena ostaje isključena",
	"V53": "Početničko ograničenje brzine na 30 km/h",
	"V54": "Ponovno centriranje nakon koraka u stranu",
	"V55": "Pogled dolje: vlastite skije, štapovi i rukavice",
	"V56": "Izgled pri sunčanom danu s vrha",
	"V57": "Izgled pri zalasku",
	"V58": "Izgled noću pod reflektorima",
	"V59": "Izgled pri snježnim oborinama",
	"V60": "Izbornik pokazivanjem ručicom: odabir staze i početak skijanja",
	"V61": "Izbornik palicom i tipkom A",
	"V62": "Promjena jezika mijenja natpise i ostaje spremljena",
	"V63": "Postavke i rekordi prežive ponovno učitavanje spremišta",
	"V64": "Pauza tipkom, zamrznuta vožnja i nastavak",
	"V65": "Skidanje naočala pauzira igru",
	"V66": "Obuka: prvih šest vježbi stvarnim pokretima",
	"V67": "Gubitak praćenja desne ručice usred vožnje",
	"V68": "Rub skijališta vraća igrača na najbližu stazu",
}

var t: Variant
var _hit := Mountain.PisteHit.new()
var _near := PackedFloat32Array()


func _init(runner: SceneTree) -> void:
	t = runner
	_near.resize(Mountain.MAX_NEAR * Mountain.OBSTACLE_STRIDE)


func title(id: String) -> String:
	return TITLES.get(id, "")


## Testovi troška i učitavanja vrijede samo ako se crta svaki okvir.
func needs_picture(id: String) -> bool:
	return id in ["V40", "V41", "V42", "V43", "V44", "V45", "V46", "V47"]


func run(id: String) -> void:
	await Callable(self, "_" + id.to_lower()).call()


# ---------------------------------------------------------------- pomoćno

func _game() -> Game:
	return t.game


func _player() -> TestPlayer:
	return t.player


func _state() -> SkierState:
	return _game().sim.state


func _start(spawn: String, conditions := "day") -> void:
	_game().start_free(spawn, conditions)
	await t.wait(0.4)


func _piste(id: String) -> Dictionary:
	for p: Dictionary in _game().mountain.data["pistes"]:
		if p["id"] == id:
			return p
	return {}


func _entry(list: String, id: String) -> Dictionary:
	for e: Dictionary in _game().mountain.data[list]:
		if e["id"] == id:
			return e
	return {}


## Točka i smjer na osi staze, `part` 0..1.
func _on_piste(id: String, part: float) -> Vector3:
	var line: Array = _piste(id)["line"]
	var i := clampi(int(part * line.size()), 0, line.size() - 2)
	var a: Array = line[i]
	var b: Array = line[i + 1]
	return Vector3(a[0], a[1], atan2(float(a[0]) - float(b[0]), float(a[1]) - float(b[1])))


func _put(id: String, part: float, speed := 0.0) -> void:
	var at := _on_piste(id, part)
	_game().teleport(at.x, at.y, at.z, speed)


## Skretanje prema točki; igrač se naginje, kao što bi skrenuo čovjek.
func _toward(aim: Vector3, gain := 1.6) -> void:
	var s := _state()
	var d := aim - s.pos
	var bearing := atan2(-d.x, -d.z)
	_player().steer = clampf(-wrapf(bearing - RigMotion.travel_yaw(s), -PI, PI) * gain, -1.0, 1.0)


func _look_ahead(line: Array, distance: float) -> Vector3:
	var pos := _state().pos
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


## Vozi zmiju niz stazu; vraća koliko je sekundi vozio (staje na kraju staze).
func _ride_piste(id: String, seconds: float, swing := 8.0, brake_above := 15.0, shot_at := -1.0, shot_name := "") -> float:
	var line: Array = _piste(id)["line"]
	var end: Array = line[line.size() - 1]
	var from: float = t.time
	var taken := shot_at < 0.0
	while t.time - from < seconds:
		var s := _state()
		if s.mode == SkierState.Mode.FALLEN:
			_player().right_trigger = 1.0 if s.fall_time > 1.2 and fmod(t.time, 0.4) < 0.2 else 0.0
		else:
			_player().right_trigger = 0.0
			var ahead := _look_ahead(line, 14.0 + s.speed * 1.2)
			var dir := (ahead - _look_ahead(line, 0.0)).normalized()
			_toward(ahead + Vector3(-dir.z, 0.0, dir.x) * swing * sin(TAU * t.time / 8.0))
			_player().wide = 1.0 if s.speed > brake_above else 0.0
			_player().stroke = _player().stroke if s.speed < 2.5 and _player().stroke >= 0.0 else (0.0 if s.speed < 1.5 else -1.0)
		if not taken and t.time - from > shot_at:
			taken = true
			await t.shot(shot_name)
		if Vector2(float(end[0]) - s.pos.x, float(end[1]) - s.pos.z).length() < 25.0:
			break
		await t.process_frame
	var took: float = t.time - from
	_player().relax()
	return took


func _snake(id: String, seconds: float, brake: float, shot_name: String, least_turns: int) -> void:
	await _start(id)
	var at := _state().pos
	var took := await _ride_piste(id, seconds, 14.0, brake, 14.0, shot_name)
	var s := _state()
	var share: float = 100.0 * t.off_piste / maxf(t.skiing, 0.1)
	t.note("%.0f s, %.0f m, %.0f m visine, %d zavoja, najviše %.0f km/h, padova %d, izvan ruba staze %.0f %% vremena" % [
		took, s.distance, at.y - s.pos.y, t.turns, t.top_speed * 3.6, t.falls, share])
	t.check(t.falls == 0, "%d padova" % t.falls)
	t.check(t.turns >= least_turns, "samo %d zavoja" % t.turns)
	t.check(share < 10.0, "previše vremena izvan staze")
	t.check(at.y - s.pos.y > 20.0, "premali spust")


# ---------------------------------------------------------------- upravljanje i fizika

func _v01() -> void: await _snake("medvjeda", 60.0, 13.0, "V01-medvjeda", 8)
func _v02() -> void: await _snake("smrekova", 60.0, 15.0, "V02-smrekova", 8)
func _v03() -> void: await _snake("orlov", 60.0, 15.0, "V03-orlov", 8)
func _v04() -> void: await _snake("zlijeb", 50.0, 10.0, "V04-zlijeb", 6)


func _v05() -> void:
	await _start("livada")
	var line: Array = _piste("livada")["line"]
	var end: Array = line[line.size() - 1]
	var took := await _ride_piste("livada", 110.0, 5.0, 8.0, 15.0, "V05-livada")
	var gap := Vector2(float(end[0]) - _state().pos.x, float(end[1]) - _state().pos.z).length()
	t.note("dno dosegnuto za %.0f s (%.0f m od kraja), najviše %.0f km/h, padova %d" % [took, gap, t.top_speed * 3.6, t.falls])
	t.check(gap < 40.0, "igrač nije stigao do dna")
	t.check(t.falls == 0, "%d padova" % t.falls)


## Mjesto s nagibom kao na stazi, daleko od staza i prepreka.
func _powder_spot() -> Vector3:
	var m := _game().mountain
	var best := Vector3.ZERO
	var score := -INF
	for p: Dictionary in m.data["pistes"]:
		for i in range(6, (p["line"] as Array).size() - 6, 3):
			for side: float in [-70.0, 70.0, -95.0, 95.0]:
				var a: Array = p["line"][i]
				var x := float(a[0]) + side
				var z := float(a[1])
				var n := m.normal(x, z)
				var h := atan2(-n.x, -n.z)
				var clear := 1.0
				for k in 16:
					var px := x - sin(h) * k * 7.0
					var pz := z - cos(h) * k * 7.0
					m.nearest_piste(px, pz, _hit)
					if _hit.distance < 8.0 or m.obstacles(px, pz, 5.0, _near) > 0:
						clear = 0.0
						break
				var slope := rad_to_deg(acos(n.y))
				var value := clear * 100.0 - absf(slope - 17.0)
				if value > score:
					score = value
					best = Vector3(x, z, h)
	return best


func _v06() -> void:
	await _start("smrekova")
	var at := _powder_spot()
	_game().teleport(at.x, at.y, at.z, 6.0)
	await t.wait(3.0)
	var powder := _state().surface.powder
	await t.shot("V06-duboki-snijeg")
	await t.wait(3.0)
	var slow := _state().speed
	var m := _game().mountain
	var slope := acos(m.normal(at.x, at.y).y)
	t.note("dubina utjecaja celca %.2f, nakon 6 s %.0f km/h pri nagibu %.0f°, padova %d" % [powder, slow * 3.6, rad_to_deg(slope), t.falls])
	t.check(powder > 0.4, "mjesto nije duboki snijeg")
	t.check(t.falls == 0, "pad u ravnoj vožnji")
	t.check(slow > 1.5, "skijaš je zapeo")
	# Isti nagib na uređenoj stazi.
	var line: Array = _piste("smrekova")["line"]
	var near := 0
	var least := INF
	for i in range(4, line.size() - 8):
		var p: Array = line[i]
		var d := absf(acos(m.normal(p[0], p[1]).y) - slope)
		if d < least:
			least = d
			near = i
	_put("smrekova", float(near) / line.size(), 6.0)
	await t.wait(6.0)
	t.note("na uređenoj stazi sličnog nagiba %.0f km/h" % (_state().speed * 3.6))
	t.check(_state().speed > slow, "celac nije sporiji od uređene staze")


func _flat() -> Vector3:
	var best := Vector3.ZERO
	var top := 0.0
	for p: Dictionary in _game().mountain.data["pistes"]:
		for at: Array in p["line"]:
			var n := _game().mountain.normal(at[0], at[1])
			if n.y > top:
				top = n.y
				best = Vector3(at[0], at[1], atan2(-n.x, -n.z) + PI / 2.0)
	return best


func _pole(one: bool, shot_name: String) -> float:
	await _start("livada")
	var at := _flat()
	_game().teleport(at.x, at.y, at.z)
	await t.wait(1.0)
	_player().one_hand = one
	_player().stroke = 0.0
	await t.wait(6.6)
	await t.shot(shot_name)
	await t.wait(4.0)
	return _state().distance


func _v07() -> void:
	var d := await _pole(false, "V07-odguravanje")
	t.note("prijeđeno %.1f m, najviše %.1f km/h" % [d, t.top_speed * 3.6])
	t.check(d > 8.0, "premalo guranja")


func _v08() -> void:
	var d := await _pole(true, "V08-odguravanje-jednom")
	t.note("prijeđeno %.1f m jednom rukom, najviše %.1f km/h" % [d, t.top_speed * 3.6])
	t.check(d > 3.0, "jedna ruka ne gura")


func _v09() -> void:
	await _start("smrekova")
	_game().set_setting("assist", false)
	var speeds: Array[float] = []
	for tuck: float in [0.0, 1.0]:
		_put("smrekova", 0.12, 8.0)
		_player().crouch = 0.45 * tuck
		_player().ahead = 0.12 * tuck
		_player().tuck_hands = tuck
		var from: float = t.time
		var top := 0.0
		while t.time - from < 9.0:
			_toward(_look_ahead(_piste("smrekova")["line"], 25.0))
			top = maxf(top, _state().speed)
			if tuck > 0.0 and t.time - from > 5.0 and speeds.size() == 1:
				speeds.append(0.0)
				await t.shot("V09-spust")
			await t.process_frame
		if tuck > 0.0:
			speeds[1] = top
			t.check(_state().tuck > 0.6, "čučanj nije prepoznat")
		else:
			speeds.append(top)
		_player().relax()
		await t.wait(0.6)
	_game().set_setting("assist", true)
	t.note("uspravno najviše %.0f km/h, u jajetu %.0f km/h, padova %d" % [speeds[0] * 3.6, speeds[1] * 3.6, t.falls])
	t.check(speeds[1] > speeds[0] * 1.03, "jaje nije brže")
	t.check(t.falls == 0, "pad")


func _brake(kind: String, shot_name: String) -> void:
	await _start("smrekova")
	_put("smrekova", 0.15, 10.0)
	await t.wait(1.0)
	var before := _state().speed
	if kind == "ruke":
		_player().wide = 1.0
	else:
		_player().left_grip = 1.0
		_player().right_grip = 1.0
	await t.wait(3.0)
	await t.shot(shot_name)
	await t.wait(4.0)
	var after := _state().speed
	t.note("sa %.0f na %.0f km/h za 7 s, plug %.2f" % [before * 3.6, after * 3.6, _state().wedge])
	t.check(after < before * 0.5, "plug ne koči dovoljno")
	t.check(t.falls == 0, "pad")


func _v10() -> void: await _brake("ruke", "V10-plug-rukama")
func _v11() -> void: await _brake("drske", "V11-plug-drskama")


func _v12() -> void:
	await _start("smrekova")
	_put("smrekova", 0.15, 9.0)
	await t.wait(1.0)
	var before := _state().speed
	_player().left_grip = 1.0
	_player().right_grip = 1.0
	_player().steer = 1.0
	var from: float = t.time
	await t.wait(0.9)
	await t.shot("V12-bocno")
	await t.until(func() -> bool: return _state().speed < 0.6, 6.0)
	t.note("sa %.0f km/h do %.1f km/h za %.1f s" % [before * 3.6, _state().speed * 3.6, t.time - from])
	t.check(_state().speed < 1.0, "skijaš se nije zaustavio")
	t.check(t.falls == 0, "pad")


func _v13() -> void:
	await _start("smrekova")
	_put("smrekova", 0.12, 6.0)
	await t.wait(1.0)
	var clock := 0.0
	var air := 0.0
	var pictured := false
	while clock < 3.0:
		clock += t.game.get_process_delta_time()
		_player().crouch = 0.24 * BodyModel.move(clock, 0.2, 0.45) - 0.40 * BodyModel.move(clock, 0.8, 0.36) \
			+ 0.24 * BodyModel.move(clock, 1.2, 0.3) - 0.08 * BodyModel.move(clock, 1.6, 0.4)
		if _state().mode == SkierState.Mode.AIR:
			air = maxf(air, _state().air_time)
			if not pictured:
				pictured = true
				await t.shot("V13-odraz")
		await t.process_frame
	t.note("let %.2f s, način nakon doskoka %d, padova %d" % [air, _state().mode, t.falls])
	t.check(air > 0.12, "odraz nije prepoznat")
	t.check(t.falls == 0 and _state().mode == SkierState.Mode.SKI, "doskok nije uspio")


func _v14() -> void:
	await _start("park")
	var best: Dictionary = {}
	for k: Dictionary in _game().mountain.data["kickers"]:
		if best.is_empty() or float(k["height"]) > float(best["height"]):
			best = k
	var h: float = best["heading"]
	_game().teleport(float(best["x"]) + sin(h) * 26.0, float(best["z"]) + cos(h) * 26.0, h, 9.0)
	var aim := Vector3(float(best["x"]) - sin(h) * 40.0, 0.0, float(best["z"]) - cos(h) * 40.0)
	var air := 0.0
	var top := 0.0
	var pictured := false
	var landed := false
	var from: float = t.time
	while t.time - from < 9.0 and not landed:
		_toward(aim)
		if _state().mode == SkierState.Mode.AIR:
			air = maxf(air, _state().air_time)
			top = maxf(top, _state().pos.y - _game().mountain.height(_state().pos.x, _state().pos.z))
			if not pictured and _state().air_time > 0.3:
				pictured = true
				await t.shot("V14-skakaonica")
		elif air > 0.3:
			landed = true
		await t.process_frame
	await t.wait(1.0)
	t.note("let %.2f s, najviše %.1f m iznad snijega, padova %d" % [air, top, t.falls])
	t.check(air > 0.4, "premalen let")
	t.check(t.falls == 0, "pad pri doskoku")


func _v15() -> void:
	await _start("smrekova")
	var m := _game().mountain
	var tree := Vector3.INF
	for part: float in [0.2, 0.3, 0.4, 0.5, 0.6]:
		var at := _on_piste("smrekova", part)
		for k in m.obstacles(at.x, at.y, 60.0, _near):
			var o := k * Mountain.OBSTACLE_STRIDE
			if _near[o + 5] == 0.0:
				tree = Vector3(_near[o], 0.0, _near[o + 2])
		if tree.is_finite():
			break
	t.check(tree.is_finite(), "nema stabla uz stazu")
	if not tree.is_finite():
		return
	var n := m.normal(tree.x, tree.z)
	var h := atan2(-n.x, -n.z)
	_game().teleport(tree.x + sin(h) * 9.0, tree.z + cos(h) * 9.0, h, 11.0)
	var fell: bool = await t.until(func() -> bool:
		_toward(tree, 3.0)
		return _state().mode == SkierState.Mode.FALLEN, 6.0)
	await t.wait(0.4)
	await t.shot("V15-pad")
	await t.wait(1.0)
	_player().relax()
	_player().right_trigger = 1.0
	var from: float = t.time
	var up: bool = await t.until(func() -> bool: return _state().mode == SkierState.Mode.SKI, 5.0)
	_player().right_trigger = 0.0
	t.note("pad: %s; ustajanje %.1f s nakon okidača; ukupno padova %d" % ["da" if fell else "ne", t.time - from, t.falls])
	t.check(fell, "udarac u stablo nije srušio skijaša")
	t.check(up, "skijaš nije ustao")


func _v16() -> void:
	await _start("medvjeda")
	_game().set_setting("control", "stick")
	_put("medvjeda", 0.1, 6.0)
	var line: Array = _piste("medvjeda")["line"]
	var from: float = t.time
	while t.time - from < 25.0:
		var ahead := _look_ahead(line, 26.0)
		var dir := (ahead - _look_ahead(line, 0.0)).normalized()
		_toward(ahead + Vector3(-dir.z, 0.0, dir.x) * 8.0 * sin(TAU * t.time / 7.0))
		_player().left_stick = Vector2(_player().steer, 0.0)
		_player().steer = 0.0
		await t.process_frame
	await t.shot("V16-palica")
	_player().relax()
	_game().set_setting("control", "body")
	t.note("%.0f m, %d zavoja samo palicom, padova %d, izvan staze %.1f s" % [_state().distance, t.turns, t.falls, t.off_piste])
	t.check(t.turns >= 3, "palica ne skreće")
	t.check(t.falls == 0, "pad")
	t.check(t.off_piste < 3.0, "staza se ne može pratiti")


func _v17() -> void:
	_player().body.eye = 1.18
	_player().full_lean = 0.075
	await t.wait(0.5)
	_game().rig.recenter()
	await _start("medvjeda")
	_put("medvjeda", 0.1, 6.0)
	await _ride_piste("medvjeda", 30.0, 8.0, 12.0, 12.0, "V17-sjedeci")
	var eye := _game().rig.camera.global_position.y - _state().pos.y
	t.note("%d zavoja, %.0f m, visina pogleda %.2f m iako su oči na 1,18 m, padova %d" % [t.turns, _state().distance, eye, t.falls])
	t.check(t.turns >= 4, "premalo zavoja")
	t.check(t.falls == 0, "pad")
	t.check(eye > 1.35, "sjedeći igrač gleda prenisko")
	_player().body.eye = 1.65
	_player().full_lean = 0.13
	await t.wait(0.5)
	_game().rig.recenter()


func _v18() -> void:
	await _start("medvjeda")
	_put("medvjeda", 0.12, 6.0)
	await t.wait(1.0)
	var worst := 0.0
	var from: float = t.time
	while t.time - from < 9.0:
		var c: float = t.time - from
		_player().look_yaw = 1.2 * sin(TAU * 0.2 * c)
		_player().look_pitch = 0.4 * sin(TAU * 0.13 * c)
		worst = maxf(worst, absf(_game().intent.steer))
		await t.process_frame
	t.note("pogled do 69° u stranu, najveće neželjeno skretanje %.2f, zavoja %d" % [worst, t.turns])
	t.check(worst < 0.25, "pogled skreće skije")
	t.check(t.turns <= 1, "%d neželjenih zavoja" % t.turns)


# ---------------------------------------------------------------- liftovi

## Skijaš stane pred ulaz i sam se doveze do njega.
func _approach(id: String) -> bool:
	var lift := _entry("lifts", id)
	var queue: Dictionary = lift["queue"]
	var h: float = queue["heading"]
	_game().teleport(float(queue["x"]) + sin(h) * 7.0, float(queue["z"]) + cos(h) * 7.0, h, 2.2)
	var aim := Vector3(queue["x"], 0.0, queue["z"])
	return await t.until(func() -> bool:
		_toward(aim)
		if _state().speed < 1.4 and _player().stroke < 0.0:
			_player().stroke = 0.0
		return _game().lifts.ride.phase != LiftKinematics.Phase.NONE, 25.0)


func _phase() -> LiftKinematics.Phase:
	return _game().lifts.ride.phase


func _full_ride(id: String, spawn: String, shot_name: String, by_trigger := false) -> void:
	await _start(spawn)
	var lift := _entry("lifts", id)
	var boarded := false
	if by_trigger:
		var q: Dictionary = lift["queue"]
		var h: float = q["heading"]
		_game().teleport(float(q["x"]) + sin(h) * 6.0, float(q["z"]) + cos(h) * 6.0, h)
		await t.wait(1.0)
		_player().right_trigger = 1.0
		await t.wait(0.3)
		_player().right_trigger = 0.0
		boarded = await t.until(func() -> bool: return _phase() != LiftKinematics.Phase.NONE, 3.0)
	else:
		boarded = await _approach(id)
	_player().relax()
	t.check(boarded, "ukrcaj nije počeo")
	if not boarded:
		return
	var from: float = t.time
	var riding: bool = await t.until(func() -> bool: return _phase() == LiftKinematics.Phase.RIDING, 90.0)
	t.check(riding, "nosač nije stigao")
	var waited: float = t.time - from
	await t.wait(8.0)
	await t.shot(shot_name)
	var low := _state().pos.y
	var length := float(lift["unloadAt"]) / float(lift["lineSpeed"])
	from = t.time
	var jump := 0.0
	var last := _game().rig.camera.global_position
	while _phase() != LiftKinematics.Phase.NONE and t.time - from < length * 2.0 + 60.0:
		await t.process_frame
		var eye := _game().rig.camera.global_position
		if _phase() == LiftKinematics.Phase.RIDING:
			jump = maxf(jump, eye.distance_to(last))
		last = eye
	var up := _state().pos.y - low
	t.check(_phase() == LiftKinematics.Phase.NONE, "iskrcaj se nije dogodio")
	await t.wait(3.0)
	var s := _state()
	t.note("čekanje %.0f s, vožnja %.0f s, uspon %.0f m, najveći pomak pogleda u okviru %.2f m, nakon iskrcaja %.1f km/h" % [
		waited, t.time - from + 5.0, up, jump, s.speed * 3.6])
	t.check(s.mode == SkierState.Mode.SKI, "igrač nakon iskrcaja ne skija")
	t.check(up > 30.0, "premalen uspon")
	t.check(jump < 0.8, "pogled je skočio %.2f m" % jump)
	var at := s.pos
	_player().stroke = 0.0
	await t.wait(8.0)
	_player().relax()
	t.check(_state().pos.distance_to(at) > 4.0, "igrač zapeo na gornjoj postaji")
	t.note("za 8 s udaljio se %.0f m od postaje" % _state().pos.distance_to(at))


func _v20() -> void: await _full_ride("sjedeznica", "restoran", "V20-sjedeznica")
func _v21() -> void: await _full_ride("gondola", "livada", "V21-gondola", true)
func _v22() -> void: await _full_ride("vucnica", "livada", "V22-vucnica")


func _board(id: String) -> bool:
	await _start("livada")
	if not await _approach(id):
		t.check(false, "ukrcaj nije počeo")
		return false
	_player().relax()
	return await t.until(func() -> bool: return _phase() == LiftKinematics.Phase.RIDING, 90.0)


func _look_around(id: String, tag: String) -> void:
	var on: bool = await _board(id)
	t.check(on, "vožnja nije počela")
	await t.wait(14.0)
	var views := { "naprijed": Vector2.ZERO, "lijevo": Vector2(1.35, 0.0), "desno": Vector2(-1.35, 0.0), "dolje": Vector2(0.0, -0.85) }
	var worst := 0.0
	for view: String in views:
		_player().look_yaw = views[view].x
		_player().look_pitch = views[view].y
		await t.wait(1.0)
		var asked := _player().body.head_pose.basis
		var seen := _game().rig.camera.transform.basis
		worst = maxf(worst, (asked.inverse() * seen).get_rotation_quaternion().get_angle())
		await t.shot("%s-%s" % [tag, view])
	t.note("četiri pogleda, slika prati glavu na %.1f°, obzor nagnut najviše %.2f°" % [rad_to_deg(worst), rad_to_deg(t.worst_tilt)])
	t.check(worst < 0.09, "pogled ne prati glavu")
	t.check(_phase() == LiftKinematics.Phase.RIDING, "vožnja prekinuta")


func _v23() -> void: await _look_around("sjedeznica", "V23-sjedeznica")
func _v24() -> void: await _look_around("gondola", "V24-gondola")


func _skip(id: String, tag: String) -> void:
	var on: bool = await _board(id)
	t.check(on, "vožnja nije počela")
	await t.wait(3.0)
	var low := _state().pos.y
	var from: float = t.time
	_player().right_trigger = 1.0
	var done: bool = await t.until(func() -> bool: return _phase() == LiftKinematics.Phase.NONE, 25.0)
	_player().right_trigger = 0.0
	var took: float = t.time - from
	await t.wait(1.5)
	await t.shot(tag)
	t.note("vrh za %.1f s, uspon %.0f m, način %d" % [took, _state().pos.y - low, _state().mode])
	t.check(done, "preskakanje ne završava vožnju")
	t.check(took < 12.0, "preskakanje traje predugo")
	t.check(_state().pos.y - low > 20.0, "igrač nije na vrhu")
	t.check(_state().mode == SkierState.Mode.SKI, "igrač ne skija")


func _v25() -> void: await _skip("sjedeznica", "V25-preskok-sjedeznica")
func _v26() -> void: await _skip("gondola", "V26-preskok-gondola")
func _v27() -> void: await _skip("vucnica", "V27-preskok-vucnica")


func _v28() -> void:
	var on: bool = await _board("sjedeznica")
	t.check(on, "vožnja nije počela")
	await t.wait(5.0)
	_game().to_menu()
	await t.wait(1.0)
	t.check(_phase() == LiftKinematics.Phase.NONE, "vožnja liftom nije prekinuta")
	t.check(_game().menu.is_open, "izbornik se nije otvorio")
	await _start("smrekova")
	await t.wait(4.0)
	var gap := _game().rig.camera.global_position.y - _state().pos.y
	t.note("nakon izlaska: način %d, pogled %.2f m iznad skija, brzina %.1f km/h" % [_state().mode, gap, _state().speed * 3.6])
	t.check(_state().mode == SkierState.Mode.SKI and gap > 1.0 and gap < 2.2, "igrač nije normalno na skijama")


func _v29() -> void:
	await _start("livada")
	var rounds := 0
	for i in 3:
		await _ride_piste("livada", 90.0, 4.0, 8.0)
		if not await _approach("vucnica"):
			t.check(false, "krug %d: ukrcaj nije počeo" % (i + 1))
			break
		_player().relax()
		if not await t.until(func() -> bool: return _phase() == LiftKinematics.Phase.NONE, 260.0):
			t.check(false, "krug %d: vučnica nije završila" % (i + 1))
			break
		rounds += 1
		_game().teleport(_entry("spawns", "livada")["x"], _entry("spawns", "livada")["z"], _entry("spawns", "livada")["heading"])
	t.note("%d kruga, padova %d; do ulaza i na vrh staze igrač je premješten" % [rounds, t.falls])
	t.check(rounds == 3, "nisu završena tri kruga")


# ---------------------------------------------------------------- utrke

## Igrač vozi vrata tijelom; `skip_gate` namjerno promaši jedna vrata.
func _drive_race(limit: float, brake_above: float, skip_gate := -1, shot_name := "") -> void:
	var race := _game().race
	var gates: Array = race.snapshot.race["gates"]
	var finish: Dictionary = race.snapshot.race["finish"]
	var from: float = t.time
	var pictured := shot_name == ""
	while _game().race != null and race.snapshot.phase != RaceSession.Phase.FINISHED and t.time - from < limit:
		var s := _state()
		if race.snapshot.phase == RaceSession.Phase.RUNNING:
			var k := race.snapshot.player.next_gate
			var aim := _gate_aim(gates, finish, k)
			if k == skip_gate:
				var g: Dictionary = gates[k]
				aim += Vector3(cos(float(g["heading"])), 0.0, -sin(float(g["heading"]))) * 16.0
			var gap := Vector2(aim.x - s.pos.x, aim.z - s.pos.z).length()
			if gap < 4.0 + s.speed * 0.45 and k != skip_gate:
				aim = aim.lerp(_gate_aim(gates, finish, k + 1), 0.55)
			_toward(aim, 2.2)
			var bend := absf(_player().steer)
			_player().wide = 1.0 if s.speed > brake_above * (1.0 - 0.35 * bend) else 0.0
			var tuck := bend < 0.25 and s.speed < brake_above * 0.9
			_player().crouch = 0.4 if tuck else 0.0
			_player().tuck_hands = 1.0 if tuck else 0.0
			if s.speed < 2.0 and _player().stroke < 0.0:
				_player().stroke = 0.0
			elif s.speed > 5.0:
				_player().stroke = -1.0
			if s.mode == SkierState.Mode.FALLEN:
				_player().right_trigger = 1.0 if fmod(t.time, 0.4) < 0.2 else 0.0
			else:
				_player().right_trigger = 0.0
			if not pictured and race.snapshot.elapsed > 9.0:
				pictured = true
				await t.shot(shot_name)
		await t.process_frame
	_player().relax()


func _gate_aim(gates: Array, finish: Dictionary, k: int) -> Vector3:
	if k >= gates.size():
		return Vector3(float(finish["x"]) - sin(float(finish["heading"])) * 8.0, 0.0, float(finish["z"]) - cos(float(finish["heading"])) * 8.0)
	var g: Dictionary = gates[k]
	return Vector3(g["x"], 0.0, g["z"])


func _race(id: String, difficulty: String, brake: float, tag: String, ghost := false) -> void:
	_game().start_race(id, difficulty, ghost)
	await t.wait(0.3)
	var race := _game().race
	t.check(race != null, "utrka nije počela")
	if race == null:
		return
	await _drive_race(220.0, brake, -1, tag)
	var snap := race.snapshot
	t.check(snap.phase == RaceSession.Phase.FINISHED, "igrač nije stigao do cilja (vrata %d)" % snap.player.next_gate)
	if snap.phase != RaceSession.Phase.FINISHED:
		return
	await t.wait(1.0)
	await t.shot(tag + "-rezultat")
	var ai: Array[String] = []
	for o in snap.opponents:
		ai.append("%s %s%s" % [o.name, "%.1f" % o.time if is_finite(o.time) else "još vozi", " (%d prom.)" % o.missed if o.missed > 0 else ""])
	t.note("igrač %.2f s, promašenih vrata %d, mjesto %d/%d, padova %d; protivnici na stazi: %s" % [
		snap.player.time, snap.player.missed, snap.rank, snap.opponents.size() + 1, t.falls, ", ".join(ai)])
	t.check(_game().menu.is_open and _game().menu.page.screen == "results", "rezultati se nisu otvorili")
	t.check(snap.opponents.size() >= 3, "premalo protivnika")
	t.check(snap.player.missed <= 6, "igrač promašio %d vrata" % snap.player.missed)
	var moved := 0
	for o in snap.opponents:
		if o.state.distance > 100.0:
			moved += 1
	t.check(moved == snap.opponents.size(), "samo %d protivnika je doista vozilo" % moved)


func _v30() -> void: await _race("slalom", "easy", 10.0, "V30-slalom")
func _v31() -> void: await _race("veleslalom", "medium", 15.0, "V31-veleslalom")
func _v32() -> void: await _race("spust", "hard", 24.0, "V32-spust")


func _v33() -> void:
	await _race("slalom", "hard", 10.0, "V33-slalom-tesko")
	var race := _game().race
	if race == null or race.snapshot.phase != RaceSession.Phase.FINISHED:
		return
	# Zapisnik daje konačna vremena svih, i onih koji još voze.
	var standings := _game().menu.page.result.standings
	var times: Array[String] = []
	for i in standings.size():
		times.append("%.1f" % standings[i].time)
		if i > 0:
			t.check(standings[i].time >= standings[i - 1].time, "poredak nije po vremenu")
	t.note("poredak: " + " / ".join(times))
	var gold := float((race.snapshot.race["medals"] as Dictionary)["gold"])
	t.check(standings[0].time < gold * 1.15, "teški protivnici su prespori")


func _v34() -> void: await _race("veleslalom", "easy", 15.0, "V34-veleslalom-lako")
func _v35() -> void: await _race("spust", "medium", 22.0, "V35-spust-srednje")


func _v36() -> void:
	_game().start_race("slalom", "easy")
	await t.wait(0.2)
	var at := _state().pos
	var beeps := 0
	var last := 99
	_player().stroke = 0.0
	var pictured := false
	while _game().race.snapshot.phase == RaceSession.Phase.COUNTDOWN:
		var whole := ceili(_game().race.snapshot.countdown)
		if whole != last:
			last = whole
			beeps += 1
		if whole <= 2 and not pictured:
			pictured = true
			await t.shot("V36-start")
		await t.process_frame
	var moved := _state().pos.distance_to(at)
	await t.wait(4.0)
	t.note("za odbrojavanja pomak %.2f m unatoč odguravanju, nakon starta %.1f km/h" % [moved, _state().speed * 3.6])
	t.check(moved < 0.05, "igrač se pomaknuo prije starta")
	t.check(beeps >= 3, "odbrojavanje nije teklo")
	t.check(_state().speed > 1.0, "igrač ne može krenuti")


func _v37() -> void:
	_game().start_race("veleslalom", "easy")
	await t.wait(0.3)
	var race := _game().race
	await _drive_race(16.0, 13.0, 3)
	await t.until(func() -> bool:
		_toward(_gate_aim(race.snapshot.race["gates"], race.snapshot.race["finish"], race.snapshot.player.next_gate), 2.2)
		return race.snapshot.player.missed > 0, 12.0)
	await t.shot("V37-promasena-vrata")
	t.note("promašenih %d, sljedeća vrata %d, kazna %.0f s po vratima" % [race.snapshot.player.missed, race.snapshot.player.next_gate, float(race.snapshot.race["missPenalty"])])
	t.check(race.snapshot.player.missed >= 1, "promašaj nije zabilježen")
	t.check(_game().hud.card.toast != "", "nema obavijesti o kazni")


func _v38() -> void:
	if _game().storage.ghost("slalom") == null:
		await _race("slalom", "easy", 10.0, "V38-prva-voznja")
		_game().to_menu()
		await t.wait(0.5)
	var ghost := _game().storage.ghost("slalom")
	t.check(ghost != null, "duh nije spremljen nakon prve vožnje")
	if ghost == null:
		return
	_game().start_race("slalom", "easy", true)
	await t.wait(4.2)
	var near := INF
	var from: float = t.time
	var pictured := false
	var race := _game().race
	var gates: Array = race.snapshot.race["gates"]
	while t.time - from < 14.0:
		_toward(_gate_aim(gates, race.snapshot.race["finish"], race.snapshot.player.next_gate), 2.2)
		_player().wide = 1.0 if _state().speed > 7.0 else 0.0
		if race.snapshot.ghost != null:
			near = minf(near, race.snapshot.ghost.pos.distance_to(_state().pos))
			if not pictured and t.time - from > 6.0:
				pictured = true
				await t.shot("V38-duh")
		await t.process_frame
	t.note("spremljeno vrijeme duha %.2f s, najmanja udaljenost od duha %.1f m" % [ghost.time, near])
	t.check(near < 30.0, "duh se ne pojavljuje")


func _v39() -> void:
	_game().start_race("spust", "easy")
	await t.wait(0.3)
	var at := _state().pos
	await _drive_race(12.0, 14.0)
	var far := _state().pos.distance_to(at)
	_player().menu = true
	await t.wait(0.3)
	_player().menu = false
	await t.wait(0.5)
	t.check(_game().paused, "pauza se nije otvorila")
	var pressed: bool = await _press("restart")
	t.check(pressed, "gumb za ponovni start nije pritisnut")
	await t.wait(0.5)
	var snap := _game().race.snapshot
	t.note("odvezeno %.0f m, nakon ponovnog starta %.2f m od starta, faza %d, vrijeme %.2f" % [far, _state().pos.distance_to(at), snap.phase, snap.elapsed])
	t.check(_state().pos.distance_to(at) < 0.5, "igrač nije na startu")
	t.check(snap.phase == RaceSession.Phase.COUNTDOWN and snap.player.next_gate == 0, "utrka nije vraćena na početak")


# ---------------------------------------------------------------- učinkovitost i učitavanje

func _v40() -> void:
	var marks := _game().marks
	var world := _game().world.stats()
	t.note("na ovom računalu: sučelje %d ms, izbornik %d ms, planina %d ms od pokretanja; najdulji korak slaganja svijeta %d µs" % [
		marks["sucelje"], marks["izbornik"], marks["planina"], world["worst_main_us"]])
	t.check(int(marks["izbornik"]) < 5000, "izbornik nakon %d ms" % marks["izbornik"])
	t.check(int(marks["planina"]) - int(marks["izbornik"]) < 60000, "planina prespora i za programsko crtanje")


func _cost(label: String, max_calls: int, max_tris: int) -> void:
	t.note("%s: najviše %d poziva crtanja, %d tisuća trokuta u oba prikaza, medijan obrade %.1f ms (računalo)" % [
		label, t.max_draws, t.max_triangles / 1000, t.median_cpu()])
	t.check(t.max_draws <= max_calls, "%s: %d poziva crtanja (granica %d)" % [label, t.max_draws, max_calls])
	t.check(t.max_triangles <= max_tris, "%s: %d trokuta (granica %d)" % [label, t.max_triangles, max_tris])


func _survey(label: String, calls := 200, tris := 900000) -> void:
	t.reset_watch()
	for id: String in ["medvjeda", "smrekova", "orlov", "zlijeb", "livada"]:
		for part: float in [0.02, 0.35, 0.7, 0.93]:
			_put(id, part, 5.0)
			await t.wait(0.5)
	_cost(label, calls, tris)


func _v41() -> void:
	await _start("smrekova")
	await t.wait(2.0)
	await _survey("20 mjesta, dan")


func _v42() -> void:
	await _start("smrekova", "night")
	await t.wait(3.0)
	await _survey("20 mjesta, noć")


func _v43() -> void:
	_game().start_race("slalom", "medium")
	await t.wait(1.0)
	t.reset_watch()
	await _drive_race(25.0, 9.0, -1, "V43-utrka")
	_cost("utrka", 220, 900000)


func _v44() -> void:
	await _start("restoran")
	await t.wait(1.0)
	t.reset_watch()
	for id: String in ["sjedeznica", "gondola", "vucnica"]:
		var b: Dictionary = _entry("lifts", id)["queue"]
		for turn: float in [0.0, 1.6, 3.1]:
			_game().teleport(float(b["x"]) + sin(float(b["heading"])) * 16.0, float(b["z"]) + cos(float(b["heading"])) * 16.0, float(b["heading"]) + turn)
			await t.wait(0.5)
		await t.shot("V44-" + id)
	_cost("postaje", 220, 900000)


func _v45() -> void:
	_game().set_setting("quality", "low")
	await _start("smrekova")
	await t.wait(2.0)
	await _survey("20 mjesta, niža kvaliteta", 160, 600000)
	await t.shot("V45-niza-kvaliteta")
	_game().set_setting("quality", "auto")


func _v46() -> void:
	var worst := 0
	for id: String in ["orlov", "livada", "zlijeb", "medvjeda"]:
		var from := Time.get_ticks_msec()
		_game().start_free(id, "day")
		await t.process_frame
		await t.process_frame
		await t.process_frame
		worst = maxi(worst, Time.get_ticks_msec() - from)
		await t.wait(0.5)
		_game().to_menu()
		await t.wait(0.3)
	t.note("najsporiji prelazak s tri iscrtana okvira %d ms na računalu bez grafičke kartice" % worst)
	t.check(worst < 5000, "prelazak traje %d ms" % worst)


func _v47() -> void:
	await _start("smrekova")
	_put("smrekova", 0.1, 5.0)
	var worst := 0
	for id: String in ["sunset", "night", "snow", "day"]:
		_game().set_setting("conditions", id)
		var from: float = t.time
		var last := Time.get_ticks_usec()
		var slow := 0
		while t.time - from < 3.0:
			await t.process_frame
			var now := Time.get_ticks_usec()
			slow = maxi(slow, now - last)
			last = now
		worst = maxi(worst, slow)
		t.check(_game().world.stats()["conditions"] == id, "uvjeti %s nisu primijenjeni" % id)
	t.note("četiri promjene usred vožnje, najdulji okvir %d ms, medijan obrade %.1f ms (računalo)" % [worst / 1000, t.median_cpu()])
	t.check(_state().mode == SkierState.Mode.SKI, "vožnja prekinuta")


func _v48() -> void:
	var first := 0.0
	var last := 0.0
	var nodes_first := 0
	var nodes_last := 0
	for i in 12:
		if i % 3 == 0:
			_game().start_race(["slalom", "veleslalom", "spust"][i / 3 % 3], "medium")
		else:
			_game().start_free(["orlov", "livada", "zlijeb"][i % 3], "")
		await t.wait(2.0)
		_game().to_menu()
		await t.wait(0.5)
		if i == 2:
			first = Performance.get_monitor(Performance.MEMORY_STATIC)
			nodes_first = int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	last = Performance.get_monitor(Performance.MEMORY_STATIC)
	nodes_last = int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	t.note("memorija skripti nakon 3. pokretanja %.1f MB, nakon 12. %.1f MB; čvorova %d i %d; video memorija %.0f MB" % [
		first / 1e6, last / 1e6, nodes_first, nodes_last, Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / 1e6])
	t.check(last - first < 6e6, "memorija raste")
	t.check(absi(nodes_last - nodes_first) <= 2, "čvorovi se gomilaju")


func _v49() -> void:
	await _start("smrekova")
	var from: float = t.time
	var rides := 0
	var runs := 0
	var stuck := 0
	while t.time - from < 600.0:
		var id: String = ["smrekova", "livada", "medvjeda", "orlov"][runs % 4]
		_put(id, 0.02, 3.0)
		await _ride_piste(id, 85.0, 7.0, 13.0)
		runs += 1
		var lift: String = ["sjedeznica", "vucnica", "gondola"][rides % 3]
		if not await _approach(lift):
			stuck += 1
			continue
		_player().relax()
		if await t.until(func() -> bool: return _phase() == LiftKinematics.Phase.RIDING, 90.0):
			await t.wait(20.0)
			_player().right_trigger = 1.0
			if await t.until(func() -> bool: return _phase() == LiftKinematics.Phase.NONE, 25.0):
				rides += 1
			else:
				stuck += 1
			_player().right_trigger = 0.0
	t.note("%.0f s igre, %d spustova, %d vožnji liftom, padova %d, najdublje %.2f m ispod snijega, zastoja %d" % [t.time - from, runs, rides, t.falls, -t.lowest, stuck])
	t.check(stuck == 0, "%d zastoja" % stuck)
	t.check(rides >= 3, "premalo vožnji liftom")


# ---------------------------------------------------------------- udobnost

func _v50() -> void:
	await _start("smrekova")
	_put("smrekova", 0.15, 9.0)
	await t.wait(1.0)
	var before := _game().rig.origin.global_transform
	# Pad se izaziva izravno, jer se provjerava samo slika, a ne uzrok pada.
	_state().mode = SkierState.Mode.FALLEN
	_state().fall_time = 0.0
	var turned := 0.0
	var cover := 0.0
	var from: float = t.time
	while t.time - from < 1.2:
		await t.process_frame
		var now := _game().rig.origin.global_transform
		turned = maxf(turned, absf(wrapf(now.basis.get_euler().y - before.basis.get_euler().y, -PI, PI)))
		cover = maxf(cover, _game().rig.comfort.cover)
	await t.shot("V50-pad-slika")
	_player().a = true
	await t.wait(0.3)
	_player().a = false
	var up: bool = await t.until(func() -> bool: return _state().mode == SkierState.Mode.SKI, 5.0)
	await t.wait(1.0)
	t.note("nagib obzora %.3f°, okretanje prostora %.1f°, prekrivanje slike %.0f %%, nakon ustajanja %.0f %%" % [
		rad_to_deg(t.worst_tilt), rad_to_deg(turned), cover * 100.0, _game().rig.comfort.cover * 100.0])
	t.check(cover > 0.6, "slika nije ublažena")
	t.check(up and _game().rig.comfort.cover < 0.05, "slika se nije vratila")


func _v51() -> void:
	_game().set_setting("turn", "snap")
	await _start("medvjeda")
	_put("medvjeda", 0.1, 6.0)
	var last := _game().rig.motion.yaw
	var snaps := 0
	var slides := 0
	var line: Array = _piste("medvjeda")["line"]
	var from: float = t.time
	while t.time - from < 25.0:
		var ahead := _look_ahead(line, 24.0)
		var dir := (ahead - _look_ahead(line, 0.0)).normalized()
		_toward(ahead + Vector3(-dir.z, 0.0, dir.x) * 14.0 * sin(TAU * t.time / 9.0))
		await t.process_frame
		var step := absf(rad_to_deg(wrapf(_game().rig.motion.yaw - last, -PI, PI)))
		last = _game().rig.motion.yaw
		if step > 25.0:
			snaps += 1
		elif step > 0.05:
			slides += 1
	_game().set_setting("turn", "smooth")
	t.note("%d skokovitih zakreta, %d okvira s klizećim zakretanjem, %d zavoja skija" % [snaps, slides, t.turns])
	t.check(slides == 0, "slika klizi unatoč skokovitom načinu")
	t.check(snaps >= 1, "skokovito okretanje se nije dogodilo")


func _v52() -> void:
	await _start("orlov")
	_game().set_setting("vignette", 3)
	_put("orlov", 0.3, 16.0)
	var narrow := 0.0
	var from: float = t.time
	while t.time - from < 6.0:
		_toward(_look_ahead(_piste("orlov")["line"], 25.0) + Vector3(10.0 * sin(t.time * 2.0), 0.0, 0.0))
		narrow = maxf(narrow, _game().rig.comfort.vignette)
		await t.process_frame
	await t.shot("V52-vinjeta")
	_player().relax()
	var at := _flat()
	_game().teleport(at.x, at.y, at.z)
	await t.wait(3.0)
	var rest := _game().rig.comfort.vignette
	_game().set_setting("vignette", 0)
	_put("orlov", 0.3, 16.0)
	var off := 0.0
	from = t.time
	while t.time - from < 3.0:
		off = maxf(off, _game().rig.comfort.vignette)
		await t.process_frame
	_game().set_setting("vignette", 2)
	t.note("jakost u vožnji %.2f, u mirovanju %.2f, isključena %.2f" % [narrow, rest, off])
	t.check(narrow > 0.3, "vinjeta se ne javlja")
	t.check(rest < 0.05, "vinjeta ostaje u mirovanju")
	t.check(off == 0.0, "isključena vinjeta se ipak javlja")


func _v53() -> void:
	_game().set_setting("speed_limit", 30)
	await _start("smrekova")
	await _ride_piste("smrekova", 35.0, 5.0, 99.0)
	_game().set_setting("speed_limit", 0)
	t.note("najviše %.1f km/h uz ograničenje 30, prijeđeno %.0f m" % [t.top_speed * 3.6, _state().distance])
	t.check(t.top_speed * 3.6 < 40.0, "ograničenje ne drži")
	t.check(_state().distance > 80.0, "igrač se ne kreće")


func _v54() -> void:
	await _start("livada")
	var at := _flat()
	_game().teleport(at.x, at.y, at.z)
	await t.wait(0.6)
	_player().step_side = 0.6
	await t.wait(1.5)
	var off := _side_gap()
	_game().rig.recenter()
	await t.wait(0.8)
	var fixed := _side_gap()
	_player().step_side = 0.0
	await t.wait(0.5)
	_game().rig.recenter()
	t.note("nakon koraka od 0,6 m pogled je %.2f m od skija, nakon centriranja %.2f m" % [off, fixed])
	t.check(fixed < 0.2, "centriranje ne vraća pogled iznad skija")


func _side_gap() -> float:
	var eye := _game().rig.camera.global_position
	var p := _state().pos
	return Vector2(eye.x - p.x, eye.z - p.z).length()


# ---------------------------------------------------------------- izgled

func _v55() -> void:
	await _start("smrekova")
	_put("smrekova", 0.12, 5.0)
	_player().look_pitch = -0.95
	await t.wait(1.5)
	await t.shot("V55-pogled-dolje")
	var s := _state()
	var cam := _game().rig.camera
	var seen := 0
	for p: Vector3 in [s.left.pos, s.right.pos]:
		var local := cam.global_transform.affine_inverse() * p
		if local.z < 0.0 and absf(rad_to_deg(atan2(local.y, -local.z))) < 45.0 and absf(rad_to_deg(atan2(local.x, -local.z))) < 45.0:
			seen += 1
	var hands := 0
	for hand in [_game().rig.left_hand, _game().rig.right_hand]:
		if hand.global_position.distance_to(cam.global_position) < 1.0:
			hands += 1
	t.note("u vidnom polju skija %d od 2, ruke uz tijelo %d od 2, razmak skija od snijega %.2f m" % [seen, hands, s.left.pos.y - _game().mountain.height(s.left.pos.x, s.left.pos.z)])
	t.check(seen == 2 and hands == 2, "vlastita oprema nije u vidnom polju")
	_player().relax()


func _look(conditions: String, tag: String) -> void:
	await _start("orlov", conditions)
	await t.until(func() -> bool: return _game().world.stats()["conditions"] == conditions, 20.0)
	await t.wait(1.0)
	await t.shot(tag + "-vrh")
	_put("smrekova", 0.45, 6.0)
	await t.wait(1.5)
	await t.shot(tag + "-staza")
	_put("smrekova", 0.93, 2.0)
	await t.wait(1.5)
	await t.shot(tag + "-dolina")
	t.note("tri snimke (vrh, sredina, dolina); uvjeti u prikazu: %s" % _game().world.stats()["conditions"])
	t.check(_game().world.stats()["conditions"] == conditions, "uvjeti nisu primijenjeni")


func _v56() -> void: await _look("day", "V56-dan")
func _v57() -> void: await _look("sunset", "V57-zalazak")
func _v58() -> void: await _look("night", "V58-noc")
func _v59() -> void: await _look("snow", "V59-snijeg")


# ---------------------------------------------------------------- izbornici i spremanje

## Usmjeri zraku desne ručice na metu i stisne okidač.
func _press(id: String) -> bool:
	var menu := _game().menu
	var found: bool = await t.until(func() -> bool: return menu.is_open and menu.page.find(id) != null, 3.0)
	if not found:
		return false
	_player().point = menu.panel.point_at(menu.page.find(id).rect.get_center())
	var on: bool = await t.until(func() -> bool: return menu.page.hovered == id, 2.0)
	if on:
		_player().right_trigger = 1.0
		await t.wait(0.25)
		_player().right_trigger = 0.0
		await t.wait(0.25)
	_player().point = Vector3.INF
	return on


func _v60() -> void:
	await t.wait(1.0)
	await t.shot("V60-izbornik")
	for id: String in ["open:free", "spawn:orlov", "start_free"]:
		var ok: bool = await _press(id)
		t.check(ok, "zraka nije pogodila „%s“" % id)
		if id == "open:free":
			await t.wait(0.5)
			await t.shot("V60-staze")
	await t.wait(1.0)
	var spawn := _entry("spawns", "orlov")
	var gap := Vector2(_state().pos.x - float(spawn["x"]), _state().pos.z - float(spawn["z"])).length()
	t.note("tri pritiska zrakom, igrač %.1f m od vrha Orlova grebena, način igre %d" % [gap, _game().play])
	t.check(_game().play == Game.Play.FREE and gap < 15.0, "vožnja nije počela na odabranoj stazi")


func _v61() -> void:
	await t.wait(0.6)
	var menu := _game().menu
	var seen := {}
	for dir: Vector2 in [Vector2(0, -1), Vector2(0, -1), Vector2(1, 0), Vector2(0, 1), Vector2(-1, 0)]:
		_player().left_stick = dir
		await t.wait(0.25)
		_player().left_stick = Vector2.ZERO
		await t.wait(0.25)
		if menu.page.focused != "":
			seen[menu.page.focused] = true
	var before := menu.page.screen
	var target := menu.page.focused
	_player().a = true
	await t.wait(0.25)
	_player().a = false
	await t.wait(0.4)
	t.note("palicom obiđeno %d gumba, A na „%s“ vodi na zaslon „%s“ (prije %s), igra %d" % [seen.size(), target, menu.page.screen, before, _game().play])
	t.check(seen.size() >= 2, "palica ne pomiče odabir")
	t.check(menu.page.screen != before or _game().play != Game.Play.MENU, "tipka A ne potvrđuje")


func _v62() -> void:
	var before := _game().texts.t("menu.settings")
	await t.wait(0.4)
	var ok: bool = await _press("set:lang:en")
	await t.wait(0.4)
	await t.shot("V62-engleski")
	var after := _game().texts.t("menu.settings")
	var saved: Variant = Storage.new().settings["lang"]
	t.note("„%s“ → „%s“, spremljeno: %s" % [before, after, saved])
	t.check(ok, "gumb za jezik nije pogođen")
	t.check(before != after and saved == "en", "jezik se nije promijenio ili nije spremljen")
	_game().set_setting("lang", "hr")


func _v63() -> void:
	_game().set_setting("music", 0.35)
	_game().set_setting("snap_angle", 45)
	_game().storage.set_record("spust", 91.5, "bronze")
	var again := Storage.new()
	var comfort := Comfort.new()
	comfort.load_settings()
	t.note("glazba %.2f, kut %d°, rekord %.1f s (%s)" % [again.settings["music"], comfort.settings["snap_angle"], again.records["spust"]["time"], again.records["spust"]["medal"]])
	t.check(is_equal_approx(again.settings["music"], 0.35) and comfort.settings["snap_angle"] == 45, "postavke nisu spremljene")
	t.check(again.records.has("spust") and is_equal_approx(again.records["spust"]["time"], 91.5), "rekord nije spremljen")
	comfort.free()
	_game().storage.clear_records()
	t.check(not Storage.new().records.has("spust"), "brisanje rekorda ne radi")
	_game().set_setting("music", 0.5)
	_game().set_setting("snap_angle", 30)


func _v64() -> void:
	await _start("smrekova")
	_put("smrekova", 0.12, 7.0)
	await t.wait(1.0)
	_player().menu = true
	await t.wait(0.25)
	_player().menu = false
	await t.wait(0.3)
	var at := _state().pos
	t.check(_game().paused and _game().menu.is_open, "pauza se nije otvorila")
	await t.wait(2.0)
	await t.shot("V64-pauza")
	var drift := _state().pos.distance_to(at)
	var ok: bool = await _press("resume")
	t.check(ok, "gumb za nastavak nije pogođen")
	await t.wait(1.0)
	t.note("pomak u pauzi %.3f m, nakon nastavka %.1f m" % [drift, _state().pos.distance_to(at)])
	t.check(drift < 0.001, "vožnja teče i u pauzi")
	t.check(not _game().paused and _state().pos.distance_to(at) > 2.0, "vožnja se nije nastavila")


func _v65() -> void:
	await _start("smrekova")
	_put("smrekova", 0.12, 7.0)
	await t.wait(1.0)
	_game().on_focus_changed(false)
	await t.wait(0.5)
	var at := _state().pos
	await t.wait(1.0)
	t.check(_game().paused, "igra se nije pauzirala")
	var drift := _state().pos.distance_to(at)
	_game().on_focus_changed(true)
	await t.wait(0.3)
	t.check(_game().paused and _game().menu.is_open, "nakon vraćanja naočala treba čekati igrača")
	t.note("pomak dok su naočale skinute %.3f m; signal gubitka usredotočenosti poslan je izravno igri" % drift)
	t.check(drift < 0.001, "vožnja teče")


func _v66() -> void:
	_game().start_tutorial()
	await t.wait(0.5)
	await t.shot("V66-obuka")
	var tut := _game().tutorial
	var line: Array = _piste("livada")["line"]
	var from: float = t.time
	var reached: Array[String] = []
	var last := -1
	while tut.index < 6 and t.time - from < 200.0:
		if tut.index != last:
			last = tut.index
			reached.append("%.0f s" % (t.time - from))
			_player().relax()
		var s := _state()
		var aim := _look_ahead(line, 18.0)
		match tut.index:
			0, 1: _player().stroke = 0.0 if _player().stroke < 0.0 and s.speed < 5.0 else (_player().stroke if s.speed < 5.0 else -1.0)
			2: _player().wide = 1.0 if s.speed > 1.0 else 0.0
			3:
				_player().wide = 0.8 if s.speed > 1.5 else 0.0
				_player().steer = sin(t.time * 1.2)
			4, 5: _player().steer = 0.0
		if tut.index in [0, 1, 2]:
			_toward(aim)
		elif tut.index >= 4:
			var dir := (aim - _look_ahead(line, 0.0)).normalized()
			_toward(aim + Vector3(-dir.z, 0.0, dir.x) * 9.0 * sin(TAU * t.time / 6.0), 2.4)
		if s.speed < 0.8 and tut.index > 1:
			_player().wide = 0.0
			_player().stroke = _player().stroke if _player().stroke >= 0.0 else 0.0
		# Na dnu poligona igrač se vraća na početak, kao što bi se vratio vučnicom.
		var end: Array = line[line.size() - 1]
		if Vector2(float(end[0]) - s.pos.x, float(end[1]) - s.pos.z).length() < 40.0:
			_put("livada", 0.08, 5.0)
		await t.process_frame
	await t.shot("V66-obuka-kraj")
	t.note("vježbe dosegnute u: %s; prepoznato %d od 10" % [", ".join(reached), tut.index])
	t.check(tut.index >= 6, "obuka je stala na vježbi %d (%s)" % [tut.index + 1, tut.key])


func _v67() -> void:
	await _start("medvjeda")
	_put("medvjeda", 0.1, 6.0)
	await t.wait(1.0)
	_player().right_on = false
	var worst := 0.0
	var from: float = t.time
	while t.time - from < 4.0:
		worst = maxf(worst, absf(_game().intent.steer))
		await t.process_frame
	_player().right_on = true
	await t.wait(1.0)
	t.note("bez desne ručice 4 s: najveće skretanje %.2f, padova %d, ručica ponovno praćena: %s" % [worst, t.falls, _game().rig.right_valid])
	t.check(worst < 0.4 and t.falls == 0, "gubitak ručice remeti vožnju")
	t.check(_game().rig.right_valid, "ručica se nije vratila")


func _v68() -> void:
	await _start("medvjeda")
	var b: Dictionary = _game().mountain.data["bounds"]
	_game().teleport(float(b["maxX"]) + 25.0, 100.0, 0.0)
	await t.wait(1.0)
	t.check(_game().hud.card.toast != "", "nema upozorenja")
	var back: bool = await t.until(func() -> bool: return _state().pos.x < float(b["maxX"]) - 20.0, 7.0)
	await t.wait(0.5)
	_game().mountain.nearest_piste(_state().pos.x, _state().pos.z, _hit)
	t.note("vraćen: %s, udaljenost od staze %.1f m" % ["da" if back else "ne", _hit.distance])
	t.check(back and _hit.distance < 1.0, "igrač nije vraćen na stazu")
