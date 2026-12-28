extends Node3D
## Scena za gledanje upravljanja tijelom na pravoj planini. Bez naočala pušta snimke redom, s naočalama vozi igrač.
## Argumenti iza „--“: --snimka=<ime> --snimaj=<sekunde>; ime snimke može i u varijabli okoline SNIMKA (za run-desktop.sh).

const SEQUENCE: Array[String] = ["zavoji", "zavoji_brzi", "plug_ruke", "spust", "razgledavanje", "odguravanje", "skok"]
const PATCH := 60
const PATCH_STEP := 2.0

var _rig := XrRig.new()
var _mountain: Mountain
var _sim: SkierSim
var _sequence: Array[String] = SEQUENCE.duplicate()
var _index := -1
var _left := 0.0
var _patch := MeshInstance3D.new()
var _patch_center := Vector2(INF, INF)
var _xr := false


func _ready() -> void:
	_mountain = Mountain.load_from()
	_sim = SkierSim.new(_mountain, Mountain.read_json("res://podaci/fizika.json"))
	if OS.has_environment("SNIMKA"):
		_sequence = [OS.get_environment("SNIMKA")]
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--snimka="):
			_sequence = [arg.trim_prefix("--snimka=")]
		elif arg.begins_with("--snimaj="):
			_rig.start_recording(float(arg.trim_prefix("--snimaj=")))
	add_child(_rig)
	_rig.hands.mountain = _mountain
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(0.9, 0.93, 0.97)
	material.vertex_color_use_as_albedo = true
	_patch.material_override = material
	add_child(_patch)
	var xr := XRServer.find_interface("OpenXR")
	_xr = xr != null and xr.is_initialized()
	get_viewport().use_xr = _xr
	if not _xr:
		# Alat za simulaciju objavljuje vlastite položaje glave i ruku; ovdje vrijede samo snimke.
		for id: StringName in [&"head", &"left_hand", &"right_hand"]:
			var tracker := XRServer.get_tracker(id)
			if tracker != null:
				XRServer.remove_tracker(tracker)
	_start()


func _start() -> void:
	var spawn: Dictionary = _mountain.data["spawns"][1]
	_sim.reset(spawn["x"], spawn["z"], spawn["heading"], 5.0)
	_rig.teleport(_sim.state)
	if not _xr:
		_index = (_index + 1) % _sequence.size()
		_rig.start_playback(PoseLibrary.build(_sequence[_index]))
	_left = 13.9


func _process(dt: float) -> void:
	var input := _rig.sample(dt, _sim.state.speed)
	_sim.update(dt, input)
	if _sim.state.mode == SkierState.Mode.FALLEN:
		_sim.recover()
	_rig.follow(dt, _sim.state)
	_draw_patch()
	_left -= dt
	if _left < 0.0 and not _xr:
		_start()
	if _rig.recording != null and _rig.recording.is_full():
		print("Snimka: ", _rig.stop_recording())


## Komad snijega oko skijaša; pravi teren crta `WorldView`.
func _draw_patch() -> void:
	var at := Vector2(_sim.state.pos.x, _sim.state.pos.z).snapped(Vector2.ONE * PATCH_STEP * 4.0)
	if at.distance_to(_patch_center) < PATCH_STEP * 6.0:
		return
	_patch_center = at
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for j in PATCH + 1:
		for i in PATCH + 1:
			var x := at.x + (i - PATCH * 0.5) * PATCH_STEP
			var z := at.y + (j - PATCH * 0.5) * PATCH_STEP
			var shade := 1.0 if (int(floorf(x / 4.0)) + int(floorf(z / 4.0))) % 2 == 0 else 0.93
			tool.set_color(Color(shade, shade, shade))
			tool.set_normal(_mountain.normal(x, z))
			tool.add_vertex(Vector3(x, _mountain.height(x, z), z))
	for j in PATCH:
		for i in PATCH:
			var o := j * (PATCH + 1) + i
			for k: int in [o, o + 1, o + PATCH + 1, o + 1, o + PATCH + 2, o + PATCH + 1]:
				tool.add_index(k)
	_patch.mesh = tool.commit()
