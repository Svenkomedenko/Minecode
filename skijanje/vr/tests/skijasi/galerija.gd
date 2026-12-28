extends Node3D
## Pregled svih stavova, razina detalja, duha i dalekih skijaša na jednom mjestu.

const SHOWN: Array[String] = ["mirno", "spust", "plug", "zavoj", "cucanj", "skok", "udar", "odguraj", "pad", "kotrljanje"]

var _actors: Array[SkierActor] = []
var _states: Array[SkierState] = []


func _ready() -> void:
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(-0.7, 0.7, 0.0)
	add_child(sun)
	var world := WorldEnvironment.new()
	world.environment = Environment.new()
	world.environment.background_mode = Environment.BG_COLOR
	world.environment.background_color = Color(0.55, 0.7, 0.9)
	world.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment.ambient_light_color = Color(0.6, 0.7, 0.85)
	add_child(world)
	var floor_mesh := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(60.0, 60.0)
	floor_mesh.mesh = plane
	add_child(floor_mesh)
	for i in SHOWN.size():
		@warning_ignore("integer_division")
		var row := i / 5
		var at := Vector3((i % 5 - 2) * 2.3, 0.0, row * -2.6)
		_show(SkierActor.new(Crowd.JACKETS[i], false, i), PoseSamples.STATES[SHOWN[i]], at)
	_show(SkierActor.new(Color(0.62, 0.83, 1.0), true), PoseSamples.STATES["zavoj"], Vector3(-4.6, 0.0, -5.2))
	_far(Vector3(0.0, 0.0, -5.4))
	var camera := Camera3D.new()
	camera.fov = 48.0
	add_child(camera)
	camera.look_at_from_position(Vector3(1.0, 2.0, 4.0) if OS.get_environment("STRANA") != "ispred" else Vector3(-1.5, 2.0, -7.4), Vector3(0.0, 0.5, -2.0))
	camera.make_current()


func _show(actor: SkierActor, sample: Dictionary, at: Vector3) -> void:
	add_child(actor)
	_actors.append(actor)
	_states.append(PoseSamples.state(sample, at))


func _far(at: Vector3) -> void:
	var far := MultiMesh.new()
	add_child(Crowd.build_far(far, 4))
	for i in 4:
		far.set_instance_transform(i, Transform3D(Basis.IDENTITY, at + Vector3(i * 1.7 - 1.7, 0.0, 0.0)))
		far.set_instance_custom_data(i, Crowd.far_data(Crowd.JACKETS[i], i, [0.0, -0.6, 0.6, 0.3][i]))


func _process(dt: float) -> void:
	for i in _actors.size():
		_actors[i].update(dt, _states[i])
