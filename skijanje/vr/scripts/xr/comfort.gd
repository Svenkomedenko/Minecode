class_name Comfort
extends Node3D
## Udobnost: vinjeta poput ruba skijaških naočala, prekrivanje slike pri premještanju, ograničenje brzine i postavke.
## Čvor je dijete kamere.

const PATH := "user://udobnost.json"
const DEFAULTS := {
	"control": "body",
	"posture": "auto",
	"sensitivity": 1.0,
	"hands_assist": 1.0,
	"lean_standing": 0.13,
	"lean_seated": 0.08,
	"grip_brake": true,
	"body_jump": true,
	"turn": "smooth",
	"snap_angle": 30,
	"vignette": 2,
	"goggles": false,
	"speed_limit": 0,
	"bumps": 1,
	"haptics": 0.8,
}
const CHOICES := {
	"control": ["body", "stick"],
	"posture": ["auto", "standing", "seated"],
	"turn": ["smooth", "snap", "fixed"],
	"snap_angle": [30, 45],
	"vignette": [0, 1, 2, 3],
	"speed_limit": [0, 30, 45],
	"bumps": [0, 1, 2],
}
const RANGES := {
	"sensitivity": Vector2(0.5, 2.0),
	"hands_assist": Vector2(0.0, 1.0),
	"lean_standing": Vector2(0.08, 0.18),
	"lean_seated": Vector2(0.05, 0.12),
	"haptics": Vector2(0.0, 1.0),
}
## Najuže polupolje vida (rad) po jačini: nisko, srednje, visoko.
const NARROWEST: Array[float] = [1.0, 0.78, 0.65, 0.52]
const WIDEST := 1.0

signal covered

var settings := DEFAULTS.duplicate()
## Trenutačna jačina vinjete 0..1.
var vignette := 0.0
var cover := 0.0

var _ring_material := ShaderMaterial.new()
var _goggle_material := ShaderMaterial.new()
var _cover_material := ShaderMaterial.new()
var _ring: MeshInstance3D
var _goggles: MeshInstance3D
var _cover: MeshInstance3D
var _cover_goal := 0.0
var _cover_speed := 5.0


func _init() -> void:
	var mesh := _ring_mesh()
	_ring_material.shader = preload("comfort_ring.gdshader")
	_ring_material.render_priority = 100
	_ring = _add(mesh, _ring_material)
	_goggle_material.shader = _ring_material.shader
	_goggle_material.render_priority = 101
	_goggle_material.set_shader_parameter("tint", Color(0.05, 0.07, 0.1))
	_goggle_material.set_shader_parameter("inner", 0.92)
	_goggle_material.set_shader_parameter("feather", 0.05)
	_goggle_material.set_shader_parameter("strength", 1.0)
	_goggle_material.set_shader_parameter("goggles", 1.0)
	_goggles = _add(mesh, _goggle_material)
	_cover_material.shader = preload("comfort_cover.gdshader")
	_cover_material.render_priority = 120
	var quad := QuadMesh.new()
	quad.size = Vector2(6.0, 6.0)
	_cover = _add(quad, _cover_material)
	_cover.position = Vector3(0.0, 0.0, -0.8)


func _add(mesh: Mesh, material: Material) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
	node.custom_aabb = AABB(Vector3(-3, -3, -3), Vector3(6, 6, 6))
	node.visible = false
	add_child(node)
	return node


static func _ring_mesh() -> ArrayMesh:
	const SEGMENTS := 48
	const BANDS: Array[float] = [0.0, 0.17, 0.33, 0.5, 1.0]
	var vertices := PackedVector3Array()
	var uvs := PackedVector2Array()
	var indices := PackedInt32Array()
	for i in SEGMENTS + 1:
		var a := TAU * i / SEGMENTS - PI
		for band in BANDS:
			vertices.append(Vector3(cos(a), sin(a), -1.0))
			uvs.append(Vector2(band, a))
	var n := BANDS.size()
	for i in SEGMENTS:
		for k in n - 1:
			var o := i * n + k
			indices.append_array([o, o + 1, o + n, o + 1, o + n + 1, o + n])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


## `yaw_rate` u rad/s, `acceleration` u m/s², `speed` u m/s.
func update(dt: float, yaw_rate: float, acceleration: float, speed: float) -> void:
	var level: int = settings["vignette"]
	var turning := smoothstep(0.12, 0.9, absf(yaw_rate))
	var pushing := 0.7 * smoothstep(2.0, 9.0, acceleration)
	var rushing := 0.35 * smoothstep(8.0, 24.0, speed)
	var wish := clampf(maxf(turning, pushing) + rushing, 0.0, 1.0) if level > 0 else 0.0
	vignette += (wish - vignette) * (1.0 - exp(-dt / (0.12 if wish > vignette else 0.6)))
	_ring.visible = vignette > 0.02
	if _ring.visible:
		_ring_material.set_shader_parameter("inner", lerpf(WIDEST, NARROWEST[level], vignette))
		_ring_material.set_shader_parameter("strength", smoothstep(0.02, 0.25, vignette))
	if cover != _cover_goal:
		cover = move_toward(cover, _cover_goal, dt * _cover_speed)
		_cover_material.set_shader_parameter("amount", smoothstep(0.0, 1.0, cover))
		_cover.visible = cover > 0.0
		if cover == 1.0:
			covered.emit()


## Prekriva sliku mekom bjelinom; `covered` javlja kad se smije premjestiti.
func cover_view(seconds := 0.2) -> void:
	_cover_goal = 1.0
	_cover_speed = 1.0 / maxf(seconds, 0.001)


func cover_now() -> void:
	_cover_goal = 1.0
	cover = 1.0
	_cover_material.set_shader_parameter("amount", 1.0)
	_cover.visible = true


func uncover(seconds := 0.2) -> void:
	_cover_goal = 0.0
	_cover_speed = 1.0 / maxf(seconds, 0.001)


## Boja vinjete i prekrivanja: boja magle trenutačnih uvjeta, da rub ne odskače noću.
func set_tint(color: Color) -> void:
	_ring_material.set_shader_parameter("tint", color)
	_cover_material.set_shader_parameter("tint", color)


## Ograničenje za početnike: iznad granice pojavi se blagi plug, a spust se ukida.
func limit_input(input: SkiInput, speed: float) -> void:
	var limit: int = settings["speed_limit"]
	if limit <= 0:
		return
	var over := speed - limit / 3.6
	input.tuck *= 1.0 - smoothstep(-3.0, -0.5, over)
	input.edge *= 1.0 - 0.6 * smoothstep(-2.0, 1.0, over)
	input.wedge = maxf(input.wedge, 0.9 * smoothstep(-1.0, 1.8, over))


# ---------------------------------------------------------------- postavke

## Prima samo poznate ključeve i dopuštene vrijednosti; ostalo zadržava.
func apply(changes: Dictionary) -> void:
	for key: String in changes:
		var value: Variant = changes[key]
		if CHOICES.has(key):
			for choice: Variant in CHOICES[key]:
				if str(choice) == str(value) or (choice is int and (value is float or value is int) and int(value) == choice):
					settings[key] = choice
		elif RANGES.has(key):
			if value is float or value is int:
				var span: Vector2 = RANGES[key]
				settings[key] = clampf(float(value), span.x, span.y)
		elif DEFAULTS.has(key) and value is bool:
			settings[key] = value
	_goggles.visible = settings["goggles"]


func load_settings(path := PATH) -> void:
	if not FileAccess.file_exists(path):
		return
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if parsed is Dictionary:
		var values: Dictionary = parsed
		apply(values)


func save_settings(path := PATH) -> Error:
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	file.store_string(JSON.stringify(settings, "\t"))
	return OK
