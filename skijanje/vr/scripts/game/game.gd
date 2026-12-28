class_name Game
extends Node3D
## Vodi VR igru: učitavanje u pozadini, načine igre, petlju i veze među modulima. Odgovara `web/src/game/game.ts`.

signal world_ready

enum Play { MENU, FREE, RACE, TUTORIAL }

const MAX_FRAME := 0.25
const PLAYER_ID := &"igrac"
const MEDALS: Array[String] = ["", "bronze", "silver", "gold"]
## Najveća brzina (m/s) koju pomoć početnicima dopušta prije blagog pluga, prema težini staze.
const ASSIST_LIMIT := { "green": 13.0, "blue": 17.0, "red": 22.0, "black": 22.0 }

var play: Play = Play.MENU
var paused := false
var loaded := false
var mountain: Mountain
var physics := {}
var sim: SkierSim
var rig := XrRig.new()
var texts := Texts.new()
var storage: Storage
var menu: VrMenu
var hud: VrHud
var audio: GameAudio
var world: WorldView
var lifts: LiftSystem
var crowd: Crowd
var shadows: ContactShadows
var race: RaceSession
var tutorial: Tutorial
## Naredba iz zadnjeg okvira; čitaju je i testovi.
var intent := SkiInput.new()
## Trajanje pokretanja po dijelovima, ms od početka programa.
var marks := {}

var _again := Callable()
var _opponents: Array[SkierActor] = []
var _ghost: SkierActor
var _ghost_state: SkierState
var _start_y := 0.0
var _outside := 0.0
var _was_fallen := false
var _result_shown := false
var _hit := Mountain.PisteHit.new()
var _load_task := -1
var _pending := Callable()
var _medals := {}


func _ready() -> void:
	process_priority = -10
	storage = Storage.new()
	texts.set_lang(storage.settings["lang"])
	texts.changed.connect(func() -> void: hud.refresh())
	add_child(rig)
	rig.menu_pressed.connect(_on_menu_button)
	rig.recentered.connect(_on_recentered)
	menu = VrMenu.new(texts)
	add_child(menu)
	hud = VrHud.new(texts, rig)
	add_child(hud)
	audio = GameAudio.new()
	add_child(audio)
	audio.apply_settings(storage.settings)
	_connect_menu()
	mark("sucelje")
	_load_task = WorkerThreadPool.add_task(_load, true, "planina")


func _exit_tree() -> void:
	if _load_task >= 0:
		WorkerThreadPool.wait_for_task_completion(_load_task)
	if race != null:
		race.dispose()


func mark(label: String) -> void:
	marks[label] = Time.get_ticks_msec()
	print("[vrijeme] ", label, " ", marks[label], " ms")


# ---------------------------------------------------------------- učitavanje

func _load() -> void:
	physics = Mountain.read_json("res://podaci/fizika.json")
	_medals = Mountain.read_json("res://podaci/medalje.json")
	mountain = Mountain.load_from()
	for r: Dictionary in mountain.data["races"]:
		if _medals.has(r["id"]):
			r["medals"] = _medals[r["id"]]


## Planina se računa u pozadini; čvorovi nastaju u glavnoj niti, raspoređeni po okvirima.
func _finish_loading() -> void:
	WorkerThreadPool.wait_for_task_completion(_load_task)
	_load_task = -1
	sim = SkierSim.new(mountain, physics)
	rig.hands.mountain = mountain
	menu.setup(mountain.data, _medals)
	menu.set_records(storage.records)
	menu.set_settings(all_settings())
	_place(_spawn("restoran"))
	menu.open("main" if rig.body.calibrated else "calibrate", rig.camera.global_transform)
	mark("izbornik")
	await get_tree().process_frame
	world = WorldView.new()
	add_child(world)
	world.setup(mountain, _quality())
	await world.ready_to_show
	world.set_conditions(storage.settings["conditions"])
	lifts = LiftSystem.new()
	add_child(lifts)
	lifts.setup(mountain, _quality())
	lifts.register(world)
	lifts.set_night(storage.settings["conditions"] == "night")
	await get_tree().process_frame
	ActorMaterials.register(world)
	rig.comfort.register(world)
	shadows = ContactShadows.new(mountain)
	add_child(shadows)
	crowd = Crowd.new()
	add_child(crowd)
	crowd.setup(mountain, physics, 6 if _quality() == 0 else 10)
	loaded = true
	mark("planina")
	audio.set_music("menu")
	world_ready.emit()
	if _pending.is_valid():
		_pending.call()
		_pending = Callable()


## 0 za Quest 2, 1 za Quest 3 i 3S, 2 za jače računalo.
func _quality() -> int:
	match storage.settings["quality"]:
		"low": return 0
		"medium": return 1
		"high": return 2
	var device := RenderingServer.get_video_adapter_name()
	return 0 if device.contains("650") else 1


func all_settings() -> Dictionary:
	return storage.settings.merged(rig.comfort.settings)


# ---------------------------------------------------------------- naredbe

func start_free(spawn_id: String, conditions := "") -> void:
	if not loaded:
		_pending = start_free.bind(spawn_id, conditions)
		return
	if conditions != "":
		set_setting("conditions", conditions)
	_begin(Play.FREE, _spawn(spawn_id), start_free.bind(spawn_id))
	crowd.visible = true


func start_race(race_id: String, difficulty := "easy", use_ghost := false) -> void:
	if not loaded:
		_pending = start_race.bind(race_id, difficulty, use_ghost)
		return
	var data := _by_id(mountain.data["races"], race_id)
	if data.is_empty():
		return
	_begin(Play.RACE, data["start"], start_race.bind(race_id, difficulty, use_ghost))
	var best: float = (storage.records.get(race_id, {}) as Dictionary).get("time", INF)
	var ghost := storage.ghost(race_id)
	var level: RaceSession.Difficulty = { "easy": 0, "medium": 1, "hard": 2 }.get(difficulty, 0)
	race = RaceSession.new(mountain, data, level, physics, texts.t("race.you"), ghost if use_ghost else null, best, ghost)
	world.set_race(data)
	for r in race.snapshot.opponents:
		var actor := SkierActor.new(r.color)
		add_child(actor)
		_opponents.append(actor)
	if race.snapshot.ghost != null:
		_ghost = SkierActor.new(Color(0.05, 0.32, 1.0), true)
		_ghost_state = SkierState.new()
		add_child(_ghost)


func start_tutorial() -> void:
	if not loaded:
		_pending = start_tutorial
		return
	_begin(Play.TUTORIAL, mountain.data["tutorial"]["start"], start_tutorial)
	tutorial = Tutorial.new()


func restart() -> void:
	if _again.is_valid():
		_again.call()


func pause() -> void:
	if play == Play.MENU or paused or _result_shown:
		return
	paused = true
	var p := sim.state.pos
	menu.set_ride(play == Play.RACE, Vector3(p.x, p.z, sim.state.heading))
	menu.open("pause", rig.camera.global_transform)


func resume() -> void:
	if play == Play.MENU:
		return
	paused = false
	menu.close()


func to_menu() -> void:
	_clear()
	play = Play.MENU
	paused = false
	_place(_spawn("restoran"))
	audio.set_music("menu")
	menu.set_records(storage.records)
	menu.open("main", rig.camera.global_transform)


func set_setting(key: String, value: Variant) -> void:
	if rig.comfort.settings.has(key):
		rig.apply_settings({ key: value })
		rig.comfort.save_settings()
		return
	var before: Variant = storage.settings.get(key)
	storage.set_setting(key, value)
	audio.apply_settings(storage.settings)
	if value == before:
		return
	if key == "lang":
		texts.set_lang(value)
	elif key == "conditions" and world != null:
		world.set_conditions(value)
		if lifts != null:
			lifts.set_night(value == "night")
	elif key == "quality" and world != null:
		world.set_quality(_quality())


func board_lift() -> void:
	if play != Play.RACE and sim.state.mode == SkierState.Mode.SKI and lifts.request_board(sim.state):
		audio.cue("board")


func skip_lift() -> void:
	lifts.skip()


func recover() -> void:
	if sim.state.mode == SkierState.Mode.FALLEN:
		sim.recover()


func teleport(x: float, z: float, heading: float, speed := 0.0) -> void:
	if lifts != null:
		lifts.cancel()
	sim.reset(x, z, heading, speed)
	_start_y = sim.state.pos.y
	rig.teleport(sim.state)


# ---------------------------------------------------------------- veze

func _connect_menu() -> void:
	menu.start_free.connect(start_free)
	menu.start_race.connect(start_race)
	menu.start_tutorial.connect(start_tutorial)
	menu.restart.connect(restart)
	menu.resume.connect(resume)
	menu.to_menu.connect(to_menu)
	menu.recenter.connect(rig.recenter)
	menu.calibrate_height.connect(_calibrate)
	menu.clear_records.connect(storage.clear_records)
	menu.setting_changed.connect(set_setting)
	menu.clicked.connect(_on_click)


func _calibrate() -> void:
	rig.recenter()
	menu.calibrated()


func _on_click(hand: int) -> void:
	audio.cue("click")
	rig.haptics.click(hand as Haptics.Hand)


func _on_menu_button() -> void:
	if play == Play.MENU:
		return
	if paused:
		resume()
	else:
		pause()


func _on_recentered() -> void:
	if menu.is_open:
		menu.place(rig.camera.global_transform)


## Naočale skinute s glave ili otvoren sustavski izbornik.
func on_focus_changed(focused: bool) -> void:
	audio.set_suspended(not focused)
	if not focused:
		pause()


# ---------------------------------------------------------------- petlja

func _process(delta: float) -> void:
	if _load_task >= 0 and WorkerThreadPool.is_task_completed(_load_task):
		_finish_loading()
	if sim == null:
		rig.sample(delta)
		return
	var dt := minf(MAX_FRAME, delta)
	var input := rig.sample(dt, sim.state.speed)
	if menu.is_open:
		menu.update(dt, rig.left_aim.global_transform, rig.right_aim.global_transform, rig.buttons, rig.left_valid, rig.right_valid)
	if loaded and not paused:
		_step(dt, input)
	_present(dt)


func _step(dt: float, input: SkiInput) -> void:
	var s := sim.state
	var playing := play != Play.MENU
	if playing:
		_copy_intent(input)
		if _result_shown:
			intent.clear()
			intent.wedge = 0.7
		elif storage.settings["assist"] and play != Play.RACE:
			_assist(s)
		var riding := lifts.ride.phase != LiftKinematics.Phase.NONE
		if riding:
			if hud.skip_pressed(rig.buttons):
				skip_lift()
		elif not (race != null and race.snapshot.phase == RaceSession.Phase.COUNTDOWN):
			sim.update(dt, intent)
		if s.landing > 1.2:
			audio.cue("land", minf(1.0, s.landing / 6.0))
		var fallen := s.mode == SkierState.Mode.FALLEN
		if fallen and not _was_fallen:
			audio.cue("fall")
		if fallen and s.fall_time > 1.0 and (hud.confirm_pressed(rig.buttons) or s.fall_time > 4.0):
			sim.recover()
		_was_fallen = fallen
		_keep_in_bounds(dt)
	var eye := rig.camera.global_position
	lifts.update(dt, eye)
	if playing:
		_ride(s)
	if crowd.visible:
		crowd.update(dt, eye)
	if race != null:
		_update_race(dt)
	if tutorial != null:
		_update_tutorial(dt, s)
	if playing:
		_snow(s)


func _copy_intent(from: SkiInput) -> void:
	intent.steer = from.steer
	intent.edge = from.edge
	intent.wedge = from.wedge
	intent.brake = from.brake
	intent.tuck = from.tuck
	intent.pole = from.pole
	intent.jump = from.jump
	intent.fore_aft = from.fore_aft


## Na strmini blago prikoči; nikad ne skreće umjesto igrača.
func _assist(s: SkierState) -> void:
	if s.mode != SkierState.Mode.SKI or s.speed < 9.0 or intent.tuck > 0.2:
		return
	mountain.nearest_piste(s.pos.x, s.pos.z, _hit)
	var piste := mountain.piste(_hit.index)
	if piste.is_empty():
		return
	var excess := (s.speed - float(ASSIST_LIMIT[piste["color"]])) / 6.0
	if excess > 0.0:
		intent.wedge = maxf(intent.wedge, minf(0.55, excess * 0.55))


func _ride(s: SkierState) -> void:
	var ride := lifts.ride
	if ride.phase != LiftKinematics.Phase.NONE:
		sim.attach(ride.feet, ride.heading)
		return
	var exit := lifts.take_exit()
	if exit != null:
		sim.reset(exit.pos.x, exit.pos.z, exit.heading)
		sim.release(exit.speed)
		_start_y = s.pos.y
		rig.teleport(s)
		audio.cue("unboard")
	elif play != Play.RACE and s.mode == SkierState.Mode.SKI:
		if lifts.auto_board(s):
			audio.cue("board")
		elif hud.confirm_pressed(rig.buttons) and lifts.prompt(s.pos, s.speed) != null:
			board_lift()


func _update_race(dt: float) -> void:
	race.update(dt, sim.state)
	for e in race.drain_events():
		match e.kind:
			RaceSession.EventKind.BEEP:
				audio.cue("beepFinal" if e.final else "beep")
				rig.haptics.both(160.0, 0.6 if e.final else 0.3, 0.12)
			RaceSession.EventKind.GATE:
				audio.cue("gate" if e.ok else "gateMiss")
				if e.ok:
					world.hit_gate(e.index)
					rig.haptics.gate_hit(Haptics.Hand.LEFT if sim.state.lean < 0.0 else Haptics.Hand.RIGHT)
				else:
					hud.toast("race.gateMissed", { "seconds": race.snapshot.race["missPenalty"] })
			RaceSession.EventKind.FINISH:
				_finish_race(e.result)
	var snap := race.snapshot
	world.set_next_gate(snap.player.next_gate)
	for k in _opponents.size():
		var o := snap.opponents[k]
		_opponents[k].update(dt, o.state)
		world.add_track(StringName(o.id), o.state.left, o.state.right, o.state.skid, o.state.carve, o.state.mode == SkierState.Mode.SKI)
	if _ghost != null:
		_pose_ghost(snap.ghost)
		_ghost.update(dt, _ghost_state)


func _finish_race(result: RaceSession.Result) -> void:
	if result.record:
		storage.set_record(result.race_id, result.time, MEDALS[result.medal])
		var run := race.recorded_ghost()
		if run != null:
			storage.save_ghost(run)
	audio.cue("finish")
	audio.cue("medal" if result.medal != RaceSession.Medal.NONE else "cheer")
	menu.set_records(storage.records)
	_result_shown = true
	menu.show_result(result, rig.camera.global_transform)


## Duh nema simulaciju, pa se skije postavljaju usporedno ispod zapisanog položaja.
func _pose_ghost(pose: Ghost.Pose) -> void:
	var g := _ghost_state
	g.pos = pose.pos
	g.heading = pose.heading
	g.lean = pose.lean
	g.tuck = pose.tuck
	_ghost_ski(g, g.left, -0.13)
	_ghost_ski(g, g.right, 0.13)


func _ghost_ski(g: SkierState, ski: SkierState.SkiPose, side: float) -> void:
	var x := g.pos.x + cos(g.heading) * side
	var z := g.pos.z - sin(g.heading) * side
	ski.pos = Vector3(x, mountain.height(x, z), z)
	ski.heading = g.heading
	ski.edge = g.lean


func _update_tutorial(dt: float, s: SkierState) -> void:
	match tutorial.update(dt, s, intent, lifts.ride.phase != LiftKinematics.Phase.NONE):
		Tutorial.Outcome.STEP:
			audio.cue("gate")
			hud.toast("tutorial.stepDone")
		Tutorial.Outcome.DONE:
			storage.finish_tutorial()
			tutorial = null
			play = Play.FREE
			crowd.visible = true
			hud.toast("tutorial.complete")


func _snow(s: SkierState) -> void:
	var on_snow := s.mode == SkierState.Mode.SKI
	world.add_track(PLAYER_ID, s.left, s.right, s.skid, s.carve, on_snow)
	if on_snow and s.speed > 2.5:
		var amount := minf(1.0, (s.skid * 1.1 + s.carve * 0.3 + s.wedge * 0.35) * minf(1.0, s.speed / 13.0))
		var powder := s.surface.powder * minf(1.0, s.speed / 9.0)
		if amount > 0.05 or powder > 0.1:
			var side := -1.0 if s.lean > 0.0 else 1.0
			var outer := s.left if s.lean > 0.0 else s.right
			var dir := Vector3(s.vel.x * 0.35 + cos(s.heading) * side * s.speed * 0.35, 1.0 + s.speed * 0.09,
				s.vel.z * 0.35 - sin(s.heading) * side * s.speed * 0.35)
			world.emit_snow(outer.pos, dir, maxf(amount, powder * 0.8), &"powder" if powder > amount else &"spray")
	if s.landing > 1.0:
		world.emit_snow(s.pos, Vector3(s.vel.x * 0.5, 1.8, s.vel.z * 0.5), minf(1.0, s.landing / 6.0), &"landing")
	if s.mode == SkierState.Mode.FALLEN and s.speed > 1.5:
		world.emit_snow(s.pos, Vector3(s.vel.x * 0.5, 1.8, s.vel.z * 0.5), minf(1.0, s.speed / 12.0), &"fall")


func _keep_in_bounds(dt: float) -> void:
	var p := sim.state.pos
	var b: Dictionary = mountain.data["bounds"]
	if p.x >= float(b["minX"]) and p.x <= float(b["maxX"]) and p.z >= float(b["minZ"]) and p.z <= float(b["maxZ"]):
		_outside = 0.0
		return
	if _outside == 0.0:
		hud.toast("free.outOfBounds")
	_outside += dt
	if _outside > 5.0:
		_outside = 0.0
		_return_to_piste(p)


func _return_to_piste(p: Vector3) -> void:
	var best := INF
	var at := Vector3.ZERO
	for piste: Dictionary in mountain.data["pistes"]:
		var line: Array = piste["line"]
		for k in range(1, line.size() - 1):
			var a: Array = line[k]
			var d := Vector2(float(a[0]) - p.x, float(a[1]) - p.z).length_squared()
			if d < best:
				best = d
				var n: Array = line[k + 1]
				at = Vector3(a[0], a[1], atan2(float(a[0]) - float(n[0]), float(a[1]) - float(n[1])))
	teleport(at.x, at.y, at.z)


func _present(dt: float) -> void:
	var s := sim.state
	var ride: LiftKinematics.LiftRide = lifts.ride if lifts != null else null
	var on_ride := ride != null and (ride.phase == LiftKinematics.Phase.RIDING or ride.phase == LiftKinematics.Phase.UNLOADING)
	if on_ride:
		rig.follow_ride(dt, s, ride.eye, ride.heading, ride.seated)
	else:
		rig.follow(dt if not paused else 0.0, s)
	hud.update(dt, self)
	audio.update(dt, s, ride, lifts.nearest_distance(s.pos) if lifts != null else 1e3, storage.settings["conditions"],
		paused or play == Play.MENU, rig.camera.global_transform)
	if shadows != null:
		_cast_shadows(s, ride.seated if on_ride else false)
	if world != null:
		world.update(dt, rig.camera.global_position, 0.0 if play == Play.MENU else s.speed)


## Mrlje ispod skija igrača, protivnika i bliske publike; na sjedalu skije vise u zraku.
func _cast_shadows(own: SkierState, seated: bool) -> void:
	shadows.begin()
	if not seated:
		shadows.add(own)
	if race != null:
		for o in race.snapshot.opponents:
			shadows.add(o.state)
	if crowd != null and crowd.visible:
		crowd.cast(shadows)
	shadows.end()


# ---------------------------------------------------------------- pomoćno

func _begin(next: Play, pose: Dictionary, again: Callable) -> void:
	_clear()
	play = next
	_again = again
	paused = false
	_place(pose)
	menu.close()
	audio.set_music("race" if next == Play.RACE else "free")


func _place(pose: Dictionary) -> void:
	sim.reset(pose["x"], pose["z"], pose["heading"])
	_start_y = sim.state.pos.y
	_outside = 0.0
	_was_fallen = false
	rig.teleport(sim.state)


func _clear() -> void:
	lifts.cancel()
	crowd.visible = false
	if race != null:
		race.dispose()
	race = null
	tutorial = null
	world.set_race({})
	for actor in _opponents:
		actor.queue_free()
	_opponents.clear()
	if _ghost != null:
		_ghost.queue_free()
	_ghost = null
	_ghost_state = null
	_result_shown = false


func drop() -> float:
	return maxf(0.0, _start_y - sim.state.pos.y)


func _spawn(id: String) -> Dictionary:
	var found := _by_id(mountain.data["spawns"], id)
	return found if not found.is_empty() else mountain.data["spawns"][0]


static func _by_id(list: Array, id: String) -> Dictionary:
	for entry: Dictionary in list:
		if entry["id"] == id:
			return entry
	return {}
