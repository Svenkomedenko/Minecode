extends SceneTree
## Uspoređuje miks s vrijednostima iz mix.ts, a zatim provjerava broj glasova, izmjenu skladbi i kratke zvukove.

const DT := 1.0 / 72.0
const MODES := { "ski": SkierState.Mode.SKI, "air": SkierState.Mode.AIR, "fallen": SkierState.Mode.FALLEN, "lift": SkierState.Mode.LIFT }
const PHASES := { "none": LiftKinematics.Phase.NONE, "boarding": LiftKinematics.Phase.BOARDING, "riding": LiftKinematics.Phase.RIDING }

var _failures := 0


func _initialize() -> void:
	_run.call_deferred()


func _check(ok: bool, what: String) -> void:
	if not ok:
		_failures += 1
		print("  POGREŠKA ", what)


func _run() -> void:
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/sucelje/miks.json"))
	_check(data["loops"] == Array(AudioMix.LOOPS), "popis petlji")
	var worst := 0.0
	for row: Dictionary in data["rows"]:
		var mix := AudioMix.new()
		var input: Dictionary = row["input"]
		for key: String in ["speed", "groomed", "powder", "ice", "rock", "skid", "carve", "wedge", "tuck", "load", "altitude", "paused", "menu"]:
			mix.set(key, input[key])
		mix.air_time = input["airTime"]
		mix.mode = MODES[input["mode"]]
		mix.snowing = input["conditions"] == "snow"
		mix.night = input["conditions"] == "night"
		mix.lift_phase = PHASES[input["liftPhase"]]
		mix.lift_kind = input["liftKind"] if input["liftKind"] != null else ""
		mix.lift_distance = input["liftDistance"]
		mix.compute()
		for i in AudioMix.LOOPS.size():
			var off := maxf(absf(mix.gain[i] - row["gain"][i]), absf(mix.rate[i] - row["rate"][i]))
			worst = maxf(worst, off)
			_check(off < 1e-5, "%s %s: %f umjesto %f" % [row["name"], AudioMix.LOOPS[i], mix.gain[i], row["gain"][i]])
		_check(absf(mix.snow_cutoff - row["snowCutoff"]) < 0.1 and is_equal_approx(mix.air_cutoff, row["airCutoff"]), str(row["name"]) + " filtri")
	print("  miks: %d stanja, najveće odstupanje %.7f" % [data["rows"].size(), worst])

	var audio := GameAudio.new()
	root.add_child(audio)
	audio.apply_settings({ "master": 0.8, "effects": 0.8, "music": 0.6, "musicOn": true })
	var skier := SkierState.new()
	var most := 0
	var spent := 0
	var frames := 0
	audio.set_music("menu")
	for i in 400:
		audio.update(DT, skier, null, 1e6, "day", true, Transform3D.IDENTITY)
		await process_frame
		if audio.ready_to_play and i > 80:
			break
	_check(audio.ready_to_play, "zvukovi se nisu učitali")
	audio.set_music("race")
	skier.mode = SkierState.Mode.SKI
	for i in 72 * 8:
		# Najgori slučaj: sve podloge, oluja, blizina postaje i sela, dva protivnika i kratki zvukovi zaredom.
		skier.speed = 15.0
		skier.pos.y = 1210.0
		skier.skid = 0.5 + 0.4 * sin(i * 0.2)
		skier.carve = 0.6
		skier.wedge = 0.4
		skier.surface.ice = 0.3
		skier.surface.powder = 0.3
		skier.surface.groomed = 0.4
		audio.set_mover(0, Vector3(6, 0, 0), 14.0)
		audio.set_mover(1, Vector3(-6, 0, 0), 14.0)
		if i % 14 == 0:
			audio.cue([&"gate", &"finish", &"land", &"fall", &"medal"][(i / 14) % 5])
		var begin := Time.get_ticks_usec()
		audio.update(DT, skier, null, 5.0, "snow", false, Transform3D.IDENTITY)
		if i > 10:
			spent += Time.get_ticks_usec() - begin
			frames += 1
		most = maxi(most, audio.voices())
		await process_frame
	_check(most <= 14 and most > 7, "glasova %d" % most)
	_check(audio._music_name[audio._music_on] == "glazba-utrka", "glazba utrke")
	print("  najviše glasova %d, prosječno %.3f ms po okviru" % [most, spent / 1000.0 / frames])
	audio.free()
	_check(AudioServer.get_bus_index(&"Igra") < 0, "sabirnice nisu uklonjene")
	print("ZVUK: %s" % ("sve u redu" if _failures == 0 else "pogrešaka %d" % _failures))
	quit(mini(_failures, 1))
