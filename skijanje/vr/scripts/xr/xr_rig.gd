class_name XrRig
extends Node3D
## Igrač u svijetu: prostor igranja, kamera, ručice, upravljanje, udobnost i titranje.
##
## U svakom okviru igra zove `sample(dt)`, preda rezultat fizici, pa `follow(dt, stanje)`.

## Kratak pritisak tipke izbornika. Dugi pritisak namješta sredinu i visinu.
signal menu_pressed
signal recentered

const HOLD_TO_RECENTER := 0.8
## Prostor igranja klizi za igračevim novim mjestom toliko sporo da se u vožnji ne primijeti.
const ANCHOR_SPEED := 0.12

var origin := XROrigin3D.new()
var camera := XRCamera3D.new()
var left_hand := XRController3D.new()
var right_hand := XRController3D.new()
var left_aim := XRController3D.new()
var right_aim := XRController3D.new()

var body := BodyControl.new()
var motion := RigMotion.new()
var haptics := Haptics.new()
var comfort := Comfort.new()
var hands := HandsView.new()
var buttons := XrButtons.new()

var head_valid := false
var left_valid := false
var right_valid := false
## Snimka pokreta za kasniji uvid; `null` kad se ne snima.
var recording: PoseClip
## Snimka koja zamjenjuje naočale i ručice; `null` u igri.
var playback: PoseClip

## Neutralni vrat u prostoru igranja za koji je svijet trenutačno poravnat.
var _anchor := Vector3(0.0, 1.55, 0.09)
var _eye_lift := 0.0
## Smjer u prostoru igranja koji odgovara `motion.yaw`.
var _play_yaw := 0.0
var _anchored := false
## Smjer gibanja u svijetu iz zadnjeg okvira.
var _travel := 0.0
var _menu_time := -1.0
var _stick_ready := true
var _record_time := 0.0
var _playback_time := 0.0
var _was_fallen := false
var _waiting_recenter := 0.0


func _init() -> void:
	origin.name = "Origin"
	add_child(origin)
	camera.name = "Camera"
	camera.near = 0.06
	camera.far = 12000.0
	# Dok nema naočala, pogled je u visini očiju.
	camera.position = Vector3(0.0, BodyControl.DEFAULT_EYE, 0.0)
	origin.add_child(camera)
	_controller(left_hand, "LeftHand", &"left_hand", &"grip")
	_controller(right_hand, "RightHand", &"right_hand", &"grip")
	_controller(left_aim, "LeftAim", &"left_hand", &"aim")
	_controller(right_aim, "RightAim", &"right_hand", &"aim")
	camera.add_child(comfort)
	hands.rig = self
	add_child(hands)


func _controller(node: XRController3D, node_name: String, tracker: StringName, pose: StringName) -> void:
	node.name = node_name
	node.tracker = tracker
	node.pose = pose
	node.position = Vector3(-0.25 if tracker == &"left_hand" else 0.25, 1.15, -0.35)
	origin.add_child(node)


func _ready() -> void:
	comfort.load_settings()
	apply_settings({})
	var xr := XRServer.find_interface("OpenXR") as OpenXRInterface
	if xr != null and xr.is_initialized():
		xr.pose_recentered.connect(_on_system_recenter)


func _exit_tree() -> void:
	var xr := XRServer.find_interface("OpenXR") as OpenXRInterface
	if xr != null and xr.pose_recentered.is_connected(_on_system_recenter):
		xr.pose_recentered.disconnect(_on_system_recenter)


## Mijenja postavke i odmah ih primjenjuje; spremanje je `comfort.save_settings()`.
func apply_settings(changes: Dictionary) -> void:
	comfort.apply(changes)
	var s := comfort.settings
	body.mode = BodyControl.Mode.BODY if s["control"] == "body" else BodyControl.Mode.STICK
	var posture: String = s["posture"]
	body.posture = BodyControl.Posture.AUTO
	if posture == "seated":
		body.posture = BodyControl.Posture.SEATED
	elif posture == "standing":
		body.posture = BodyControl.Posture.STANDING
	if body.posture != BodyControl.Posture.AUTO:
		body.seated = body.posture == BodyControl.Posture.SEATED
	body.sensitivity = s["sensitivity"]
	body.hands_assist = s["hands_assist"]
	body.lean_range_standing = s["lean_standing"]
	body.lean_range_seated = s["lean_seated"]
	body.grip_brake = s["grip_brake"]
	body.body_jump = s["body_jump"]
	var turn: String = s["turn"]
	motion.turn_mode = RigMotion.Turn.SMOOTH if turn == "smooth" else RigMotion.Turn.SNAP if turn == "snap" else RigMotion.Turn.FIXED
	motion.snap_angle = deg_to_rad(float(s["snap_angle"]))
	motion.bump_rate = [16.0, 10.0, 7.0][int(s["bumps"])]
	haptics.intensity = s["haptics"]


# ---------------------------------------------------------------- ulaz

## Čita naočale i ručice. Rezultat vrijedi do sljedećeg poziva.
func sample(dt: float, speed := 0.0) -> SkiInput:
	if playback != null:
		_play(dt)
	else:
		head_valid = _tracked(&"head", &"default")
		left_valid = _tracked(&"left_hand", &"grip")
		right_valid = _tracked(&"right_hand", &"grip")
		_read_buttons()
	_menu(dt)
	_snap_stick()
	if _waiting_recenter > 0.0:
		# Nakon sustavskog namještanja položaji se ustale tek za nekoliko okvira.
		_waiting_recenter -= dt
		if _waiting_recenter <= 0.0:
			recenter()
	body.skier_speed = speed
	if motion.turn_mode == RigMotion.Turn.FIXED and _anchored:
		body.facing_yaw = wrapf(_travel - (motion.yaw - _play_yaw), -PI, PI)
	else:
		body.facing_yaw = _play_yaw
	var known := body.calibrated
	var input := body.update(dt, camera.transform, left_hand.transform, right_hand.transform, buttons, head_valid, left_valid, right_valid)
	if body.calibrated and not known:
		_take_anchor()
	comfort.limit_input(input, speed)
	if recording != null:
		_record_time += dt
		recording.record(_record_time, camera.transform, left_hand.transform, right_hand.transform, buttons, head_valid, left_valid, right_valid)
	return input


func _play(dt: float) -> void:
	playback.sample(_playback_time)
	_playback_time += dt
	head_valid = playback.head_valid
	left_valid = playback.left_valid
	right_valid = playback.right_valid
	camera.transform = playback.head
	left_hand.transform = playback.left
	right_hand.transform = playback.right
	buttons = playback.buttons


func start_playback(clip: PoseClip) -> void:
	playback = clip
	playback.rewind()
	_playback_time = 0.0
	body.calibrated = false


static func _tracked(tracker_name: StringName, pose_name: StringName) -> bool:
	var tracker := XRServer.get_tracker(tracker_name) as XRPositionalTracker
	if tracker == null:
		return false
	var pose := tracker.get_pose(pose_name)
	return pose != null and pose.has_tracking_data


func _read_buttons() -> void:
	buttons.left_stick = left_hand.get_vector2(&"primary")
	buttons.right_stick = right_hand.get_vector2(&"primary")
	buttons.left_trigger = left_hand.get_float(&"trigger")
	buttons.right_trigger = right_hand.get_float(&"trigger")
	buttons.left_grip = left_hand.get_float(&"grip")
	buttons.right_grip = right_hand.get_float(&"grip")
	buttons.x = left_hand.is_button_pressed(&"ax_button")
	buttons.y = left_hand.is_button_pressed(&"by_button")
	buttons.a = right_hand.is_button_pressed(&"ax_button")
	buttons.b = right_hand.is_button_pressed(&"by_button")
	buttons.menu = left_hand.is_button_pressed(&"menu_button")


func _menu(dt: float) -> void:
	if buttons.menu:
		if _menu_time >= 0.0:
			_menu_time += dt
			if _menu_time > HOLD_TO_RECENTER:
				_menu_time = -2.0
				recenter()
				haptics.both(200.0, 0.5, 0.05)
		elif _menu_time > -1.5:
			_menu_time = 0.0
	else:
		if _menu_time >= 0.0:
			menu_pressed.emit()
		_menu_time = -1.0


func _snap_stick() -> void:
	# Kad je dostupna samo desna ručica, palica skreće.
	if not left_valid and body.mode == BodyControl.Mode.STICK:
		return
	var x := buttons.right_stick.x
	if absf(x) < 0.4:
		_stick_ready = true
	elif absf(x) > 0.7 and _stick_ready:
		_stick_ready = false
		_play_yaw = wrapf(_play_yaw + signf(x) * motion.snap_angle, -PI, PI)
		haptics.click(Haptics.Hand.RIGHT)


## Trenutačni stav postaje neutralan, a igrač gleda niz smjer vožnje.
func recenter() -> void:
	if not head_valid:
		return
	body.calibrate(camera.transform)
	_take_anchor()
	comfort.cover_now()
	comfort.uncover(0.25)
	recentered.emit()


func _on_system_recenter() -> void:
	_waiting_recenter = 0.1


func _take_anchor() -> void:
	_anchor = body.neutral_neck
	_play_yaw = body.neutral_yaw
	_eye_lift = _wanted_lift()
	_anchored = true


## Koliko pod prostora igranja treba podići da oči budu u visini skijaša.
func _wanted_lift() -> float:
	var eye := _anchor.y - BodyControl.NECK.y
	if eye < 0.6:
		# Pod nije poznat.
		return BodyControl.DEFAULT_EYE - eye
	return RigMotion.SKI_EYE - eye if body.seated else 0.0


# ---------------------------------------------------------------- položaj

func follow(dt: float, state: SkierState) -> void:
	motion.update(dt, state)
	_travel = RigMotion.travel_yaw(state)
	var fallen := state.mode == SkierState.Mode.FALLEN
	if fallen and not _was_fallen:
		comfort.cover_view(0.12)
	elif _was_fallen and not fallen:
		motion.place(state, true)
		comfort.cover_now()
		comfort.uncover(0.4)
	elif motion.jumped:
		comfort.cover_now()
		comfort.uncover(0.2)
	_was_fallen = fallen
	if not fallen:
		_slide_anchor(dt, _wanted_lift())
		_place_origin(motion.ground)
	comfort.update(dt, motion.yaw_rate, motion.acceleration, state.speed)
	haptics.update(dt, state)
	hands.update(dt, state, false)


## Umjesto `follow` dok lift nosi igrača. `eye` je visina očiju na sjedalu, `heading` smjer sjedala.
func follow_ride(dt: float, state: SkierState, eye: Vector3, heading: float, seated: bool) -> void:
	var back := Vector3(sin(heading), 0.0, cos(heading)) * BodyControl.NECK.z
	# `motion.ground` je pod prostora igranja: oči moraju doći točno u `eye`, bez obzira sjedi li igrač i stvarno.
	var floor_eye := body.neutral_neck.y - BodyControl.NECK.y
	_slide_anchor(dt, 0.0 if floor_eye > 0.6 else _wanted_lift())
	motion.ride(dt, Vector3(eye.x, eye.y - (floor_eye if floor_eye > 0.6 else BodyControl.DEFAULT_EYE), eye.z) + back, heading)
	_travel = heading
	if motion.jumped:
		comfort.cover_now()
		comfort.uncover(0.2)
	_place_origin(motion.ground)
	comfort.update(dt, motion.yaw_rate, motion.acceleration, 0.0)
	hands.update(dt, state, seated)


## Premještanje (povratak na vrh, preskočena vožnja): slika je već prekrivena.
func teleport(state: SkierState) -> void:
	motion.riding = false
	motion.place(state)
	_eye_lift = _wanted_lift()
	_anchor = body.neutral_neck
	_place_origin(motion.ground)
	hands.settle()
	comfort.cover_now()
	comfort.uncover(0.2)


func _slide_anchor(dt: float, lift: float) -> void:
	if not _anchored:
		return
	var to := body.neutral_neck - _anchor
	to.y = 0.0
	_anchor += to.limit_length(ANCHOR_SPEED * dt)
	_anchor.y = body.neutral_neck.y
	_eye_lift = move_toward(_eye_lift, lift, 0.25 * dt)


func _place_origin(ground: Vector3) -> void:
	var basis := Basis(Vector3.UP, motion.yaw - _play_yaw)
	var from := basis * Vector3(_anchor.x, 0.0, _anchor.z)
	origin.transform = Transform3D(basis, Vector3(ground.x - from.x, ground.y + _eye_lift, ground.z - from.z))


# ---------------------------------------------------------------- snimanje

func start_recording(seconds := 120.0) -> void:
	recording = PoseClip.new()
	recording.clip_name = "uredaj"
	recording.reserve(seconds, 90.0)
	_record_time = 0.0


func stop_recording() -> String:
	if recording == null:
		return ""
	var path := "user://snimke/pokret-%d.json" % int(Time.get_unix_time_from_system())
	var saved := recording.save(path) == OK
	recording = null
	return path if saved else ""
