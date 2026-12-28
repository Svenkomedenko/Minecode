class_name SkiTracks
extends RefCounted
## Tragovi svih skijaša kao kružni spremnik odsječaka u jednom MultiMeshu. Upisuje se samo kraj koji se upravo stvara.

const CAPACITY: Array[int] = [1536, 2048, 3072]
const SPACING := 0.5


class Trail:
	extends RefCounted
	var x := 0.0
	var y := 0.0
	var z := 0.0
	var ax := 0.0
	var az := 0.0
	var along := 0.0
	var slide := 0.0
	var depth := 0.0
	var live := false
	var slot := -1
	var seen := 0


var _mountain: Mountain
var _mm := RID()
var _capacity := 0
var _head := 0
var _filled := 0
var _frame := 1
var _trails := {}


func create(mountain: Mountain, quality: int) -> RID:
	_mountain = mountain
	_capacity = CAPACITY[quality]
	_mm = RenderingServer.multimesh_create()
	RenderingServer.multimesh_allocate_data(_mm, _capacity, RenderingServer.MULTIMESH_TRANSFORM_3D, false, true)
	RenderingServer.multimesh_set_visible_instances(_mm, 0)
	return _mm


## Presjek traga: u = -1..1, y je udio visine nasipa.
static func strip() -> RID:
	var u: Array[float] = [-1.0, -0.78, -0.55, 0.55, 0.78, 1.0]
	var lift: Array[float] = [0.0, 1.0, 0.0, 0.0, 1.0, 0.0]
	var points := PackedVector3Array()
	var index := PackedInt32Array()
	for k in 6:
		points.append(Vector3(u[k], lift[k], 0))
		points.append(Vector3(u[k], lift[k], 1))
		if k < 5:
			var a := k * 2
			index.append_array([a, a + 1, a + 3, a, a + 3, a + 2])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_INDEX] = index
	return SkyMeshes.mesh(arrays)


func add(id: StringName, left: SkierState.SkiPose, right: SkierState.SkiPose, skid: float, carve: float, on_snow: bool) -> void:
	if not _mm.is_valid():
		return
	if not _trails.has(id):
		_trails[id] = [Trail.new(), Trail.new()]
	var pair: Array = _trails[id]
	_step(pair[0], left, skid, carve, on_snow)
	_step(pair[1], right, skid, carve, on_snow)


func _step(t: Trail, ski: SkierState.SkiPose, skid: float, carve: float, on_snow: bool) -> void:
	# Trag koji se jedan okvir nije nastavio (udaljen skijaš, novi početak) ne smije se spojiti ravnom crtom.
	var broken := not t.live or _frame - t.seen > 1
	t.seen = _frame
	if not on_snow:
		t.live = false
		return
	var x := ski.pos.x
	var z := ski.pos.z
	var dx := x - t.x
	var dz := z - t.z
	var d := sqrt(dx * dx + dz * dz)
	if broken or d > 5.0:
		t.live = true
		t.x = x
		t.z = z
		t.y = _mountain.height(x, z)
		t.slot = -1
		t.depth = 0.0
		return
	if d < 0.03:
		return
	var mx := dx / d
	var mz := dz / d
	# Skija niz smjer gibanja ostavlja uzak, a poprijeko širok ostružen pojas.
	var wide := minf(1.0, absf(cos(ski.heading) * mx - sin(ski.heading) * mz) * 1.15)
	var clean := minf(1.0, carve) * (1.0 - wide)
	# Rez nosi unutarnji rub zavoja: poprečna os gleda prema njemu.
	var half := (0.085 - clean * 0.022 + wide * 0.62) * (1.0 if ski.edge >= 0.0 else -1.0)
	var ax := -mz * half
	var az := mx * half
	var slide := clampf(maxf(wide * 1.4, skid * 0.8), 0.0, 1.0)
	var depth := minf(1.0, 0.45 + ski.load * 0.6 + clean * 0.2)
	if t.ax * ax + t.az * az < 0.0:
		t.ax = -t.ax
		t.az = -t.az
	if t.slot < 0:
		if t.depth == 0.0:
			t.ax = ax
			t.az = az
			t.slide = slide
		t.slot = _head
		_head = (_head + 1) % _capacity
		if _filled < _capacity:
			_filled += 1
			RenderingServer.multimesh_set_visible_instances(_mm, _filled)
	var y := _mountain.height(x, z)
	RenderingServer.multimesh_instance_set_transform(_mm, t.slot, Transform3D(
			Vector3(t.x, x, t.ax), Vector3(t.z, z, t.az), Vector3(t.y, y, ax), Vector3(t.along, t.along + d, az)))
	RenderingServer.multimesh_instance_set_custom_data(_mm, t.slot, Color(t.slide, t.depth, slide, depth))
	if d >= SPACING:
		t.x = x
		t.y = y
		t.z = z
		t.ax = ax
		t.az = az
		t.along = fmod(t.along + d, 1000.0)
		t.slide = slide
		t.depth = depth
		t.slot = -1


## Poziva se jednom po okviru, nakon svih `add`.
func end_frame() -> void:
	_frame += 1


func count() -> int:
	return _filled


func dispose() -> void:
	if _mm.is_valid():
		RenderingServer.free_rid(_mm)
	_mm = RID()
	_trails.clear()
