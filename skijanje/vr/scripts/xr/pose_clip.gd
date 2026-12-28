class_name PoseClip
extends RefCounted
## Snimka pokreta: glava, obje ruke i tipke kroz vrijeme. Služi testovima i snimanju na uređaju radi kasnijeg uvida.
##
## Zapis je ravan niz brojeva, da snimanje u igri ne stvara smeće: vrijeme, tri položaja s kvaternionom, palice,
## okidači, stisci i zastavice.

const STRIDE := 31
const POSES := 1
const STICKS := 22
const PULLS := 26
const FLAGS := 30
const FORMAT := 1
const FLAG_A := 1
const FLAG_B := 2
const FLAG_X := 4
const FLAG_Y := 8
const FLAG_MENU := 16
const FLAG_HEAD := 32
const FLAG_LEFT := 64
const FLAG_RIGHT := 128

var clip_name := ""
var count := 0

## Uzorak zadnjeg poziva `sample`.
var head := Transform3D.IDENTITY
var left := Transform3D.IDENTITY
var right := Transform3D.IDENTITY
var buttons := XrButtons.new()
var head_valid := true
var left_valid := true
var right_valid := true

var _data := PackedFloat32Array()
var _cursor := 0


## Zauzima mjesto unaprijed; kad se napuni, snimanje staje.
func reserve(seconds: float, rate: float) -> void:
	_data.resize(ceili(seconds * rate) * STRIDE)
	count = 0
	_cursor = 0


func is_full() -> bool:
	return (count + 1) * STRIDE > _data.size()


func duration() -> float:
	return _data[(count - 1) * STRIDE] if count > 0 else 0.0


func record(time: float, head_pose: Transform3D, left_pose: Transform3D, right_pose: Transform3D, b: XrButtons,
		is_head: bool, is_left: bool, is_right: bool) -> void:
	if is_full():
		return
	var o := count * STRIDE
	_data[o] = time
	_put(o + POSES, head_pose)
	_put(o + POSES + 7, left_pose)
	_put(o + POSES + 14, right_pose)
	_data[o + STICKS] = b.left_stick.x
	_data[o + STICKS + 1] = b.left_stick.y
	_data[o + STICKS + 2] = b.right_stick.x
	_data[o + STICKS + 3] = b.right_stick.y
	_data[o + PULLS] = b.left_trigger
	_data[o + PULLS + 1] = b.right_trigger
	_data[o + PULLS + 2] = b.left_grip
	_data[o + PULLS + 3] = b.right_grip
	var flags := int(b.a) * FLAG_A + int(b.b) * FLAG_B + int(b.x) * FLAG_X + int(b.y) * FLAG_Y + int(b.menu) * FLAG_MENU
	flags += int(is_head) * FLAG_HEAD + int(is_left) * FLAG_LEFT + int(is_right) * FLAG_RIGHT
	_data[o + FLAGS] = flags
	count += 1


## Puni javna polja stanjem u trenutku `time` (vrijeme smije samo rasti; za povratak pozvati `rewind`).
func sample(time: float) -> void:
	if count == 0:
		return
	while _cursor < count - 2 and _data[(_cursor + 1) * STRIDE] <= time:
		_cursor += 1
	var a := _cursor * STRIDE
	var b := mini(_cursor + 1, count - 1) * STRIDE
	var span := _data[b] - _data[a]
	var f := clampf((time - _data[a]) / span, 0.0, 1.0) if span > 0.0 else 0.0
	head = _mix(a + POSES, b + POSES, f)
	left = _mix(a + POSES + 7, b + POSES + 7, f)
	right = _mix(a + POSES + 14, b + POSES + 14, f)
	buttons.left_stick = Vector2(_lerp(a, b, STICKS, f), _lerp(a, b, STICKS + 1, f))
	buttons.right_stick = Vector2(_lerp(a, b, STICKS + 2, f), _lerp(a, b, STICKS + 3, f))
	buttons.left_trigger = _lerp(a, b, PULLS, f)
	buttons.right_trigger = _lerp(a, b, PULLS + 1, f)
	buttons.left_grip = _lerp(a, b, PULLS + 2, f)
	buttons.right_grip = _lerp(a, b, PULLS + 3, f)
	var flags := int(_data[a + FLAGS])
	buttons.a = flags & FLAG_A != 0
	buttons.b = flags & FLAG_B != 0
	buttons.x = flags & FLAG_X != 0
	buttons.y = flags & FLAG_Y != 0
	buttons.menu = flags & FLAG_MENU != 0
	head_valid = flags & FLAG_HEAD != 0
	left_valid = flags & FLAG_LEFT != 0
	right_valid = flags & FLAG_RIGHT != 0


func rewind() -> void:
	_cursor = 0


func save(path: String) -> Error:
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	var values: Array[float] = []
	for i in count * STRIDE:
		values.append(snappedf(_data[i], 0.00001))
	file.store_string(JSON.stringify({"format": FORMAT, "name": clip_name, "stride": STRIDE, "data": values}))
	return OK


static func load_file(path: String) -> PoseClip:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not parsed is Dictionary:
		return null
	var source: Dictionary = parsed
	if int(source.get("format", 0)) != FORMAT or int(source.get("stride", 0)) != STRIDE:
		return null
	var clip := PoseClip.new()
	clip.clip_name = str(source["name"])
	var values: Array = source["data"]
	clip._data = PackedFloat32Array(values)
	clip.count = clip._data.size() / STRIDE
	return clip


func _put(o: int, pose: Transform3D) -> void:
	var q := pose.basis.get_rotation_quaternion()
	_data[o] = pose.origin.x
	_data[o + 1] = pose.origin.y
	_data[o + 2] = pose.origin.z
	_data[o + 3] = q.x
	_data[o + 4] = q.y
	_data[o + 5] = q.z
	_data[o + 6] = q.w


func _mix(a: int, b: int, f: float) -> Transform3D:
	var pa := Vector3(_data[a], _data[a + 1], _data[a + 2])
	var pb := Vector3(_data[b], _data[b + 1], _data[b + 2])
	var qa := Quaternion(_data[a + 3], _data[a + 4], _data[a + 5], _data[a + 6]).normalized()
	var qb := Quaternion(_data[b + 3], _data[b + 4], _data[b + 5], _data[b + 6]).normalized()
	return Transform3D(Basis(qa.slerp(qb, f)), pa.lerp(pb, f))


func _lerp(a: int, b: int, field: int, f: float) -> float:
	return lerpf(_data[a + field], _data[b + field], f)
