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
	"snijeg": [366.0, 520.0, 1.7, 175.0, -6.0, "snow"],
}

var _args := {}
var _world: WorldView
var _mountain: Mountain
var _camera: Camera3D
var _queue: Array = []
var _wait := 0
var _view := ""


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
	if _wait == 0:
		_shoot()
	return false


func _place(v: Array) -> void:
	_camera.position = Vector3(v[0], _mountain.height(v[0], v[1]) + v[2], v[1])
	_camera.rotation_degrees = Vector3(v[4], v[3], 0)
	_world.set_conditions(v[5])


func _shoot() -> void:
	await RenderingServer.frame_post_draw
	var s := _world.stats()
	print("PRIKAZ: %-14s poziva %4d, trokuta %7d" % [_view, s["draw_calls"], s["primitives"]])
	root.get_texture().get_image().save_jpg(str(_args["out"]).path_join(_view + ".jpg"), 0.85)
	_view = ""
