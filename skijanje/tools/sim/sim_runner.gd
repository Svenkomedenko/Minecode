extends SceneTree
## Vodi projekt po scenariju: pomiče glavu i ručice te sprema snimke zaslona.
##
## Isti scenarij radi na dva načina. S Monadom se položaji šalju njegovu upravljačkom programu
## „remote“ preko TCP-a, pa prolaze kroz pravi OpenXR. Bez Monada skripta sama objavljuje
## praćene uređaje u XRServeru, što XRCamera3D i XRController3D vide jednako.
##
## Argumenti iza „--“: --scenario=<json> --out=<mapa> [--scene=res://…] [--remote-port=4242] [--compositor-window]
## [--msaa=0|2|4] [--external-control]
## Oblik scenarija opisan je u docs/VR-ALAT.md.

const REMOTE_HEADER := "mndrmt3"
const HANDS := ["left", "right"]
const BUTTONS := ["trigger", "squeeze", "stick", "a", "b", "menu", "stick_click"]

var _options := {}
var _keys: Array = []
var _shots: Array = []
var _duration := 5.0
var _time := 0.0
var _frames := 0
var _started_ms := 0
var _last_us := 0
var _frame_times := PackedFloat32Array()
var _remote: StreamPeerTCP
var _trackers := {}
var _capture: SubViewport
var _capture_camera: Camera3D
var _busy := false
var _xr: OpenXRInterface


func _initialize() -> void:
	for arg in OS.get_cmdline_user_args():
		var parts := arg.trim_prefix("--").split("=", true, 1)
		_options[parts[0]] = parts[1] if parts.size() > 1 else "true"
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(_options["scenario"]))
	if not parsed is Dictionary:
		push_error("Neispravan scenarij: " + str(_options["scenario"]))
		quit(2)
		return
	var scenario: Dictionary = parsed
	_keys = scenario["keys"]
	_duration = scenario.get("duration", _keys[-1]["t"])
	_shots = scenario.get("shots", []).duplicate(true)
	DirAccess.make_dir_recursive_absolute(_options["out"])

	_xr = XRServer.find_interface("OpenXR") as OpenXRInterface
	if _options.has("remote-port"):
		if _xr == null or not _xr.is_initialized():
			push_error("OpenXR nije pokrenut; provjerite zapisnik Monada.")
			quit(3)
			return
		# Monado prima jednu vezu, pa je pri vanjskom upravljanju mora dobiti xr-remote.py.
		if not _options.has("external-control"):
			_remote = StreamPeerTCP.new()
			_remote.connect_to_host("127.0.0.1", int(_options["remote-port"]))
	else:
		_create_trackers()
	change_scene_to_file(_options.get("scene", ProjectSettings.get_setting("application/run/main_scene")))
	if _options.has("msaa"):
		root.msaa_3d = {"0": Viewport.MSAA_DISABLED, "2": Viewport.MSAA_2X, "4": Viewport.MSAA_4X}[_options["msaa"]]
	_started_ms = Time.get_ticks_msec()


func _process(delta: float) -> bool:
	if _keys.is_empty() or current_scene == null:
		return false
	_frames += 1
	_time += delta
	var now := Time.get_ticks_usec()
	if _last_us > 0 and not _busy:
		_frame_times.append((now - _last_us) / 1000.0)
	_last_us = now
	_apply(_sample(_time))
	if _capture == null:
		_create_capture()
	var camera := root.get_camera_3d()
	if camera != null:
		_capture_camera.global_transform = camera.global_transform
		_capture_camera.near = camera.near
		_capture_camera.far = camera.far
		_capture_camera.cull_mask = camera.cull_mask
	if not _busy and not _shots.is_empty() and _time >= _shots[0]["t"]:
		_busy = true
		_take_shot(_shots.pop_front()["name"])
	if _time >= _duration and _shots.is_empty() and not _busy:
		_report()
		return true
	return false


func _report() -> void:
	var wall := (Time.get_ticks_msec() - _started_ms) / 1000.0
	_frame_times.sort()
	print("SIM: %d okvira, %.1f s igre, %.1f s stvarnog vremena, medijan okvira %.1f ms" % [
		_frames, _time, wall, _frame_times[_frame_times.size() / 2]])
	if _xr != null and _xr.is_initialized():
		print("SIM: OpenXR stanje sesije %d, veličina oka %s" % [_xr.get_session_state(), _xr.get_render_target_size()])


# Kamera u naočalama crta izravno u OpenXR-ove slike, pa se mono pogled za snimku crta zasebno.
func _create_capture() -> void:
	_capture = SubViewport.new()
	_capture.size = Vector2i(1280, 720)
	_capture.world_3d = root.find_world_3d()
	_capture.render_target_update_mode = SubViewport.UPDATE_DISABLED
	_capture.msaa_3d = Viewport.MSAA_4X
	_capture_camera = Camera3D.new()
	_capture_camera.fov = 80.0
	_capture.add_child(_capture_camera)
	root.add_child(_capture)
	_capture_camera.make_current()


func _take_shot(shot_name: String) -> void:
	_capture.render_target_update_mode = SubViewport.UPDATE_ONCE
	await process_frame
	await RenderingServer.frame_post_draw
	_save(_capture.get_texture().get_image(), shot_name)
	if _options.has("compositor-window"):
		_save_compositor(shot_name)
	_print_poses(shot_name)
	_busy = false


# Ispisuje što igra doista vidi, pa se odstupanje od scenarija prepoznaje i bez gledanja slike.
func _print_poses(shot_name: String) -> void:
	for tracker_name: String in ["head", "left_hand", "right_hand"]:
		var tracker := XRServer.get_tracker(tracker_name) as XRPositionalTracker
		if tracker == null:
			print("SIM: %s %s nije praćeno" % [shot_name, tracker_name])
			continue
		var pose := tracker.get_pose("default" if tracker_name == "head" else "grip")
		if pose == null:
			print("SIM: %s %s nema položaj" % [shot_name, tracker_name])
			continue
		print("SIM: %s %s položaj %.2v kutovi %.0v okidač %s" % [shot_name, tracker_name, pose.transform.origin,
			pose.transform.basis.get_euler() * (180.0 / PI), tracker.get_input("trigger")])


func _save(image: Image, shot_name: String) -> void:
	if image == null or image.is_empty():
		push_error("Snimka %s je prazna." % shot_name)
		return
	image.convert(Image.FORMAT_RGB8)
	var small := image.duplicate() as Image
	small.resize(64, 36, Image.INTERPOLATE_BILINEAR)
	var sum := 0.0
	for y in 36:
		for x in 64:
			sum += small.get_pixel(x, y).get_luminance()
	image.save_png(str(_options["out"]).path_join(shot_name + ".png"))
	print("SIM: snimka %s %dx%d, prosječna svjetlina %.3f" % [shot_name, image.get_width(), image.get_height(), sum / (64 * 36)])


# Uz kompozitor „xcb“ Monado oba oka iscrtava u prozor na istom virtualnom zaslonu.
func _save_compositor(shot_name: String) -> void:
	_save(DisplayServer.screen_get_image(DisplayServer.get_primary_screen()), shot_name + "-oci")


# --- scenarij ---

func _sample(t: float) -> Dictionary:
	var next := 0
	while next < _keys.size() and _keys[next]["t"] <= t:
		next += 1
	var from: Dictionary = _keys[maxi(next - 1, 0)]
	var to: Dictionary = _keys[mini(next, _keys.size() - 1)]
	var span: float = to["t"] - from["t"]
	var weight := clampf((t - from["t"]) / span, 0.0, 1.0) if span > 0.0 else 0.0
	var state := {"head": _pose(from, to, "head", Vector3(0, 1.7, 0), weight, span)}
	for hand: String in HANDS:
		var side := -0.25 if hand == "left" else 0.25
		var sampled := _pose(from, to, hand, Vector3(side, 1.1, -0.35), weight, span)
		var a: Dictionary = from.get(hand, {})
		var b: Dictionary = to.get(hand, a)
		for button: String in BUTTONS:
			if button == "stick":
				sampled[button] = _vector2(a.get(button, [0, 0])).lerp(_vector2(b.get(button, [0, 0])), weight)
			else:
				sampled[button] = lerpf(float(a.get(button, 0)), float(b.get(button, 0)), weight)
		state[hand] = sampled
	return state


func _pose(from: Dictionary, to: Dictionary, part: String, fallback: Vector3, weight: float, span: float) -> Dictionary:
	var a: Dictionary = from.get(part, {})
	var b: Dictionary = to.get(part, a)
	var position_a := _vector3(a.get("pos", [fallback.x, fallback.y, fallback.z]))
	var position_b := _vector3(b.get("pos", [position_a.x, position_a.y, position_a.z]))
	var rotation_a := _rotation(a.get("rot", [0, 0, 0]))
	var rotation_b := _rotation(b.get("rot", a.get("rot", [0, 0, 0])))
	var velocity := (position_b - position_a) / span if span > 0.0 and weight < 1.0 else Vector3.ZERO
	return {"pos": position_a.lerp(position_b, weight), "quat": rotation_a.slerp(rotation_b, weight), "vel": velocity}


func _vector2(value: Array) -> Vector2:
	return Vector2(value[0], value[1])


func _vector3(value: Array) -> Vector3:
	return Vector3(value[0], value[1], value[2])


func _rotation(degrees: Array) -> Quaternion:
	return Quaternion.from_euler(_vector3(degrees) * (PI / 180.0))


func _apply(state: Dictionary) -> void:
	if _remote != null:
		_send_remote(state)
	elif not _trackers.is_empty():
		_update_trackers(state)


# --- Monado, upravljački program „remote“ (struct r_remote_data, 376 bajtova) ---

func _send_remote(state: Dictionary) -> void:
	_remote.poll()
	if _remote.get_status() != StreamPeerTCP.STATUS_CONNECTED:
		return
	if _remote.get_available_bytes() > 0:
		_remote.get_data(_remote.get_available_bytes())
	var packet := StreamPeerBuffer.new()
	packet.put_data(REMOTE_HEADER.to_ascii_buffer())
	packet.put_u8(0)
	for i in 24:
		packet.put_float(0.0)
	_put_pose(packet, state["head"])
	packet.put_u32(0)
	for hand: String in HANDS:
		var data: Dictionary = state[hand]
		_put_pose(packet, data)
		_put_vector3(packet, data["vel"])
		_put_vector3(packet, Vector3.ZERO)
		for i in 5:
			packet.put_float(0.0)
		packet.put_float(data["trigger"])
		packet.put_float(data["squeeze"])
		packet.put_float(data["squeeze"])
		packet.put_float(data["stick"].x)
		packet.put_float(data["stick"].y)
		for i in 3:
			packet.put_float(0.0)
		var flags := [false, true, data["menu"] > 0.5, false, data["a"] > 0.5, false, data["b"] > 0.5, false,
			data["trigger"] > 0.7, data["trigger"] > 0.0, data["stick_click"] > 0.5, data["stick"] != Vector2.ZERO,
			false, false, false, false]
		for flag: bool in flags:
			packet.put_u8(int(flag))
	_remote.put_data(packet.data_array)


func _put_pose(packet: StreamPeerBuffer, data: Dictionary) -> void:
	var quat: Quaternion = data["quat"]
	packet.put_float(quat.x)
	packet.put_float(quat.y)
	packet.put_float(quat.z)
	packet.put_float(quat.w)
	_put_vector3(packet, data["pos"])


func _put_vector3(packet: StreamPeerBuffer, value: Vector3) -> void:
	packet.put_float(value.x)
	packet.put_float(value.y)
	packet.put_float(value.z)


# --- bez OpenXR-a ---

func _create_trackers() -> void:
	var head := XRPositionalTracker.new()
	head.type = XRServer.TRACKER_HEAD
	head.name = "head"
	XRServer.add_tracker(head)
	_trackers["head"] = head
	for hand: String in HANDS:
		var tracker := XRControllerTracker.new()
		tracker.name = hand + "_hand"
		tracker.hand = XRPositionalTracker.TRACKER_HAND_LEFT if hand == "left" else XRPositionalTracker.TRACKER_HAND_RIGHT
		XRServer.add_tracker(tracker)
		_trackers[hand] = tracker


func _update_trackers(state: Dictionary) -> void:
	_set_pose(_trackers["head"], ["default"], state["head"])
	for hand: String in HANDS:
		var data: Dictionary = state[hand]
		var tracker: XRPositionalTracker = _trackers[hand]
		_set_pose(tracker, ["default", "aim", "grip", "palm"], data)
		# Imena odgovaraju radnjama iz openxr_action_map.tres.
		tracker.set_input("trigger", data["trigger"])
		tracker.set_input("trigger_click", data["trigger"] > 0.7)
		tracker.set_input("grip", data["squeeze"])
		tracker.set_input("grip_click", data["squeeze"] > 0.7)
		tracker.set_input("primary", data["stick"])
		tracker.set_input("primary_click", data["stick_click"] > 0.5)
		tracker.set_input("ax_button", data["a"] > 0.5)
		tracker.set_input("by_button", data["b"] > 0.5)
		tracker.set_input("menu_button", data["menu"] > 0.5)


func _set_pose(tracker: XRPositionalTracker, pose_names: Array, data: Dictionary) -> void:
	var transform := Transform3D(Basis(data["quat"]), data["pos"])
	for pose_name: String in pose_names:
		tracker.set_pose(pose_name, transform, data["vel"], Vector3.ZERO, XRPose.XR_TRACKING_CONFIDENCE_HIGH)
