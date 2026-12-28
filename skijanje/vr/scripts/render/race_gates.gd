class_name RaceGates
extends RefCounted
## Vrata utrke: jedan MultiMesh po boji. Udarena motka se savija i vraća kao prigušena opruga.

var _mountain: Mountain
var _scenario := RID()
var _material: ShaderMaterial
var _meshes: Array = []
var _owned: Array[RID] = []
var _mm: Array[RID] = []
## Po vratima: spremnik (0 crvena, 1 plava) i prvo mjesto u njemu; unutarnja motka je prva.
var _pool := PackedInt32Array()
var _slot := PackedInt32Array()
var _bend := PackedFloat32Array()
var _speed := PackedFloat32Array()
var _next := -1
var _moving := false


func create(mountain: Mountain, scenario: RID, meshes: Array, material: ShaderMaterial) -> void:
	_mountain = mountain
	_scenario = scenario
	_meshes = meshes
	_material = material


func set_race(race: Dictionary) -> void:
	_clear()
	if race.is_empty():
		return
	var gates: Array = race["gates"]
	var slalom: bool = race["kind"] == "slalom"
	_material.set_shader_parameter(&"slim", 1.0 if slalom else 0.0)
	var counts := [0, 0]
	for g: Dictionary in gates:
		var pool := 1 if g["color"] == "blue" else 0
		_pool.append(pool)
		_slot.append(counts[pool])
		counts[pool] += 2
	_bend.resize(gates.size())
	_speed.resize(gates.size())
	for pool in 2:
		var mm := RenderingServer.multimesh_create()
		_mm.append(mm)
		RenderingServer.multimesh_allocate_data(mm, counts[pool], RenderingServer.MULTIMESH_TRANSFORM_3D, false, true)
		RenderingServer.multimesh_set_mesh(mm, _meshes[pool + (0 if slalom else 2)])
		var rid := RenderingServer.instance_create2(mm, _scenario)
		RenderingServer.instance_geometry_set_material_override(rid, _material.get_rid())
		RenderingServer.instance_geometry_set_cast_shadows_setting(rid, RenderingServer.SHADOW_CASTING_SETTING_OFF)
		_owned.append_array([rid, mm])
	for i in gates.size():
		var g: Dictionary = gates[i]
		var yaw: float = g["heading"]
		var basis := Basis(Vector3.UP, yaw)
		for k in 2:
			# Zadana točka je sredina prolaza; unutarnja motka je na strani skretanja.
			var side: float = (1.0 if k == 0 else -1.0) * float(g["turn"]) * float(g["width"]) * 0.5
			var x := float(g["x"]) + cos(yaw) * side
			var z := float(g["z"]) - sin(yaw) * side
			RenderingServer.multimesh_instance_set_transform(_mm[_pool[i]], _slot[i] + k, Transform3D(basis, Vector3(x, _mountain.height(x, z), z)))
			RenderingServer.multimesh_instance_set_custom_data(_mm[_pool[i]], _slot[i] + k, Color(0, 0, 0, 0))


func highlight(i: int) -> void:
	if i == _next or _mm.is_empty():
		return
	var old := _next
	_next = i
	_write(old)
	_write(i)


func hit(i: int) -> void:
	if i >= 0 and i < _speed.size():
		_speed[i] = 26.0
		_moving = true


func _write(i: int) -> void:
	if i < 0 or i >= _pool.size():
		return
	var glow := 1.0 if i == _next else 0.0
	RenderingServer.multimesh_instance_set_custom_data(_mm[_pool[i]], _slot[i], Color(_bend[i], glow, 0, 0))
	RenderingServer.multimesh_instance_set_custom_data(_mm[_pool[i]], _slot[i] + 1, Color(0, glow, 0, 0))


func update(dt: float) -> void:
	if not _moving:
		return
	_moving = false
	var h := minf(dt, 0.033) * 0.5
	for i in _bend.size():
		if _bend[i] == 0.0 and _speed[i] == 0.0:
			continue
		var x := _bend[i]
		var v := _speed[i]
		for s in 2:
			v += (-210.0 * x - 7.0 * v) * h
			x += v * h
		if x > 1.4:
			x = 1.4
			v = minf(v, 0.0)
		if absf(x) < 0.003 and absf(v) < 0.05:
			x = 0.0
			v = 0.0
		_bend[i] = x
		_speed[i] = v
		_write(i)
		_moving = true


func _clear() -> void:
	for rid in _owned:
		RenderingServer.free_rid(rid)
	_owned.clear()
	_mm.clear()
	_pool.clear()
	_slot.clear()
	_bend.clear()
	_speed.clear()
	_next = -1
	_moving = false


func dispose() -> void:
	_clear()
