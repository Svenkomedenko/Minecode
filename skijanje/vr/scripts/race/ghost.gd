class_name Ghost
extends RefCounted
## Snimljena vožnja: 10 uzoraka u sekundi, po uzorku x, y, z, heading, lean, tuck.

const RATE := 10
const STRIDE := 6
## Pet minuta; dulja se vožnja više ne snima, a rekord takve duljine ionako nema smisla.
const MAX_SAMPLES := 300 * RATE

var race_id := ""
var time := 0.0
var samples := PackedFloat32Array()


class Pose:
	extends RefCounted
	var pos := Vector3.ZERO
	var heading := 0.0
	var lean := 0.0
	var tuck := 0.0


class Recorder:
	extends RefCounted
	var _data := PackedFloat32Array()
	var _count := 0

	func _init() -> void:
		_data.resize(MAX_SAMPLES * STRIDE)

	func sample(elapsed: float, s: SkierState) -> void:
		while _count < MAX_SAMPLES and elapsed >= float(_count) / RATE:
			var o := _count * STRIDE
			_data[o] = s.pos.x
			_data[o + 1] = s.pos.y
			_data[o + 2] = s.pos.z
			_data[o + 3] = s.heading
			_data[o + 4] = s.lean
			_data[o + 5] = s.tuck
			_count += 1

	func ghost(race: String, total: float) -> Ghost:
		var g := Ghost.new()
		g.race_id = race
		g.time = total
		g.samples = _data.slice(0, _count * STRIDE)
		return g


func pose_at(elapsed: float, out: Pose) -> void:
	@warning_ignore("integer_division")
	var n := samples.size() / STRIDE
	if n == 0:
		return
	var f := clampf(elapsed * RATE, 0.0, n - 1)
	var i := mini(int(f), maxi(0, n - 2))
	var t := f - i if n > 1 else 0.0
	var a := i * STRIDE
	var b := mini(n - 1, i + 1) * STRIDE
	out.pos = Vector3(samples[a], samples[a + 1], samples[a + 2]).lerp(Vector3(samples[b], samples[b + 1], samples[b + 2]), t)
	out.heading = SkierSim.wrap_angle(samples[a + 3] + SkierSim.wrap_angle(samples[b + 3] - samples[a + 3]) * t)
	out.lean = lerpf(samples[a + 4], samples[b + 4], t)
	out.tuck = lerpf(samples[a + 5], samples[b + 5], t)


## Prolazna vremena s kaznama; računaju se iz putanje pa rekord ne mora posebno čuvati prolaze.
func splits(race: Dictionary) -> PackedFloat64Array:
	var times := PackedFloat64Array()
	var tracker := CourseTracker.new(race)
	var at: Array = race["splits"]
	var penalty: float = race["missPenalty"]
	# Pratilac broji promašaje prije dojave, pa je kazna tih vrata već u zbroju.
	var on_gate := func(index: int, _ok: bool, t: float) -> void:
		if at.has(float(index)):
			times.append(t + tracker.missed * penalty)
	tracker.gate_passed.connect(on_gate)
	if samples.size() >= STRIDE:
		tracker.place(samples[0], samples[2])
	for o in range(STRIDE, samples.size() - STRIDE + 1, STRIDE):
		@warning_ignore("integer_division")
		tracker.move(samples[o], samples[o + 2], float(o / STRIDE) / RATE, 1.0 / RATE)
	# Zatvorenje drži pratioca koji ga poziva; bez prekida veze nikad se ne bi oslobodio.
	tracker.gate_passed.disconnect(on_gate)
	return times
