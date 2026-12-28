extends SceneTree
## Snimke i mjerenja prikaza bez naočala. Pokretanje:
##   tools/godot.sh --xvfb --path vr --xr-mode off --script res://tests/prikaz/prikaz.gd -- --out=<mapa>
##     [--samo=ime,ime] [--kvaliteta=0..2] [--msaa=0|2|4] [--sirina=960]
## Svaki pogled ispisuje pozive crtanja i trokute iz RenderingServera.

## ime: [x, z, visina iznad snijega, smjer (stupnjevi, 180 = niz planinu), nagib, uvjeti]
const VIEWS := {
	"vrh": [-60.0, -1010.0, 1.7, 175.0, -6.0, "day"],
	"plava": [40.0, -600.0, 1.7, 180.0, -10.0, "day"],
	"blizu": [-43.0, -960.0, 1.7, 170.0, -45.0, "day"],
	"suma": [0.0, 0.0, 1.7, 160.0, -6.0, "day"],
	"park": [-117.0, -165.0, 1.7, 185.0, -10.0, "day"],
	"grbe": [359.0, -640.0, 1.7, 193.0, -16.0, "day"],
	"zicara": [180.0, 200.0, 14.0, 10.0, 4.0, "day"],
	"selo": [60.0, 900.0, 1.7, 160.0, -2.0, "day"],
	"zalazak": [-60.0, -1010.0, 1.7, 215.0, -6.0, "sunset"],
	"zalazak-staza": [40.0, -600.0, 1.7, 180.0, -10.0, "sunset"],
	"noc": [366.0, 520.0, 1.7, 175.0, -6.0, "night"],
	"noc-selo": [60.0, 900.0, 1.7, 160.0, 2.0, "night"],
	"slalom": [0.0, 0.0, 1.7, 0.0, -9.0, "day", "slalom"],
	"tragovi": [-43.0, -960.0, 1.7, 170.0, -24.0, "day", "", true],
	"snijeg": [366.0, 520.0, 1.7, 175.0, -6.0, "snow"],
}

var _args := {}
var _world: WorldView
var _mountain: Mountain
var _camera: Camera3D
var _queue: Array = []
var _wait := 0
var _view := ""
var _hide := ""


func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		var p := a.trim_prefix("--").split("=", true, 1)
		_args[p[0]] = p[1] if p.size() > 1 else ""
	var only: String = _args.get("samo", "")
	_queue = Array(only.split(",")) if only != "" else VIEWS.keys()
	DirAccess.make_dir_recursive_absolute(_args["out"])
	var w := int(_args.get("sirina", "960"))
	root.size = Vector2i(w, w * 3 / 4)
	root.msaa_3d = {"0": Viewport.MSAA_DISABLED, "2": Viewport.MSAA_2X, "4": Viewport.MSAA_4X}[_args.get("msaa", "4")]
	_hide = _args.get("bez", "")
	_mountain = Mountain.load_from()
	_camera = Camera3D.new()
	_camera.fov = 75.0
	_camera.near = 0.1
	_camera.far = 16000.0
	root.add_child(_camera)
	_world = WorldView.new()
	root.add_child(_world)
	_world.setup(_mountain, int(_args.get("kvaliteta", "0")))


func _process(dt: float) -> bool:
	if not _world.is_ready_to_show():
		_world.update(dt, _camera.position, 0.0)
		return false
	if _view == "":
		if _queue.is_empty():
			print("PRIKAZ: ", _world.stats())
			return true
		_view = _queue.pop_front()
		_place(VIEWS[_view])
		_wait = 8
	_world.update(dt, _camera.position, 0.0)
	if _world.conditions.name != VIEWS[_view][5]:
		_wait = 8
		return false
	_wait -= 1
	if _wait == 4 and VIEWS[_view].size() > 7:
		_ride()
	if _wait == 0:
		_shoot()
	return false


func _place(v: Array) -> void:
	_camera.position = Vector3(v[0], _mountain.height(v[0], v[1]) + v[2], v[1])
	_camera.rotation_degrees = Vector3(v[4], v[3], 0)
	_world.set_conditions(v[5])
	_world.set_race({})
	if v.size() > 6 and v[6] != "":
		for r: Dictionary in _mountain.data["races"]:
			if r["id"] == v[6]:
				var g: Dictionary = r["gates"][8]
				_camera.position = Vector3(g["x"], _mountain.height(g["x"], g["z"]) + 1.7, g["z"])
				_camera.rotation = Vector3(deg_to_rad(v[4]), g["heading"], 0)
				_world.set_race(r)
				_world.set_next_gate(9)


# Tri usporedna traga niz pogled: rezani zavoji, oštro proklizavanje i ravna vožnja; prah izbija pri dnu kadra.
func _ride() -> void:
	var fwd := -_camera.global_basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var right := Vector3(-fwd.z, 0, fwd.x)
	var yaw := atan2(-fwd.x, -fwd.z)
	for lane in 3:
		var skis: Array[SkierState.SkiPose] = [SkierState.SkiPose.new(), SkierState.SkiPose.new()]
		for n in 260:
			var s := n * 0.1
			var bend := [0.9, 0.7, 0.0][lane] as float
			var side := (lane - 1) * 2.2 + bend * sin(s * 0.55)
			var slope := bend * 0.55 * cos(s * 0.55)
			for k in 2:
				var p := _camera.position + fwd * (s - 2.0) + right * (side + (k - 0.5) * 0.36)
				skis[k].pos = Vector3(p.x, _mountain.height(p.x, p.z), p.z)
				skis[k].heading = yaw - slope * (1.0 if lane != 1 else 2.6)
				skis[k].edge = signf(-sin(s * 0.55)) * 0.7
				skis[k].load = 0.6
			_world.add_track(StringName("v%d" % lane), skis[0], skis[1], 0.9 if lane == 1 else 0.0, 0.9 if lane == 0 else 0.2, true)
			_world._tracks.end_frame()
	for n in 14:
		_world.emit_snow(_camera.position + fwd * 4.5 + Vector3.DOWN * 1.9 + right, right * 3.0 + Vector3.UP * 2.0, 1.0, &"spray")


func _shoot() -> void:
	await RenderingServer.frame_post_draw
	var s := _world.stats()
	print("PRIKAZ: %-14s poziva %4d, trokuta %7d" % [_view, s["draw_calls"], s["primitives"]])
	root.get_texture().get_image().save_jpg(str(_args["out"]).path_join(_view + ".jpg"), 0.85)
	_view = ""
