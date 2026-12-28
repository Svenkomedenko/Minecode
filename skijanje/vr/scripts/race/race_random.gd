class_name RaceRandom
extends RefCounted
## Ponovljiv izvor slučajnosti (mulberry32), isti niz kao u pregledniku: ista utrka uvijek ima iste protivnike i pogreške.

const MASK := 0xffffffff

var _a := 0


## Mijena u rasponu približno [-1, 1] koja se glatko kreće prema novim slučajnim ciljevima.
class Drift:
	extends RefCounted
	var _rng: RaceRandom
	var _period := 1.0
	var _value := 0.0
	var _target := 0.0
	var _left := 0.0

	func _init(rng: RaceRandom, period: float) -> void:
		_rng = rng
		_period = period

	func update(dt: float) -> float:
		_left -= dt
		if _left <= 0.0:
			_left = _period * _rng.between(0.6, 1.4)
			_target = _rng.between(-1.0, 1.0)
		_value += (_target - _value) * (1.0 - exp(-3.0 * dt / _period))
		return _value


func _init(start: int) -> void:
	_a = start & MASK


func next() -> float:
	_a = (_a + 0x6d2b79f5) & MASK
	var t := _a
	t = ((t ^ (t >> 15)) * (t | 1)) & MASK
	t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & MASK)) & MASK
	return (t ^ (t >> 14)) / 4294967296.0


func between(lo: float, hi: float) -> float:
	return lo + (hi - lo) * next()


static func hash_text(text: String) -> int:
	var h := 2166136261
	for i in text.length():
		h = ((h ^ text.unicode_at(i)) * 16777619) & MASK
	return h
