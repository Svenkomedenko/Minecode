class_name TerrainRings
extends RefCounted
## Teren kao osam ugniježđenih prstenova (0,375 m do 48 m po ćeliji). Mreže se nikad ne mijenjaju ni ne pomiču: položaj
## određuje shader iz `centre`, a ovdje se pri prelasku ćelije osvježavaju samo granice za odbacivanje izvan pogleda.

const LEVELS := 8
const FINEST := 0.375
## Polovica širine prstena u ćelijama i dubina prstena (jedna ćelija zadire pod finiji).
const SPAN := 64
const DEPTH := 33
const TILE := 24.0
const HALF := 1536.0

var _instances: Array[RID] = []
var _boxes: Array[AABB] = []
var _snap := PackedVector2Array()
var _owned: Array[RID] = []
## Najmanja i najveća visina po pločicama od 24 m i sve grublje razine.
var _low: Array[PackedFloat32Array] = []
var _high: Array[PackedFloat32Array] = []


## Radna nit: mreže i raspon visina.
func prepare(m: Mountain) -> void:
	var quads: Array[Rect2i] = []
	for q in 4:
		quads.append(Rect2i(-SPAN if q & 1 else 0, -SPAN if q & 2 else 0, SPAN, SPAN))
	var inner := SPAN - DEPTH
	for s: int in [-1, 1]:
		for t: int in [-1, 1]:
			quads.append(Rect2i(-SPAN if s < 0 else inner, -SPAN if t < 0 else inner, DEPTH, DEPTH))
		quads.append(Rect2i(-inner, -SPAN if s < 0 else inner, inner * 2, DEPTH))
		quads.append(Rect2i(-SPAN if s < 0 else inner, -inner, DEPTH, inner * 2))
	for r in quads:
		_owned.append(_grid(r))
		_boxes.append(AABB(Vector3(r.position.x, 0, r.position.y), Vector3(r.size.x, 0, r.size.y)))
	_build_range(m)


func _grid(r: Rect2i) -> RID:
	var points := PackedVector3Array()
	for z in range(r.position.y, r.end.y + 1):
		for x in range(r.position.x, r.end.x + 1):
			points.append(Vector3(x, 0, z))
	var index := PackedInt32Array()
	var w := r.size.x + 1
	for z in r.size.y:
		for x in r.size.x:
			var a := z * w + x
			index.append_array([a, a + 1, a + w + 1, a, a + w + 1, a + w])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_INDEX] = index
	var mesh := RenderingServer.mesh_create()
	RenderingServer.mesh_add_surface_from_arrays(mesh, RenderingServer.PRIMITIVE_TRIANGLES, arrays)
	return mesh


func _build_range(m: Mountain) -> void:
	var n := int(HALF * 2.0 / TILE)
	var low := PackedFloat32Array()
	var high := PackedFloat32Array()
	var step := int(TILE / 3.0)
	for j in n:
		for i in n:
			var lo := INF
			var hi := -INF
			# Svaka druga kontrolna točka je dovoljna; ostatak pokriva dodatak od 4 m.
			for b in range(0, step + 1, 2):
				var o := (j * step + b) * m.nodes + i * step
				for a in range(0, step + 1, 2):
					var h := m.heights[o + a]
					lo = minf(lo, h)
					hi = maxf(hi, h)
			low.append(lo - 4.0)
			high.append(hi + 4.0)
	_low.append(low)
	_high.append(high)
	while n > 1:
		var half := n >> 1
		var l2 := PackedFloat32Array()
		var h2 := PackedFloat32Array()
		for j in half:
			for i in half:
				var k := j * 2 * n + i * 2
				l2.append(minf(minf(low[k], low[k + 1]), minf(low[k + n], low[k + n + 1])))
				h2.append(maxf(maxf(high[k], high[k + 1]), maxf(high[k + n], high[k + n + 1])))
		_low.append(l2)
		_high.append(h2)
		low = l2
		high = h2
		n = half


func attach(scenario: RID, material: RID) -> void:
	for level in LEVELS:
		var cell := FINEST * (1 << level)
		_snap.append(Vector2(INF, INF))
		var from := 0 if level == 0 else 4
		var to := 4 if level == 0 else 12
		for k in range(from, to):
			var rid := RenderingServer.instance_create2(_owned[k], scenario)
			RenderingServer.instance_set_transform(rid, Transform3D(Basis.from_scale(Vector3(cell, 1, cell)), Vector3.ZERO))
			RenderingServer.instance_geometry_set_material_override(rid, material)
			RenderingServer.instance_geometry_set_cast_shadows_setting(rid, RenderingServer.SHADOW_CASTING_SETTING_OFF)
			_instances.append(rid)


func update(eye: Vector3) -> void:
	for level in LEVELS:
		var cell := FINEST * (1 << level)
		var c := Vector2(floorf(eye.x / (2.0 * cell) + 0.5), floorf(eye.z / (2.0 * cell) + 0.5)) * 2.0 * cell
		if c == _snap[level]:
			continue
		_snap[level] = c
		var from := 0 if level == 0 else 4
		var first := 0 if level == 0 else 4 + (level - 1) * 8
		for k in range(from, 4 if level == 0 else 12):
			_place(_instances[first + k - from], _boxes[k], c, cell)


func _place(rid: RID, box: AABB, c: Vector2, cell: float) -> void:
	# Rub se u shaderu može pomaknuti za jednu ćeliju.
	var x0 := maxf(c.x + (box.position.x - 1.0) * cell, -HALF)
	var x1 := minf(c.x + (box.end.x + 1.0) * cell, HALF)
	var z0 := maxf(c.y + (box.position.z - 1.0) * cell, -HALF)
	var z1 := minf(c.y + (box.end.z + 1.0) * cell, HALF)
	var inside := x1 > x0 and z1 > z0
	RenderingServer.instance_set_visible(rid, inside)
	if not inside:
		return
	var level := 0
	var tile := TILE
	while level < _low.size() - 1 and maxf(x1 - x0, z1 - z0) > tile * 3.0:
		level += 1
		tile *= 2.0
	var n := int(HALF * 2.0 / tile)
	var lo := INF
	var hi := -INF
	var low := _low[level]
	var high := _high[level]
	for j in range(int((z0 + HALF) / tile), mini(n - 1, int((z1 + HALF) / tile)) + 1):
		for i in range(int((x0 + HALF) / tile), mini(n - 1, int((x1 + HALF) / tile)) + 1):
			lo = minf(lo, low[j * n + i])
			hi = maxf(hi, high[j * n + i])
	RenderingServer.instance_set_custom_aabb(rid, AABB(Vector3(x0 / cell, lo, z0 / cell), Vector3((x1 - x0) / cell, hi - lo, (z1 - z0) / cell)))


func dispose() -> void:
	for rid in _instances:
		RenderingServer.free_rid(rid)
	for rid in _owned:
		RenderingServer.free_rid(rid)
	_instances.clear()
	_owned.clear()
