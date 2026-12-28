class_name ScatterField
extends RefCounted
## Drveće i stijene. Daljnje razine su nepomični blokovi (MultiMesh) koje odbacuje sam pogon, a najfiniju razinu čini
## nekoliko desetaka najbližih primjeraka koji se biraju pri kretanju. Koji se primjerak u kojoj razini vidi odlučuje shader.

const STRIDE := 16
const CELLS := 128
const CELL := 24.0
const HALF := 1536.0
const CAPACITY := 40
const FIRST_FAR := 12

## Granice po kvaliteti: razine drveća 0..3, bliske i daljnje stijene (m).
const RANGES: Array = [[26.0, 88.0, 250.0, 1250.0, 42.0, 420.0], [34.0, 120.0, 340.0, 1900.0, 55.0, 600.0], [42.0, 160.0, 450.0, 2600.0, 70.0, 800.0]]

var _instances: Array[RID] = []
var _materials: Array[ShaderMaterial] = []
var _near: Array[RID] = []
var _start := PackedInt32Array()
var _items := PackedFloat32Array()
var _kinds := PackedByteArray()
var _last := Vector3(INF, INF, INF)
var _ranges: Array = RANGES[0]
var _blocks: Array = []
var _block_data := PackedByteArray()
## Uz svaki postavljeni blok: RID, uloga i polumjer, za promjenu kvalitete.
var _placed: Array[RID] = []
var _roles := PackedByteArray()
var _radii := PackedFloat32Array()
var _meshes: Array[RID] = []


## Radna nit: podaci i mreže.
func prepare(assets: WorldAssets, quality: int) -> void:
	_ranges = RANGES[quality]
	_meshes = assets.load_meshes("raslinje")
	_blocks = assets.info["files"]["primjerci"]["blocks"]
	_block_data = assets.bytes("primjerci")
	var raw := assets.bytes("bliski")
	var count := int(assets.info["files"]["bliski"]["count"])
	var head := 2 * (CELLS * CELLS + 1) * 4
	_start = raw.slice(0, head).to_int32_array()
	_items = raw.slice(head, head + count * STRIDE * 4).to_float32_array()
	_kinds = raw.slice(head + count * STRIDE * 4)


## Materijali po ulozi: 0 najbliža stabla, 1..3 daljnje razine, 4 bliske stijene, 5 daljnje stijene.
func make_materials(shader: Shader, assets: WorldAssets) -> Array[ShaderMaterial]:
	for k in 6:
		var m := ShaderMaterial.new()
		m.shader = shader
		m.set_shader_parameter(&"band", 5.0 if k < 2 or k == 4 else 18.0)
		m.set_shader_parameter(&"fine", 1.0 if k == 0 else 0.0)
		m.set_shader_parameter(&"soft", 0.0 if k >= 4 else 1.0)
		m.set_shader_parameter(&"detail_map", assets.texture("detalj"))
		m.render_priority = -20 + k
		_materials.append(m)
	_apply_ranges()
	return _materials


func _apply_ranges() -> void:
	for k in 6:
		_materials[k].set_shader_parameter(&"near_from", 0.0 if k == 0 or k == 4 else _ranges[k - 1])
		_materials[k].set_shader_parameter(&"far_to", _ranges[k])


func set_quality(quality: int) -> void:
	_ranges = RANGES[quality]
	_last = Vector3(INF, INF, INF)
	if _materials.is_empty():
		return
	_apply_ranges()
	for k in _placed.size():
		_set_range(k)


func attach_near(scenario: RID) -> void:
	for k in FIRST_FAR:
		var mm := RenderingServer.multimesh_create()
		RenderingServer.multimesh_allocate_data(mm, CAPACITY, RenderingServer.MULTIMESH_TRANSFORM_3D, false, true)
		RenderingServer.multimesh_set_mesh(mm, _meshes[k])
		RenderingServer.multimesh_set_visible_instances(mm, 0)
		_near.append(mm)
		_instance(mm, scenario, _materials[0 if k < 8 else 4])


## Stvara blokove dok ne istekne vrijeme; vraća true kad je sve postavljeno.
func attach_blocks(scenario: RID, until_us: int) -> bool:
	while _placed.size() < _blocks.size():
		if Time.get_ticks_usec() > until_us:
			return false
		var b: Array = _blocks[_placed.size()]
		var count := int(b[2])
		var at := int(b[1]) * STRIDE * 4
		var role := 5 if int(b[3]) == 4 else int(b[3]) + 1
		var mm := RenderingServer.multimesh_create()
		RenderingServer.multimesh_allocate_data(mm, count, RenderingServer.MULTIMESH_TRANSFORM_3D, false, true)
		RenderingServer.multimesh_set_mesh(mm, _meshes[int(b[0])])
		RenderingServer.multimesh_set_buffer(mm, _block_data.slice(at, at + count * STRIDE * 4).to_float32_array())
		var lo := Vector3(b[5], b[6], b[7])
		var box := AABB(lo, Vector3(b[8], b[9], b[10]) - lo)
		var rid := _instance(mm, scenario, _materials[role])
		RenderingServer.instance_set_custom_aabb(rid, box)
		_placed.append(rid)
		_roles.append(role)
		_radii.append(box.size.length() * 0.5)
		_set_range(_placed.size() - 1)
	_block_data = PackedByteArray()
	return true


# Udaljenost se mjeri do sredine bloka, pa se rasponu dodaje njegov polumjer.
func _set_range(k: int) -> void:
	var role := _roles[k]
	RenderingServer.instance_geometry_set_visibility_range(_placed[k], maxf(0.0, _ranges[role - 1] - _radii[k] - 20.0), _ranges[role] + _radii[k],
			0.0, 0.0, RenderingServer.VISIBILITY_RANGE_FADE_DISABLED)


func _instance(mm: RID, scenario: RID, material: ShaderMaterial) -> RID:
	var rid := RenderingServer.instance_create2(mm, scenario)
	RenderingServer.instance_geometry_set_material_override(rid, material.get_rid())
	RenderingServer.instance_geometry_set_cast_shadows_setting(rid, RenderingServer.SHADOW_CASTING_SETTING_OFF)
	_instances.append(rid)
	_instances.append(mm)
	return rid


func update(eye: Vector3) -> void:
	if eye.distance_squared_to(_last) < 9.0:
		return
	_last = eye
	for k in FIRST_FAR:
		_pick(k, eye, float(_ranges[0 if k < 8 else 4]) + 4.0)


# Izravan prolaz po ćelijama za jednu vrstu: najviše desetak ćelija i stotinjak zapisa.
func _pick(kind: int, eye: Vector3, reach: float) -> void:
	var base := 0 if kind < 8 else CELLS * CELLS + 1
	var data := PackedFloat32Array()
	var count := 0
	var x0 := clampi(int((eye.x - reach + HALF) / CELL), 0, CELLS - 1)
	var x1 := clampi(int((eye.x + reach + HALF) / CELL), 0, CELLS - 1)
	var limit := reach * reach
	for j in range(clampi(int((eye.z - reach + HALF) / CELL), 0, CELLS - 1), clampi(int((eye.z + reach + HALF) / CELL), 0, CELLS - 1) + 1):
		for n in range(_start[base + j * CELLS + x0], _start[base + j * CELLS + x1 + 1]):
			if _kinds[n] != kind or count >= CAPACITY:
				continue
			var o := n * STRIDE
			var dx := _items[o + 3] - eye.x
			var dz := _items[o + 11] - eye.z
			if dx * dx + dz * dz > limit:
				continue
			data.append_array(_items.slice(o, o + STRIDE))
			count += 1
	RenderingServer.multimesh_set_visible_instances(_near[kind], count)
	if count > 0:
		data.resize(CAPACITY * STRIDE)
		RenderingServer.multimesh_set_buffer(_near[kind], data)


func blocks() -> int:
	return _placed.size()


func dispose() -> void:
	for rid in _instances:
		RenderingServer.free_rid(rid)
	_instances.clear()
	_placed.clear()
	_near.clear()
