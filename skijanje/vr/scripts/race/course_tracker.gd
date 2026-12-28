class_name CourseTracker
extends RefCounted
## Prati prolazak jednog skijaša kroz vrata i cilj iz uzastopnih položaja.

## `time` je točan trenutak prolaska, interpoliran unutar okvira.
signal gate_passed(index: int, ok: bool, time: float)
signal finish_crossed(time: float)

## Dopušten prolaz skijom tik uz motku, da greška od nekoliko centimetara ne kažnjava igrača.
const MARGIN := 0.3
## Ravnina vrata prijeđena izvan motki: vrata su propuštena tek kad je skijaš ovoliko dalje, dotad se može vratiti.
const LOST_AFTER := 12.0
const STRIDE := 5

var next := 0
var missed := 0
var finished := false

var _count := 0
## x, z, smjer prolaska (x, z) i pola širine po vratima; zadnji je zapis cilj.
var _planes := PackedFloat64Array()
var _px := 0.0
var _pz := 0.0
var _hit := 0.0


func _init(race: Dictionary) -> void:
	var gates: Array = race["gates"]
	_count = gates.size()
	for g: Dictionary in gates:
		_add(g, MARGIN)
	_add(race["finish"], 3.0)


func _add(g: Dictionary, extra: float) -> void:
	var h: float = g["heading"]
	_planes.append_array([g["x"], g["z"], -sin(h), -cos(h), float(g["width"]) / 2.0 + extra])


func place(x: float, z: float) -> void:
	_px = x
	_pz = z


## `time` je vrijeme na kraju okvira duljine dt.
func move(x: float, z: float, time: float, dt: float) -> void:
	if finished:
		return
	# U jednom okviru može proći više vrata samo pri vrlo dugom dt; petlja to ipak ispravno obradi.
	while next < _count:
		if _crosses(next, x, z):
			_pass(true, time - dt * (1.0 - _hit))
			continue
		var o := next * STRIDE
		var beyond := (x - _planes[o]) * _planes[o + 2] + (z - _planes[o + 1]) * _planes[o + 3]
		if beyond > LOST_AFTER or (next + 1 < _count and _crosses(next + 1, x, z)):
			_pass(false, time)
			continue
		break
	if next >= _count - 3 and _crosses(_count, x, z):
		var at := time - dt * (1.0 - _hit)
		while next < _count:
			_pass(false, at)
		finished = true
		finish_crossed.emit(at)
	_px = x
	_pz = z


func _pass(ok: bool, time: float) -> void:
	var i := next
	next += 1
	if not ok:
		missed += 1
	gate_passed.emit(i, ok, time)


## Siječe li pomak od prošlog do novog položaja crtu vrata? Udio pomaka ostaje u `_hit`.
func _crosses(plane: int, x: float, z: float) -> bool:
	var o := plane * STRIDE
	var cx := _planes[o]
	var cz := _planes[o + 1]
	var fx := _planes[o + 2]
	var fz := _planes[o + 3]
	var a := (_px - cx) * fx + (_pz - cz) * fz
	if a >= 0.0:
		return false
	var b := (x - cx) * fx + (z - cz) * fz
	if b < 0.0:
		return false
	_hit = a / (a - b)
	var lx := _px + (x - _px) * _hit - cx
	var lz := _pz + (z - _pz) * _hit - cz
	return absf(lz * fx - lx * fz) <= _planes[o + 4]
