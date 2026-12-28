extends SceneTree
## Provjere skijaša i publike. Pokretanje: tools/godot.sh --path vr --script res://tests/skijasi/test_skijasi.gd

const DT := 1.0 / 72.0

var _checks := 0
var _failures := 0
var _bones: Skeleton3D


func _initialize() -> void:
	_bones = SkierActor.build_skeleton()
	_model()
	_poses()
	await _crowd()
	_bones.free()
	print("SKIJASI: %d provjera, %d neuspjelih" % [_checks, _failures])
	quit(1 if _failures > 0 else 0)


func _check(ok: bool, text: String) -> void:
	_checks += 1
	if not ok:
		_failures += 1
		print("  NE  ", text)


func _model() -> void:
	var data: Dictionary = Mountain.read_json(ProjectSettings.globalize_path("res://").path_join("../shared/modeli/modeli.json"))
	var list: Array = data["skier"]["bones"]
	_check(list.size() == SkierPose.NAMES.size(), "broj kostiju")
	for i in list.size():
		var rest: Array = list[i]["rest"]
		_check(list[i]["name"] == String(SkierPose.NAMES[i]) and Vector3(rest[0], rest[1], rest[2]).distance_to(SkierPose.REST[i]) < 1e-3, "kost %s kao u modelu" % SkierPose.NAMES[i])
	var limits: Array[int] = [5200, 1200, 500]
	for i in 3:
		var mesh := SkierActor.mesh_of(i)
		var count := triangles(mesh)
		_check(mesh.get_surface_count() == 1 and count <= limits[i], "razina %d: jedan poziv, %d trokuta" % [i, count])


static func triangles(mesh: Mesh) -> int:
	return roundi((mesh.surface_get_arrays(0)[Mesh.ARRAY_INDEX] as PackedInt32Array).size() / 3.0)


func _run(changes: Dictionary, seconds := 2.0) -> void:
	var s := PoseSamples.state(changes)
	var pose := SkierPose.new(_bones)
	for i in roundi(seconds / DT):
		pose.update(DT, s)


func _at(bone: StringName) -> Vector3:
	return _bones.get_bone_pose_position(_bones.find_bone(bone))


func _poses() -> void:
	for sample: String in PoseSamples.STATES:
		_run(PoseSamples.STATES[sample])
		var low := 0.0
		var sound := true
		for i in SkierPose.NAMES.size():
			var p := _bones.get_bone_pose_position(i)
			sound = sound and p.is_finite() and p.length() < 3.0 and absf(_bones.get_bone_pose_rotation(i).length() - 1.0) < 1e-3
			low = minf(low, p.y)
		_check(sound, sample + ": konačni položaji")
		_check(low > -0.15, "%s: ništa ispod snijega (%.2f)" % [sample, low])
		for side: String in ["L", "R"]:
			_check(absf(_at("thigh" + side).distance_to(_at("shin" + side)) - SkierPose.THIGH) < 0.01, "%s: duljina natkoljenice %s" % [sample, side])
			_check(absf(_at("shin" + side).distance_to(_at("foot" + side)) - SkierPose.SHIN) < 0.03, "%s: duljina potkoljenice %s" % [sample, side])
			_check(absf(_at("upperArm" + side).distance_to(_at("foreArm" + side)) - SkierPose.UPPER_ARM) < 0.01, "%s: duljina nadlaktice %s" % [sample, side])
	_run({ "speed": 14.0 })
	var head := _at("head")
	_run({ "speed": 14.0, "tuck": 1.0 })
	_check(_at("head").y < head.y - 0.35, "čučanj spušta glavu")
	_run({ "speed": 14.0, "lean": 0.6 })
	_check(_at("head").x > 0.4, "zavoj udesno naginje glavu udesno")
	_run({ "speed": 14.0, "lean": -0.6 })
	_check(_at("head").x < -0.4, "zavoj ulijevo naginje glavu ulijevo")


func _crowd() -> void:
	var mountain := Mountain.load_from()
	var physics: Dictionary = Mountain.read_json("res://podaci/fizika.json")
	var crowd := Crowd.new()
	root.add_child(crowd)
	await process_frame
	var from := Time.get_ticks_usec()
	crowd.setup(mountain, physics, 10)
	print("  priprema publike: %.1f ms" % ((Time.get_ticks_usec() - from) / 1000.0))
	var eye := crowd.members[0].driver.state.pos + Vector3(0.0, 1.6, 0.0)
	var worst := 0.0
	var sum := 0.0
	var steps := 1500
	var start: Array[Vector3] = []
	var jump := 0.0
	var before := Vector3.ZERO
	var was_near := false
	for m in crowd.members:
		start.append(m.driver.state.pos)
	for i in steps:
		eye = crowd.members[0].driver.state.pos + Vector3(4.0, 1.6, 6.0)
		from = Time.get_ticks_usec()
		crowd.update(DT, eye)
		var took := (Time.get_ticks_usec() - from) / 1000.0
		sum += took
		worst = maxf(worst, took)
		var m := crowd.members[0]
		if was_near and m.near and before.distance_to(m.actor.position) < 5.0:
			jump = maxf(jump, before.distance_to(m.actor.position) - 25.0 * DT)
		before = m.actor.position
		was_near = m.near
	print("  publika: prosjek %.3f ms, najviše %.3f ms po okviru" % [sum / steps, worst])
	_check(jump <= 0.05, "praćeni skijaš teče bez skokova (%.2f m)" % jump)
	_check(crowd.members[0].near, "praćeni skijaš ima živu kožu")
	var off := 0.0
	var sunk := 0.0
	var surface := SkierState.Surface.new()
	for m in crowd.members:
		var fastest := 0.0
		var sharpest := 0.0
		var last := m.driver.state.pos
		for i in 72 * 60:
			var heading := m.driver.state.heading
			m.driver.update(DT)
			var s := m.driver.state
			if s.pos.distance_to(last) < 5.0:
				fastest = maxf(fastest, s.pos.distance_to(last) / DT)
				sharpest = maxf(sharpest, absf(wrapf(s.heading - heading, -PI, PI)) / DT)
			last = s.pos
			mountain.surface(s.pos.x, s.pos.z, surface)
			off = maxf(off, -surface.sdf)
			sunk = maxf(sunk, maxf(absf(s.pos.y - mountain.height(s.pos.x, s.pos.z)), absf(s.left.pos.y - mountain.height(s.left.pos.x, s.left.pos.z))))
		_check(fastest < 27.0 and sharpest < 3.5, "stil %d: %.1f m/s, %.1f rad/s" % [m.driver.style, fastest, sharpest])
	_check(off < 1.0, "publika ostaje na stazi (%.1f m izvan)" % off)
	_check(sunk < 0.06, "skije leže na snijegu (%.3f m)" % sunk)
	var moved := 0
	for i in crowd.members.size():
		if crowd.members[i].driver.state.pos.distance_to(start[i]) > 20.0:
			moved += 1
	_check(moved >= 8, "skijaši voze (%d od 10)" % moved)
	from = Time.get_ticks_usec()
	for i in 500:
		crowd.members[0].actor.pose.update(DT, crowd.members[0].driver.state)
	print("  položaj tijela: %.3f ms" % ((Time.get_ticks_usec() - from) / 500000.0))
	from = Time.get_ticks_usec()
	for i in 300:
		crowd.members[0].driver.update(DT)
	print("  vozač: %.3f ms po okviru" % ((Time.get_ticks_usec() - from) / 300000.0))
	crowd.queue_free()
	await process_frame
