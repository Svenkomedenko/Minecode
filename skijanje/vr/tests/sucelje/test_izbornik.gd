extends SceneTree
## Otvara svaki zaslon na oba jezika, traži prelijevanje, preklapanje i nepoznate ključeve, pa zrakom iz ručice prolazi
## kroz radnje istim putem kojim i igra. Snimke: `-- --out=<mapa>`; s `--headless` radi bez njih.

const DT := 1.0 / 72.0

var _menu: VrMenu
var _texts := Texts.new("hr")
var _head := Transform3D(Basis.IDENTITY, Vector3(0, 1.65, 0))
var _buttons := XrButtons.new()
var _failures := 0
var _out := ""
var _heard: Array[String] = []


func _initialize() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--out="):
			_out = arg.trim_prefix("--out=")
			DirAccess.make_dir_recursive_absolute(_out)
	_run.call_deferred()


func _run() -> void:
	var stage := Node3D.new()
	root.add_child(stage)
	var camera := Camera3D.new()
	camera.fov = 58
	stage.add_child(camera)
	camera.global_transform = _head
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("#8fb4d2")
	stage.add_child(env)
	_menu = VrMenu.new(_texts)
	stage.add_child(_menu)
	_menu.page.audit = true
	var mountain: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://podaci/planina.json"))
	var medals: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://podaci/medalje.json"))
	_menu.setup(mountain, medals)
	_menu.set_settings({ "lang": "hr", "conditions": "day", "control": "body", "vignette": 2, "turn": "snap", "snap_angle": 30, "speed_limit": 0, "posture": "auto" })
	_menu.set_records({ "slalom": { "time": 76.42, "medal": "silver" } })
	_menu.set_ride(false, Vector3(-120, -180, 2.9))
	_menu.page.result = _result()
	for lang: String in ["hr", "en"]:
		_texts.set_lang(lang)
		for screen in MenuPage.SCREENS:
			for tab in (MenuPage.TABS if screen == "settings" else [""] as Array[String]):
				if not tab.is_empty():
					_menu.page.tab = tab
				_menu.open(screen, _head)
				await _frames(3)
				await _audit("%s-%s%s" % [lang, screen, "-" + tab if not tab.is_empty() else ""])
	await _clicks()
	_check(_texts.missing.is_empty(), "nepoznati ključevi: %s" % [_texts.missing])
	print("IZBORNIK: %s" % ("sve u redu" if _failures == 0 else "pogrešaka %d" % _failures))
	quit(mini(_failures, 1))


func _result() -> RaceSession.Result:
	var r := RaceSession.Result.new()
	r.race_id = "veleslalom"
	r.time = 108.21
	r.missed = 1
	r.medal = RaceSession.Medal.BRONZE
	r.rank = 2
	r.record = true
	r.previous_best = 111.02
	r.splits = PackedFloat64Array([31.2, 62.44, 90.1])
	var names: Array[String] = ["Tena Bregović", "", "Jakov Studenac", "Mira Vihor", "Roko Lednik"]
	for i in 5:
		var s := RaceSession.Standing.new()
		s.name = names[i]
		s.time = 107.03 + i * 1.18 * i
		s.player = i == 1
		r.standings.append(s)
	return r


func _frames(n: int, aim := Transform3D(Basis.IDENTITY, Vector3(0.2, 1.2, -0.2))) -> void:
	for i in n:
		_menu.update(DT, aim, aim, _buttons)
		await process_frame


func _audit(shot: String) -> void:
	for problem in _menu.page.problems:
		_check(false, "%s: %s" % [shot, problem])
	var labels := _menu.page.labels
	for i in labels.size():
		var a: Rect2 = labels[i]["rect"]
		for j in range(i + 1, labels.size()):
			var b: Rect2 = labels[j]["rect"]
			if a.grow(-2).intersects(b.grow(-2)):
				_check(false, "%s: preklapanje „%s“ i „%s“" % [shot, labels[i]["text"], labels[j]["text"]])
	if _out.is_empty():
		return
	await RenderingServer.frame_post_draw
	var image := _menu.panel.canvas.get_viewport().get_texture().get_image()
	image.resize(800, 500, Image.INTERPOLATE_LANCZOS)
	image.save_png("%s/%s.png" % [_out, shot])


func _check(ok: bool, what: String) -> void:
	if not ok:
		_failures += 1
		print("  POGREŠKA ", what)


## Usmjerava desnu ručicu u metu, pritisne i otpusti okidač.
func _shoot(id: String, across := 0.5) -> void:
	var target := _menu.page.find(id)
	if target == null:
		_check(false, "nema mete " + id)
		return
	var from := Vector3(0.22, 1.25, -0.3)
	var at := _menu.panel.point_at(target.rect.position + target.rect.size * Vector2(across, 0.5))
	var aim := Transform3D(Basis.looking_at(at - from), from)
	_buttons.right_trigger = 0.0
	await _frames(8, aim)
	_buttons.right_trigger = 1.0
	await _frames(2, aim)
	if _heard.is_empty() and not _out.is_empty() and id == "race:spust":
		root.get_texture().get_image().save_png(_out + "/prostor.png")
	_buttons.right_trigger = 0.0
	await _frames(3, aim)


func _hear(what: String) -> void:
	_heard.append(what)


func _clicks() -> void:
	_menu.start_free.connect(func(s: String, c: String) -> void: _hear("free %s %s" % [s, c]))
	_menu.start_race.connect(func(r: String, d: String, g: bool) -> void: _hear("race %s %s %s" % [r, d, g]))
	_menu.start_tutorial.connect(func() -> void: _hear("tutorial"))
	_menu.resume.connect(func() -> void: _hear("resume"))
	_menu.calibrate_height.connect(func() -> void: _hear("calibrate"))
	_menu.setting_changed.connect(func(k: String, v: Variant) -> void: _hear("%s=%s" % [k, v]))
	_menu.open("main", _head)
	await _frames(3)
	await _shoot("open:races")
	await _shoot("race:spust")
	await _shoot("difficulty:hard")
	await _shoot("start_race")
	await _shoot("back")
	await _shoot("open:free")
	await _shoot("spawn:restoran")
	await _shoot("set:conditions:night")
	await _shoot("start_free")
	await _shoot("back")
	await _shoot("tutorial")
	await _shoot("open:settings")
	await _shoot("tab:comfort")
	await _shoot("set:vignette:3")
	await _shoot("set:turning:45")
	await _shoot("tab:sound")
	await _shoot("set:music", 0.9)
	await _shoot("toggle:musicOn")
	await _shoot("tab:control")
	await _shoot("open:calibrate")
	_buttons.right_trigger = 1.0
	await _frames(2)
	_buttons.right_trigger = 0.0
	await _frames(2)
	_menu.calibrated()
	_check(_menu.page.screen == "settings", "umjeravanje se ne vraća na postavke")
	_menu.open("pause", _head)
	await _frames(3)
	_buttons.right_stick = Vector2(0, -1)
	await _frames(2)
	_buttons.right_stick = Vector2.ZERO
	await _frames(2)
	_check(_menu.page.focused == "resume", "palica ne bira prvi gumb")
	_buttons.a = true
	await _frames(2)
	_buttons.a = false
	var wanted: Array[String] = ["race spust hard false", "conditions=night", "free restoran night", "tutorial", "vignette=3", "turn=snap", "snap_angle=45", "music=0.95", "musicOn=false", "calibrate", "resume"]
	_check(_heard == wanted, "radnje:\n    dobiveno %s\n    očekivano %s" % [_heard, wanted])
