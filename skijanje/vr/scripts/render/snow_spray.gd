class_name SnowSpray
extends RefCounted
## Prah ispod skija. Svaka se čestica upisuje jednom, pri nastanku; let i nestanak računa shader.

const CAPACITY: Array[int] = [192, 320, 480]

var _mm := RID()
var _capacity := 0
var _head := 0
var _debt := 0.0
var _rng := RandomNumberGenerator.new()


func create(quality: int) -> RID:
	_capacity = CAPACITY[quality]
	_mm = RenderingServer.multimesh_create()
	RenderingServer.multimesh_allocate_data(_mm, _capacity, RenderingServer.MULTIMESH_TRANSFORM_3D)
	# Trajanje nula znači da čestica još nije nastala.
	var dead := Transform3D(Vector3.ZERO, Vector3(-10.0, 0.001, 0.0), Vector3(0.0, 0.0, 1.0), Vector3.ZERO)
	for k in _capacity:
		RenderingServer.multimesh_instance_set_transform(_mm, k, dead)
	return _mm


## `dir` je brzina izbačenog snijega (m/s), `amount` 0..1.
func emit(now: float, pos: Vector3, dir: Vector3, amount: float, kind: StringName) -> void:
	if not _mm.is_valid() or amount <= 0.02:
		return
	var burst := kind == &"landing" or kind == &"fall"
	var soft := kind == &"powder"
	var count := 0
	if burst:
		count = int(8.0 + 26.0 * minf(amount, 1.0))
	else:
		_debt = minf(_debt + amount * (1.6 if soft else 2.6), 4.0)
		count = int(_debt)
		_debt -= count
	for k in count:
		var spread := 0.35 + dir.length() * 0.22
		var v := dir * _rng.randf_range(0.45, 1.05) + Vector3(_rng.randfn(0.0, spread), absf(_rng.randfn(0.0, spread)) * 0.8, _rng.randfn(0.0, spread))
		var life := _rng.randf_range(0.35, 0.75)
		var size := _rng.randf_range(0.05, 0.16)
		var grow := 2.2
		var alpha := 0.62
		var drag := _rng.randf_range(1.6, 3.4)
		if burst:
			var a := _rng.randf() * TAU
			v = Vector3(dir.x, 0.0, dir.z) * 0.5 + Vector3(cos(a), _rng.randf_range(0.3, 1.1), sin(a)) * _rng.randf_range(0.8, 2.6)
			life = _rng.randf_range(0.6, 1.2)
			size = _rng.randf_range(0.14, 0.32)
			alpha = 0.42
		elif soft:
			life = _rng.randf_range(0.6, 1.1)
			size = _rng.randf_range(0.12, 0.28)
			grow = 3.0
			alpha = 0.34
		var at := pos + Vector3(_rng.randf_range(-0.12, 0.12), 0.03, _rng.randf_range(-0.12, 0.12))
		RenderingServer.multimesh_instance_set_transform(_mm, _head, Transform3D(v, Vector3(now, life, size), Vector3(grow, alpha, drag), at))
		_head = (_head + 1) % _capacity


func dispose() -> void:
	if _mm.is_valid():
		RenderingServer.free_rid(_mm)
	_mm = RID()
