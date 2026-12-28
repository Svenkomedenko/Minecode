class_name TestPlayer
extends RefCounted
## Virtualni igrač: tijelo (`BodyModel`) koje se naginje, čučne i maše rukama, a njegovi položaji ulaze u igru kao da
## dolaze iz naočala: preko Monadova pogona „remote“ (pravi OpenXR) ili, bez njega, preko praćenih uređaja u XRServeru.

const REACTION := 0.22
const HANDS: Array[String] = ["left", "right"]

var body := BodyModel.new(7)
## Željeno skretanje -1..1; tijelo ga izvodi naginjanjem, s vremenom reakcije.
var steer := 0.0
var crouch := 0.0
var ahead := 0.0
## 0..1: ruke raširene u plug.
var wide := 0.0
## 0..1: ruke ispred tijela u jajetu.
var tuck_hands := 0.0
var look_yaw := 0.0
var look_pitch := 0.0
var tilt := 0.0
## Vrijeme od početka zamaha; < 0 kad igrač ne odguruje.
var stroke := -1.0
var one_hand := false
var step_side := 0.0
var left_trigger := 0.0
var right_trigger := 0.0
var left_grip := 0.0
var right_grip := 0.0
var left_stick := Vector2.ZERO
var right_stick := Vector2.ZERO
var a := false
var b := false
var menu := false
var left_on := true
var right_on := true
## Točka u svijetu u koju desna ručica pokazuje; INF kad ne pokazuje.
var point := Vector3.INF
var full_lean := 0.13

var _time := 0.0
var _queue: Array[float] = []
var _lean := 0.0
var _rate := 0.0
var _remote: StreamPeerTCP
var _trackers := {}
var _packet := StreamPeerBuffer.new()
var _last := {}


func connect_remote(port: int) -> void:
	_remote = StreamPeerTCP.new()
	_remote.connect_to_host("127.0.0.1", port)


func create_trackers() -> void:
	var head := XRPositionalTracker.new()
	head.type = XRServer.TRACKER_HEAD
	head.name = "head"
	XRServer.add_tracker(head)
	_trackers["head"] = head
	for hand in HANDS:
		var tracker := XRControllerTracker.new()
		tracker.name = hand + "_hand"
		tracker.hand = XRPositionalTracker.TRACKER_HAND_LEFT if hand == "left" else XRPositionalTracker.TRACKER_HAND_RIGHT
		XRServer.add_tracker(tracker)
		_trackers[hand] = tracker


func relax() -> void:
	steer = 0.0; crouch = 0.0; ahead = 0.0; wide = 0.0; tuck_hands = 0.0
	look_yaw = 0.0; look_pitch = 0.0; tilt = 0.0; stroke = -1.0; one_hand = false; step_side = 0.0
	left_trigger = 0.0; right_trigger = 0.0; left_grip = 0.0; right_grip = 0.0
	left_stick = Vector2.ZERO; right_stick = Vector2.ZERO
	a = false; b = false; menu = false; left_on = true; right_on = true
	point = Vector3.INF


func tick(dt: float, rig: XrRig) -> void:
	_time += dt
	_queue.append(steer)
	var seen := 0.0
	if _queue.size() > int(REACTION / dt):
		seen = _queue.pop_front()
	# Trup se naginje kao prigušeno njihalo, oko 1 Hz.
	var steps := maxi(1, ceili(dt * 72.0))
	for i in steps:
		_rate += ((seen * full_lean - _lean) * 45.0 - _rate * 12.0) * dt / steps
		_lean += _rate * dt / steps
	body.relax()
	body.side = _lean + step_side
	body.roll = _lean * 0.6 + tilt
	body.crouch = crouch
	body.ahead = ahead
	body.yaw = look_yaw
	body.pitch = look_pitch
	for hand in 2:
		var at := BodyModel.READY.lerp(Vector3(0.62, -0.55, -0.05), wide).lerp(Vector3(0.07, -0.18, 0.38), tuck_hands)
		if stroke >= 0.0 and (hand == 1 or not one_hand):
			at = _stroke(fposmod(stroke, 1.1))
		if hand == 0:
			body.left = at
		else:
			body.right = at
	if stroke >= 0.0:
		stroke += dt
	body.solve(_time)
	if point.is_finite() and rig != null:
		_aim(rig)
	_send()


## Zamah kao u PoseLibrary: naprijed, ubod, odguravanje unatrag.
func _stroke(u: float) -> Vector3:
	var push := BodyModel.move(u, 0.45, 0.42)
	var back := 1.0 - BodyModel.move(u, 0.0, 0.42)
	return Vector3(0.25, -0.33, 0.45).lerp(Vector3(0.30, -0.60, -0.22), push + back if u < 0.45 else push)


## Ručica se okrene tako da zraka (`aim`) prođe kroz točku; pomak između drške i zrake čita se iz igre.
func _aim(rig: XrRig) -> void:
	var to_play := rig.origin.global_transform.affine_inverse()
	var target := to_play * point
	var offset := rig.right_hand.transform.affine_inverse() * rig.right_aim.transform
	var from := body.right_pose.origin
	for i in 2:
		var ray := Transform3D(Basis.looking_at(target - from), from)
		body.right_pose = ray * offset.affine_inverse()
		body.right_pose.origin = body.right_pose.origin
		from = (body.right_pose * offset).origin


func _send() -> void:
	if _remote != null:
		_send_remote()
		return
	_track("head", body.head_pose, ["default"])
	for hand in HANDS:
		var left := hand == "left"
		var tracker: XRPositionalTracker = _trackers[hand]
		if not (left_on if left else right_on):
			for n: String in ["default", "aim", "grip", "palm"]:
				tracker.invalidate_pose(n)
			continue
		_track(hand, body.left_pose if left else body.right_pose, ["default", "aim", "grip", "palm"])
		var trigger := left_trigger if left else right_trigger
		var grip := left_grip if left else right_grip
		tracker.set_input("trigger", trigger)
		tracker.set_input("trigger_click", trigger > 0.7)
		tracker.set_input("grip", grip)
		tracker.set_input("grip_click", grip > 0.7)
		tracker.set_input("primary", left_stick if left else right_stick)
		tracker.set_input("ax_button", a and not left)
		tracker.set_input("by_button", b and not left)
		tracker.set_input("menu_button", menu and left)


func _track(id: String, pose: Transform3D, names: Array) -> void:
	var tracker: XRPositionalTracker = _trackers[id]
	for n: String in names:
		tracker.set_pose(n, pose, Vector3.ZERO, Vector3.ZERO, XRPose.XR_TRACKING_CONFIDENCE_HIGH)


# Struktura r_remote_data iz Monada, 376 bajtova; vidi tools/sim/sim_runner.gd.
func _send_remote() -> void:
	_remote.poll()
	if _remote.get_status() != StreamPeerTCP.STATUS_CONNECTED:
		return
	if _remote.get_available_bytes() > 0:
		_remote.get_data(_remote.get_available_bytes())
	_packet.clear()
	_packet.put_data("mndrmt3".to_ascii_buffer())
	_packet.put_u8(0)
	for i in 24:
		_packet.put_float(0.0)
	_put_pose(body.head_pose)
	_packet.put_u32(0)
	for hand in HANDS:
		var left := hand == "left"
		_put_pose(body.left_pose if left else body.right_pose)
		for i in 11:
			_packet.put_float(0.0)
		var trigger := left_trigger if left else right_trigger
		var grip := left_grip if left else right_grip
		var stick := left_stick if left else right_stick
		_packet.put_float(trigger)
		_packet.put_float(grip)
		_packet.put_float(grip)
		_packet.put_float(stick.x)
		_packet.put_float(stick.y)
		for i in 3:
			_packet.put_float(0.0)
		var flags: Array[bool] = [false, left_on if left else right_on, menu and left, false, a and not left, false, b and not left, false,
			trigger > 0.7, trigger > 0.0, false, stick != Vector2.ZERO, false, false, false, false]
		for flag in flags:
			_packet.put_u8(int(flag))
	_remote.put_data(_packet.data_array)


func _put_pose(pose: Transform3D) -> void:
	var q := pose.basis.get_rotation_quaternion()
	for v: float in [q.x, q.y, q.z, q.w, pose.origin.x, pose.origin.y, pose.origin.z]:
		_packet.put_float(v)
