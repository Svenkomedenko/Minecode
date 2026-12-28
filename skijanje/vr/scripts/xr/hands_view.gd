class_name HandsView
extends Node3D
## Što igrač vidi od sebe: rukavice i štapove, podlaktice, noge, cipele i skije.
##
## Skije stoje točno na snijegu kako ih daje fizika, a oči imaju prigušenu visinu; razliku upijaju koljena.

signal pole_planted(hand: Haptics.Hand, at: Vector3, strength: float)

const MODEL := "res://podaci/modeli/prvo-lice.glb"
const MARKS := 24
const SHIN := 0.44
const THIGH := 0.44
const UPPER_ARM := 0.29
const FOREARM := 0.27
## Os drške iz položaja „grip“ (-Z prema palcu, +Y prema zapešću) u os modela (+Y prema palcu, +Z prema zapešću).
const GRIP_TO_MODEL := Basis(Vector3(1, 0, 0), Vector3(0, 0, -1), Vector3(0, 1, 0))

var rig: XrRig
## Visina snijega ispod vrhova štapova; bez planine koristi se ravnina na kojoj skijaš stoji.
var mountain: Mountain

var _skis: Array[MeshInstance3D] = []
var _boots: Array[MeshInstance3D] = []
var _shins: Array[MeshInstance3D] = []
var _thighs: Array[MeshInstance3D] = []
var _gloves: Array[MeshInstance3D] = []
var _poles: Array[MeshInstance3D] = []
var _forearms: Array[MeshInstance3D] = []
var _upper_arms: Array[MeshInstance3D] = []
var _hem: MeshInstance3D
var _marks: MultiMeshInstance3D
var _mark := 0
var _tips: Array[SkiPole] = [SkiPole.new(), SkiPole.new()]
var _held: Array[Transform3D] = [Transform3D.IDENTITY, Transform3D.IDENTITY]
var _known := [false, false]
var _lost := [1.0, 1.0]
var _origin := Vector3.ZERO
var _material := ShaderMaterial.new()
## Rukavica i cipela iz modela već nose rukav i nogavicu.
var _fine := false


func _init() -> void:
	top_level = true
	_material.shader = preload("res://scripts/actors/suit.gdshader")
	# Alfa je oznaka područja odijela, kao u modelima.
	var jacket := Color(0.95, 0.95, 0.95, 0.8)
	var trousers := Color(0.95, 0.95, 0.95, 0.4)
	var dark := Color(0.02, 0.02, 0.025)
	var metal := Color(0.5, 0.52, 0.56)
	var sleeve := LimbMesh.tube([[0.0, 0.0, jacket], [0.0, 0.046, jacket], [0.08, 0.05, jacket], [0.7, 0.058, jacket], [1.0, 0.062, jacket], [1.06, 0.0, jacket]])
	var arm := LimbMesh.tube([[-0.06, 0.0, jacket], [0.0, 0.062, jacket], [0.6, 0.068, jacket], [1.0, 0.075, jacket], [1.04, 0.0, jacket]])
	var shin := LimbMesh.tube([[0.0, 0.0, trousers], [0.0, 0.085, trousers], [0.35, 0.08, trousers], [0.85, 0.075, trousers], [1.0, 0.078, trousers], [1.08, 0.0, trousers]])
	var thigh := LimbMesh.tube([[-0.09, 0.0, trousers], [0.0, 0.079, trousers], [0.5, 0.092, trousers], [1.0, 0.105, trousers], [1.05, 0.0, trousers]])
	var hem := LimbMesh.tube([[0.0, 0.0, dark], [0.0, 0.15, jacket], [0.6, 0.14, jacket], [0.9, 0.12, jacket], [1.0, 0.07, jacket], [1.02, 0.0, jacket]], 18)
	var parts := _load_parts()
	_fine = parts.has("gloveL")
	for side in 2:
		var letter := "L" if side == 0 else "R"
		_skis.append(_part(parts.get("skiFine" + letter, LimbMesh.ski(Color(0.02, 0.1, 0.25), Color(0.9, 0.5, 0.04)))))
		_boots.append(_part(parts.get("bootFine" + letter, LimbMesh.box(Vector3(0.11, 0.26, 0.29), Vector3(0.0, 0.15, 0.0), Color(0.03, 0.03, 0.04)))))
		_gloves.append(_part(parts.get("glove" + letter, LimbMesh.box(Vector3(0.09, 0.10, 0.12), Vector3(0.0, 0.0, 0.0), dark))))
		_poles.append(_part(parts.get("poleFine", LimbMesh.tube([[-1.13, 0.0, dark], [-1.08, 0.006, dark], [-1.05, 0.006, dark], [-1.045, 0.045, dark],
			[-1.035, 0.045, dark], [-1.03, 0.007, metal], [-0.1, 0.009, metal], [-0.09, 0.017, dark], [0.08, 0.019, dark], [0.1, 0.0, dark]], 8))))
		_shins.append(_part(shin))
		_thighs.append(_part(thigh))
		_forearms.append(_part(sleeve))
		_forearms[side].visible = not _fine
		_upper_arms.append(_part(arm))
	_hem = _part(hem)
	_marks = MultiMeshInstance3D.new()
	var many := MultiMesh.new()
	many.transform_format = MultiMesh.TRANSFORM_3D
	many.mesh = LimbMesh.tube([[0.0, 0.05, Color(0.42, 0.52, 0.64)], [0.004, 0.02, Color(0.2, 0.28, 0.4)], [0.004, 0.0, Color(0.2, 0.28, 0.4)]], 8)
	many.instance_count = MARKS
	for i in MARKS:
		many.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(0.0, -10000.0, 0.0)))
	_marks.multimesh = many
	_marks.material_override = _material
	_marks.custom_aabb = AABB(Vector3(-2000, -500, -2000), Vector3(4000, 4000, 4000))
	add_child(_marks)


static func _load_parts() -> Dictionary:
	var parts := {}
	if not ResourceLoader.exists(MODEL):
		return parts
	var scene := (load(MODEL) as PackedScene).instantiate()
	for node: Node in scene.find_children("*", "MeshInstance3D", true, false):
		parts[String(node.name)] = (node as MeshInstance3D).mesh
	scene.free()
	return parts


func _part(mesh: Mesh) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = _material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)
	return node


## Boje odijela, iste kao na modelu koji vide drugi.
func set_colors(jacket: Color, accent: Color, trousers: Color) -> void:
	for node: Node in get_children():
		var part := node as GeometryInstance3D
		part.set_instance_shader_parameter(&"jacket", jacket)
		part.set_instance_shader_parameter(&"accent", accent)
		part.set_instance_shader_parameter(&"trousers", trousers)


## Štapovi se smire na mjestu nakon premještanja.
func settle() -> void:
	_tips[0].reset()
	_tips[1].reset()
	_origin = rig.origin.position


func update(dt: float, state: SkierState, seated: bool) -> void:
	var facing := rig.motion.yaw
	var side := Vector3(cos(facing), 0.0, -sin(facing))
	var ahead := Vector3(-sin(facing), 0.0, -cos(facing))
	var neck := rig.origin.transform * (rig.camera.transform * BodyControl.NECK)
	var carried := rig.origin.position - _origin
	if carried.length() > 3.0:
		settle()
		carried = Vector3.ZERO
	_origin = rig.origin.position
	_place_ski(0, state.left, state)
	_place_ski(1, state.right, state)
	_legs(state, neck, side, ahead, seated)
	_arm(0, dt, state, neck, side, ahead, carried, rig.left_hand, rig.left_valid, rig.body.left_stroke)
	_arm(1, dt, state, neck, side, ahead, carried, rig.right_hand, rig.right_valid, rig.body.right_stroke)


func _place_ski(index: int, pose: SkierState.SkiPose, state: SkierState) -> void:
	var flat := Vector3(-sin(pose.heading), 0.0, -cos(pose.heading))
	var forward: Vector3
	var up: Vector3
	if state.mode == SkierState.Mode.SKI:
		up = state.normal
		forward = (flat - up * flat.dot(up)).normalized()
	else:
		forward = flat * cos(state.pitch) + Vector3.UP * sin(state.pitch)
		up = Vector3(cos(pose.heading), 0.0, -sin(pose.heading)).cross(forward)
	var right := forward.cross(up)
	var c := cos(pose.edge)
	var s := sin(pose.edge)
	var basis := Basis(right * c - up * s, up * c + right * s, -forward)
	# Na rubu se skija oslanja bridom, pa joj sredina malo odigne.
	var at := pose.pos + up * (0.034 * absf(s))
	_skis[index].transform = Transform3D(basis, at)
	_boots[index].transform = Transform3D(basis, at if _fine else at + basis.y * 0.022)


func _legs(state: SkierState, neck: Vector3, side: Vector3, ahead: Vector3, seated: bool) -> void:
	var size := clampf(rig.body.eye_height / BodyControl.DEFAULT_EYE, 0.8, 1.15) if not rig.body.seated else 1.0
	var middle := (_boots[0].position + _boots[1].position) * 0.5
	var tall := neck.y - middle.y
	var bend := clampf(1.0 - tall / (1.5 * size), 0.0, 0.5)
	# Kukovi su između vrata i stopala; u čučnju se spuste i pomaknu natrag.
	var hip := Vector3(lerpf(middle.x, neck.x, 0.55), middle.y + tall * (0.58 - 0.12 * bend), lerpf(middle.z, neck.z, 0.55)) - ahead * (0.05 + 0.45 * bend)
	if seated:
		hip = neck - Vector3(0.0, 0.62 * size, 0.0) - ahead * 0.08
	for i in 2:
		var wing := side * (-0.1 if i == 0 else 0.1)
		var cuff := _boots[i].transform * (Vector3(0.0, 0.44, -0.07) if _fine else Vector3(0.0, 0.20, -0.02))
		var top := hip + wing
		var knee := _joint(cuff, top, (0.16 if _fine else SHIN - 0.12) * size, THIGH * size, -_skis[i].basis.z + ahead * 0.5)
		_span(_shins[i], cuff - (knee - cuff).normalized() * 0.03, knee, ahead)
		_span(_thighs[i], knee, top, ahead)
	# Donji rub jakne samo zatvara vrh nogu; veći bi pri pogledu dolje zaklonio skije.
	_span(_hem, hip - Vector3(0.0, 0.08, 0.0) - ahead * 0.07, hip - ahead * 0.09 + Vector3(0.0, 0.1, 0.0), ahead)


func _arm(i: int, dt: float, state: SkierState, neck: Vector3, side: Vector3, ahead: Vector3, carried: Vector3,
		controller: XRController3D, valid: bool, stroke: PoleStroke) -> void:
	var out := side * (-1.0 if i == 0 else 1.0)
	var size := clampf(rig.body.eye_height / BodyControl.DEFAULT_EYE, 0.7, 1.15)
	# Bez praćenja ruka se spusti u prirodan stav uz tijelo, umjesto da ostane u zraku.
	var rest := Transform3D(Basis(side, Vector3.UP, -ahead), neck + (out * 0.27 + ahead * 0.28 + Vector3.DOWN * 0.45) * size)
	var tracked := rig.origin.transform * controller.transform
	tracked.basis = tracked.basis.orthonormalized() * GRIP_TO_MODEL
	var lost: float = move_toward(_lost[i], 0.0 if valid else 1.0, dt / 0.35)
	_lost[i] = lost
	if valid:
		_held[i] = rig.origin.transform.affine_inverse() * tracked
		_known[i] = true
	elif _known[i]:
		tracked = rig.origin.transform * _held[i]
	var hand := tracked if lost <= 0.0 else rest if lost >= 1.0 or not _known[i] else tracked.interpolate_with(rest, smoothstep(0.0, 1.0, lost))
	_gloves[i].transform = hand

	var pole := _tips[i]
	pole.update(minf(dt, 0.033), hand.origin, -hand.basis.y, carried, state.vel, _snow(pole.tip, state), stroke.strength > 0.0)
	var up := (hand.origin - pole.tip).normalized()
	var across := hand.basis.x - up * hand.basis.x.dot(up)
	across = across.normalized() if across.length_squared() > 1e-4 else side
	_poles[i].transform = Transform3D(Basis(across, up, across.cross(up)), hand.origin)
	if pole.plant > 0.05 and state.mode == SkierState.Mode.SKI:
		_plant(i, pole)

	var shoulder := neck + (out * 0.18 + Vector3.DOWN * 0.13 - ahead * 0.02) * size
	if _fine:
		_span(_upper_arms[i], hand * Vector3(0.0, 0.0, 0.31), shoulder, ahead)
		return
	var wrist := hand * Vector3(0.0, 0.0, 0.055)
	var elbow := _joint(wrist, shoulder, FOREARM * size, UPPER_ARM * size, Vector3.DOWN + out * 0.45 - ahead * 0.35)
	_span(_forearms[i], wrist, elbow, ahead)
	_span(_upper_arms[i], elbow, shoulder, ahead)


func _snow(at: Vector3, state: SkierState) -> float:
	if state.mode == SkierState.Mode.LIFT:
		return -INF
	if mountain != null:
		return mountain.height(at.x, at.z)
	var n := state.normal
	return state.pos.y - ((at.x - state.pos.x) * n.x + (at.z - state.pos.z) * n.z) / maxf(n.y, 0.2)


func _plant(i: int, pole: SkiPole) -> void:
	var hand := Haptics.Hand.LEFT if i == 0 else Haptics.Hand.RIGHT
	rig.haptics.pole_plant(hand, pole.plant)
	_marks.multimesh.set_instance_transform(_mark, Transform3D(Basis.IDENTITY, pole.tip + Vector3(0.0, 0.006, 0.0)))
	_mark = (_mark + 1) % MARKS
	pole_planted.emit(hand, pole.tip, pole.plant)


## Srednji zglob dvodijelnog uda: od `a` (duljina `la`) do `b` (duljina `lb`), savijen prema `hint`.
static func _joint(a: Vector3, b: Vector3, la: float, lb: float, hint: Vector3) -> Vector3:
	var axis := b - a
	var d := maxf(axis.length(), 0.001)
	axis /= d
	var bend := (hint - axis * hint.dot(axis)).normalized()
	if d >= la + lb:
		# Predaleko: ud se ispruži i malo rastegne, umjesto da se odvoji.
		return a + axis * (d * la / (la + lb))
	var along := clampf((d * d + la * la - lb * lb) / (2.0 * d), -la, la)
	return a + axis * along + bend * sqrt(maxf(0.0, la * la - along * along))


static func _span(node: MeshInstance3D, from: Vector3, to: Vector3, ahead: Vector3) -> void:
	var up := to - from
	var length := maxf(up.length(), 0.01)
	var y := up / length
	var x := y.cross(-ahead)
	x = x.normalized() if x.length_squared() > 1e-4 else y.cross(Vector3.UP).normalized()
	node.transform = Transform3D(Basis(x, y * length, x.cross(y)), from)
