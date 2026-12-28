extends SceneTree
## HUD na pravoj planini, bez ostatka prikaza: zapešće, traka utrke i sve vrste kartice, na oba jezika.
## Igra se stvara izvan stabla, pa vrijede stvarna polja koja `VrHud` čita, a bez iscrtavanja planine.

const DT := 1.0 / 72.0

var _failures := 0
var _out := ""
var _game: Game
var _hud: VrHud


func _initialize() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--out="):
			_out = arg.trim_prefix("--out=")
			DirAccess.make_dir_recursive_absolute(_out)
	_run.call_deferred()


func _check(ok: bool, what: String) -> void:
	if not ok:
		_failures += 1
		print("  POGREŠKA ", what)


func _run() -> void:
	_game = Game.new()
	_game.storage = Storage.new("user://proba-hud")
	_game.mountain = Mountain.load_from()
	_game.sim = SkierSim.new(_game.mountain, Mountain.read_json("res://podaci/fizika.json"))
	_game.menu = VrMenu.new(_game.texts)
	var rig := _game.rig
	root.add_child(rig)
	_hud = VrHud.new(_game.texts, rig)
	_game.hud = _hud
	root.add_child(_hud)
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("#c9dcea")
	root.add_child(env)
	rig.camera.make_current()
	rig.camera.fov = 62
	rig.camera.position = Vector3(0, 1.65, 0)
	rig.left_valid = true
	for page: UiCanvas in [_hud.watch, _hud.strip, _hud.card]:
		page.audit = true
	_game.play = Game.Play.TUTORIAL
	_game.sim.reset(-250.0, 180.0, 0.0)
	var s := _game.sim.state
	s.speed = 23.4
	var buttons := rig.buttons
	for lang: String in ["hr", "en"]:
		_game.texts.set_lang(lang)
		_hud.refresh()
		_game.play = Game.Play.TUTORIAL
		_game.tutorial = Tutorial.new()
		# Nadlanica prema licu, kao pogled na sat.
		rig.left_hand.transform = Transform3D(Basis(Vector3.UP, PI * 0.5) * Basis(Vector3.RIGHT, 0.3), Vector3(-0.1, 1.58, -0.42))
		for control: String in ["body", "stick"]:
			rig.comfort.settings["control"] = control
			for i in Tutorial.KEYS.size():
				_game.tutorial.index = i
				_game.tutorial.progress = 0.6
				await _shot("%s-skola-%s-%d" % [lang, control, i], i in [0, 5] and control == "body")
		_game.tutorial = null
		_check(_hud.watch_panel.visible, "zapešće se ne vidi")
		_game.play = Game.Play.FREE
		_hud.toast("free.outOfBounds")
		s.mode = SkierState.Mode.FALLEN
		for reason in 7:
			s.fall_reason = reason as SkierState.FallReason
			await _shot("%s-pad-%d" % [lang, reason], reason == 5)
		s.mode = SkierState.Mode.LIFT
		_game.lifts = LiftSystem.new()
		root.add_child(_game.lifts)
		_game.lifts.visible = false
		_game.lifts.setup(_game.mountain, 0)
		for lift: Dictionary in _game.mountain.data["lifts"]:
			var ride := _game.lifts.ride
			ride.lift = lift
			ride.phase = LiftKinematics.Phase.RIDING
			ride.progress = 0.35
			ride.remaining = 73.0
			await _shot("%s-lift-%s" % [lang, lift["id"]], lift["id"] == "gondola")
		_game.lifts.ride.phase = LiftKinematics.Phase.NONE
		s.mode = SkierState.Mode.SKI
		var queue: Dictionary = _game.mountain.data["lifts"][1]["queue"]
		var before := s.pos
		s.pos = Vector3(queue["x"], queue["y"], queue["z"])
		s.speed = 0.5
		await _shot(lang + "-ukrcaj", true)
		_check(_hud.card.kind == HudPages.Card.Kind.PROMPT, "nema poruke za ukrcaj")
		s.pos = before
		s.speed = 23.4
		_game.lifts.free()
		_game.lifts = null
		s.mode = SkierState.Mode.SKI
		_game.play = Game.Play.RACE
		_game.race = RaceSession.new(_game.mountain, _game.mountain.data["races"][1], RaceSession.Difficulty.EASY, Mountain.read_json("res://podaci/fizika.json"), "Vi")
		var snap := _game.race.snapshot
		rig.left_hand.transform = Transform3D(Basis.IDENTITY, Vector3(-0.3, 1.2, -0.35))
		snap.countdown = 2.4
		await _shot(lang + "-odbrojavanje", true)
		_check(not _hud.watch_panel.visible, "zapešće se vidi i kad nadlanica nije okrenuta licu")
		snap.phase = RaceSession.Phase.RUNNING
		snap.elapsed = 47.32
		snap.player.next_gate = 18
		snap.rank = 2
		snap.split_delta = -0.84
		await _shot(lang + "-kreni", false)
		_hud._go_left = 0.0
		await _shot(lang + "-utrka", true)
		snap.player.missed = 2
		_hud.toast("race.gateMissed", { "seconds": 4 })
		await _shot(lang + "-propust", true)
		_game.race.dispose()
		_game.race = null
	await _keys(buttons)
	_check(_game.texts.missing.is_empty(), "nepoznati ključevi: %s" % [_game.texts.missing])
	_measure()
	print("HUD: %s" % ("sve u redu" if _failures == 0 else "pogrešaka %d" % _failures))
	_game.menu.free()
	_hud.free()
	_game.free()
	quit(mini(_failures, 1))


func _shot(shot: String, save: bool) -> void:
	for i in 3:
		_hud.update(DT, _game)
		await process_frame
	for panel: UiPanel in [_hud.watch_panel, _hud.strip_panel, _hud.card_panel]:
		if panel.visible:
			for problem in panel.canvas.problems:
				_check(false, "%s: %s" % [shot, problem])
	if save and not _out.is_empty():
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("%s/%s.png" % [_out, shot])


## Potvrda vrijedi jednom po pritisku, a preskakanje tek nakon otpuštanja i držanja.
func _keys(buttons: XrButtons) -> void:
	await process_frame
	buttons.right_trigger = 0.0
	_hud.confirm_pressed(buttons)
	await process_frame
	buttons.right_trigger = 1.0
	_check(_hud.confirm_pressed(buttons) and _hud.confirm_pressed(buttons), "potvrda u istom okviru")
	await process_frame
	_check(not _hud.confirm_pressed(buttons), "potvrda se ponavlja dok je okidač stisnut")
	var fired := 0
	for i in 100:
		fired += int(_hud.skip_pressed(buttons))
		_hud.update(DT, _game)
		await process_frame
	_check(fired == 0, "preskakanje bez otpuštanja")
	buttons.right_trigger = 0.0
	_hud.skip_pressed(buttons)
	_hud.update(DT, _game)
	await process_frame
	buttons.right_trigger = 1.0
	var after := 0
	for i in 100:
		if _hud.skip_pressed(buttons):
			fired += 1
			after = i
		_hud.update(DT, _game)
		await process_frame
	_check(fired == 1 and absf(after * DT - VrHud.SKIP_HOLD) < 0.06, "preskakanje: %d puta, nakon %.2f s" % [fired, after * DT])


func _measure() -> void:
	_game.play = Game.Play.FREE
	var begin := Time.get_ticks_usec()
	for i in 1000:
		_game.sim.state.speed = 10.0 + i * 0.01
		_hud.update(DT, _game)
	print("  update: %.3f ms" % ((Time.get_ticks_usec() - begin) / 1e6))
