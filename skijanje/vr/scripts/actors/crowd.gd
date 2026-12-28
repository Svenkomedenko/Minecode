class_name Crowd
extends Node3D
## Ostali skijaši na stazama. Bliski imaju živu kožu, svi daleki zajedno su jedan MultiMesh koji se samo naginje.
## Daleki se osvježavaju naizmjence, a između osvježavanja skijaš klizi svojom brzinom, pa se rjeđi račun ne vidi.

const JACKETS: Array[Color] = [Color("1f6fb2"), Color("e0a526"), Color("2f8f5b"), Color("c8452f"), Color("7b4a9e"),
	Color("24808a"), Color("d96f9a"), Color("2c3f66"), Color("9bb63c"), Color("e4e0d6")]
const TROUSERS: Array[Color] = [Color("20242c"), Color("2b3a55"), Color("4a4238"), Color("6b2b2b"), Color("30463c")]
const ACCENTS: Array[Color] = [Color("f4f1ea"), Color("20242c"), Color("f0c24a"), Color("d8402a")]
const HELMETS: Array[Color] = [Color("f4f1ea"), Color("1d2026"), Color("c8452f"), Color("2b3a55"), Color("8d969e")]

## Granice u metrima: živa koža, puna učestalost, polovična učestalost, vidljivost.
const NEAR := 60.0
const FULL_RATE := 45.0
const HALF_RATE := 160.0
const FAR := 420.0
const SLACK := 1.12
## Nagib (rad) koji u mreži dalekih skijaša znači puni pomak.
const FULL_LEAN := 0.6
const NOWHERE := Transform3D(Basis(Vector3.ZERO, Vector3.ZERO, Vector3.ZERO), Vector3.ZERO)


class Member:
	extends RefCounted
	var driver: CrowdSkier
	var actor: SkierActor
	var jacket := Color.WHITE
	var outfit := 0
	var wait := 0
	var behind := 0.0
	var near := false


var members: Array[Member] = []

var _far: MultiMesh


## Raspoređuje `count` skijaša redom po stazama; isti poziv uvijek daje isti raspored.
func setup(mountain: Mountain, physics: Dictionary, count: int) -> void:
	var pistes: Array = mountain.data["pistes"]
	var lines: Array[RaceLine] = []
	for i in count:
		var piste: Dictionary = pistes[i % pistes.size()]
		if lines.size() < pistes.size():
			lines.append(RaceLine.piste(piste))
		var m := Member.new()
		m.driver = CrowdSkier.new(mountain, physics, piste, lines[i % pistes.size()], i)
		m.jacket = JACKETS[(i * 7 + 1) % JACKETS.size()]
		m.outfit = i * 3 % TROUSERS.size()
		m.wait = i % 4
		m.actor = SkierActor.new(m.jacket, false, i + 1.0)
		m.actor.finest = 1
		m.actor.set_suit(ACCENTS[(i * 3 + (i >> 2)) % ACCENTS.size()], TROUSERS[m.outfit], HELMETS[m.outfit])
		m.actor.visible = false
		add_child(m.actor)
		members.append(m)
	_far = MultiMesh.new()
	add_child(build_far(_far, count))


## Mrlje ispod skija onih s živom kožom; daljima su manje od točke zaslona.
func cast(shadows: ContactShadows) -> void:
	for m in members:
		if m.near:
			shadows.add(m.driver.state)


## Čvor koji crta sve daleke skijaše; svi su u početku skupljeni u ništa.
static func build_far(far: MultiMesh, count: int) -> MultiMeshInstance3D:
	far.transform_format = MultiMesh.TRANSFORM_3D
	far.use_custom_data = true
	far.mesh = _build_far_mesh()
	far.instance_count = count
	for i in count:
		far.set_instance_transform(i, NOWHERE)
	var node := MultiMeshInstance3D.new()
	node.multimesh = far
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.material_override = _far_material()
	# Skijaši su po cijeloj planini, pa se odbacivanje po obrisu ne isplati računati.
	node.custom_aabb = AABB(Vector3(-4000.0, -1000.0, -4000.0), Vector3(8000.0, 6000.0, 8000.0))
	return node


## Odijelo i nagib dalekog skijaša, kako ih čita `suit_far.gdshader`.
static func far_data(jacket: Color, outfit: int, lean: float) -> Color:
	# Podatke po primjerku Godot, za razliku od `source_color`, ne pretvara u linearne boje.
	var linear := jacket.srgb_to_linear()
	return Color(linear.r, linear.g, linear.b, outfit + 0.5 + 0.45 * clampf(lean / FULL_LEAN, -1.0, 1.0))


func update(dt: float, camera_pos: Vector3) -> void:
	for i in members.size():
		var m := members[i]
		var s := m.driver.state
		var d := s.pos.distance_to(camera_pos)
		m.behind += dt
		m.wait -= 1
		var due := m.wait <= 0
		if due:
			m.wait = 1 if d < FULL_RATE else 2 if d < HALF_RATE else 4
			m.driver.update(m.behind)
		var near := d < NEAR * (SLACK if m.near else 1.0)
		if near != m.near:
			m.near = near
			m.actor.visible = near
			if near:
				_far.set_instance_transform(i, NOWHERE)
				m.actor.pose.reset()
		if near:
			if due:
				m.actor.pose.update(m.behind, s)
				m.actor.skeleton.transform = m.actor.pose.tumble
				m.actor.choose_lod(d)
			m.actor.place(_glide(s, 0.0 if due else m.behind), s.heading)
		elif d < FAR:
			_far.set_instance_transform(i, Transform3D(Basis(Vector3.UP, s.heading), _glide(s, 0.0 if due else m.behind)))
			if due:
				_far.set_instance_custom_data(i, far_data(m.jacket, m.outfit, s.lean))
		elif due:
			_far.set_instance_transform(i, NOWHERE)
		if due:
			m.behind = 0.0


static func _glide(s: SkierState, behind: float) -> Vector3:
	return s.pos if behind == 0.0 or s.mode == SkierState.Mode.FALLEN else s.pos + s.vel * behind


static func _far_material() -> ShaderMaterial:
	var material := ActorMaterials.far()
	material.set_shader_parameter(&"trousers", PackedColorArray(TROUSERS))
	material.set_shader_parameter(&"helmets", PackedColorArray(HELMETS))
	return material


## Koža se jednom izračuna u procesoru: vožnja ravno i razlika prema zavoju udesno.
static func _build_far_mesh() -> ArrayMesh:
	var bones := SkierActor.build_skeleton()
	var arrays := SkierActor.mesh_of(2).surface_get_arrays(0)
	var state := SkierState.new()
	state.speed = 12.0
	state.vel = Vector3(0.0, 0.0, -12.0)
	state.left.pos = Vector3(-0.13, 0.0, 0.0)
	state.right.pos = Vector3(0.13, 0.0, 0.0)
	var rides: Array[PackedVector3Array] = []
	var turned: Array[PackedVector3Array] = []
	for side: float in [-1.0, 1.0]:
		state.lean = FULL_LEAN * side
		state.left.edge = state.lean
		state.right.edge = state.lean
		SkierPose.new(bones).update(0.0, state)
		rides.append(_skinned(arrays, bones, false))
		turned.append(_skinned(arrays, bones, true))
	bones.free()
	var middle := PackedVector3Array()
	var normals := PackedVector3Array()
	var lean := PackedFloat32Array()
	for v in rides[0].size():
		var half := (rides[1][v] - rides[0][v]) / 2.0
		middle.append(rides[0][v] + half)
		normals.append((turned[0][v] + turned[1][v]).normalized())
		lean.append_array([half.x, half.y, half.z])
	var out := []
	out.resize(Mesh.ARRAY_MAX)
	out[Mesh.ARRAY_VERTEX] = middle
	out[Mesh.ARRAY_NORMAL] = normals
	out[Mesh.ARRAY_COLOR] = arrays[Mesh.ARRAY_COLOR]
	out[Mesh.ARRAY_CUSTOM0] = lean
	out[Mesh.ARRAY_INDEX] = arrays[Mesh.ARRAY_INDEX]
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, out, [], {}, Mesh.ARRAY_CUSTOM_RGB_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
	return mesh


static func _skinned(arrays: Array, bones: Skeleton3D, normals: bool) -> PackedVector3Array:
	var from: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL if normals else Mesh.ARRAY_VERTEX]
	var joints: PackedInt32Array = arrays[Mesh.ARRAY_BONES]
	var weights: PackedFloat32Array = arrays[Mesh.ARRAY_WEIGHTS]
	var per := roundi(float(joints.size()) / from.size())
	var moves: Array[Transform3D] = []
	for i in bones.get_bone_count():
		moves.append(bones.get_bone_pose(i) * Transform3D(Basis.IDENTITY, -SkierPose.REST[i]))
	var out := PackedVector3Array()
	for v in from.size():
		var at := Vector3.ZERO
		for j in per:
			var w := weights[v * per + j]
			if w > 0.0:
				var move := moves[joints[v * per + j]]
				at += (move.basis * from[v] if normals else move * from[v]) * w
		out.append(at)
	return out
