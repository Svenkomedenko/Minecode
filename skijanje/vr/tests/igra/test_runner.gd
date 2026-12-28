extends SceneTree
## Izvodi testove prave igre: učita glavni prizor, pusti virtualnog igrača i za svaki test ispiše redak
## `TEST {json}` koji tools/run-vr-tests.py upisuje u docs/testovi/vr.jsonl.
## Argumenti iza „--“: --ids=V01,V02 --out=<mapa> [--remote-port=N]

var game: Game
var player := TestPlayer.new()
var out := "/tmp"
var over_xr := false
## Programsko crtanje traje i 0,2 s po okviru. Zato se slika za oči crta samo u testovima izgleda i troška, a u ostalima
## (cijela igra, praćenje i OpenXR rade jednako) samo snimke.
var drawing := true
var time := 0.0

## Mjerenja koja se prate u svakom okviru svakog testa.
var falls := 0
var lowest := 0.0
var worst_tilt := 0.0
var top_speed := 0.0
var turns := 0
var off_piste := 0.0
var skiing := 0.0
var cpu := PackedFloat32Array()
var max_draws := 0
var max_triangles := 0

var _notes: Array[String] = []
var _failed: Array[String] = []
var _shot := ""
var _was_fallen := false
var _side := 0
var _capture: SubViewport
var _camera: Camera3D
var _ids: Array[String] = []
var _started := false
var _mask := 0xFFFFF


func _initialize() -> void:
	var options := {}
	for arg in OS.get_cmdline_user_args():
		var parts := arg.trim_prefix("--").split("=", true, 1)
		options[parts[0]] = parts[1] if parts.size() > 1 else "true"
	out = options["out"]
	_ids.assign(str(options["ids"]).split(","))
	if options.has("remote-port"):
		over_xr = true
		player.connect_remote(int(options["remote-port"]))
	else:
		player.create_trackers()
	_wipe()
	change_scene_to_file("res://main.tscn")


## Svaki niz testova počinje kao nova instalacija.
func _wipe() -> void:
	for file in DirAccess.get_files_at("user://"):
		if file.begins_with("duh-") or file in ["spremljeno.json", "udobnost.json"]:
			DirAccess.remove_absolute("user://" + file)


func _process(delta: float) -> bool:
	if current_scene == null:
		return false
	game = current_scene as Game
	time += delta
	player.tick(delta, game.rig)
	game.rig.camera.cull_mask = _mask if drawing else 0
	if not _started:
		_started = true
		_run()
	elif game.sim != null:
		_watch(delta)
	return false


func _watch(dt: float) -> void:
	var s := game.sim.state
	var fallen := s.mode == SkierState.Mode.FALLEN
	if fallen and not _was_fallen:
		falls += 1
	_was_fallen = fallen
	top_speed = maxf(top_speed, s.speed)
	if s.mode == SkierState.Mode.SKI:
		lowest = minf(lowest, s.pos.y - game.mountain.height(s.pos.x, s.pos.z))
		if s.speed > 1.0:
			skiing += dt
			if s.surface.sdf < 0.0:
				off_piste += dt
		var edge := s.left.edge + s.right.edge
		var side := 1 if edge > 0.2 else -1 if edge < -0.2 else 0
		if side != 0 and side != _side and s.speed > 2.0:
			turns += 1
			_side = side
	worst_tilt = maxf(worst_tilt, game.rig.origin.global_transform.basis.y.angle_to(Vector3.UP))
	cpu.append(Performance.get_monitor(Performance.TIME_PROCESS) * 1000.0)
	max_draws = maxi(max_draws, int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)))
	max_triangles = maxi(max_triangles, int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)))


func reset_watch() -> void:
	falls = 0
	lowest = 0.0
	worst_tilt = 0.0
	top_speed = 0.0
	turns = 0
	off_piste = 0.0
	skiing = 0.0
	cpu.clear()
	max_draws = 0
	max_triangles = 0


func _run() -> void:
	var book := VrScenarios.new(self)
	var broken := 0
	while not game.loaded and time < 240.0:
		await process_frame
	for id in _ids:
		var title := book.title(id)
		if title == "":
			push_error("Nepoznat test " + id)
			broken += 1
			continue
		_notes.clear()
		_failed.clear()
		_shot = ""
		reset_watch()
		player.relax()
		drawing = book.needs_picture(id)
		var started := Time.get_datetime_string_from_system(true).replace("T", " ")
		var from := Time.get_ticks_msec()
		var from_game := time
		if not game.loaded:
			_failed.append("igra se nije učitala")
		else:
			await book.run(id)
		if worst_tilt > 0.0001:
			_failed.append("obzor se nagnuo za %.2f°" % rad_to_deg(worst_tilt))
		if lowest < -0.05:
			_failed.append("skijaš je bio %.2f m ispod snijega" % -lowest)
		print("TEST ", JSON.stringify({
			"id": id, "naziv": title, "vrijeme": started, "prolaz": _failed.is_empty(),
			"trajanje": (Time.get_ticks_msec() - from) / 1000, "crtanje": drawing, "igra_s": snappedf(time - from_game, 0.1),
			"mjerenje": "; ".join(_notes), "snimka": _shot, "greska": "; ".join(_failed),
		}))
		player.relax()
		if game.loaded:
			game.to_menu()
		await wait(0.3)
	quit(1 if broken > 0 else 0)


# ---------------------------------------------------------------- za scenarije

func check(ok: bool, text: String) -> void:
	if not ok:
		_failed.append(text)


func note(text: String) -> void:
	_notes.append(text)


func wait(seconds: float) -> void:
	var until_time := time + seconds
	while time < until_time:
		await process_frame


## Čeka uvjet najviše `limit` sekundi igre.
func until(condition: Callable, limit: float) -> bool:
	var end := time + limit
	while time < end:
		if condition.call():
			return true
		await process_frame
	return condition.call()


func median_cpu() -> float:
	var sorted := cpu.duplicate()
	sorted.sort()
	return sorted[sorted.size() / 2] if not sorted.is_empty() else 0.0


## Slika iz igračeve glave, crta se zasebno jer pogled naočala ide izravno u OpenXR.
func shot(shot_name: String) -> void:
	if _capture == null:
		_capture = SubViewport.new()
		_capture.size = Vector2i(1280, 720)
		_capture.world_3d = root.find_world_3d()
		_capture.render_target_update_mode = SubViewport.UPDATE_DISABLED
		_capture.msaa_3d = Viewport.MSAA_4X
		_camera = Camera3D.new()
		_camera.fov = 80.0
		_capture.add_child(_camera)
		root.add_child(_capture)
		_camera.make_current()
	_camera.global_transform = game.rig.camera.global_transform
	_camera.near = 0.05
	_camera.far = 16000.0
	_camera.cull_mask = _mask
	_capture.render_target_update_mode = SubViewport.UPDATE_ONCE
	await process_frame
	await RenderingServer.frame_post_draw
	var image := _capture.get_texture().get_image()
	if image == null or image.is_empty():
		_failed.append("snimka je prazna")
		return
	image.convert(Image.FORMAT_RGB8)
	image.save_jpg(out.path_join(shot_name + ".jpg"), 0.82)
	_shot = "docs/snimke/testovi-vr/%s.jpg" % shot_name
