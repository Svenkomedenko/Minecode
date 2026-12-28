class_name SkierActor
extends Node3D
## Vidljivi skijaš (protivnik, publika, duh): jedna koža s tijelom, skijama i štapovima, dakle jedan poziv crtanja.
## Razina detalja bira se prema udaljenosti od kamere, s razmakom da na granici ne titra.

const MODEL := "res://podaci/modeli/skijas.glb"
## Do ove udaljenosti (m) vrijede razine 0 i 1; dalje je razina 2.
const LOD_RANGE: Array[float] = [9.0, 40.0]
const LOD_SLACK := 1.15
## Kotrljanje i ispruženi štapovi izlaze iz obrisa mirne mreže.
const BOUNDS := AABB(Vector3(-2.4, -1.2, -2.4), Vector3(4.8, 4.6, 4.8))

static var _meshes: Array[Mesh] = []
static var _suit: ShaderMaterial
static var _ghost_suit: ShaderMaterial

var pose: SkierPose
## Najfinija dopuštena razina; publika ne koristi razinu 0 da ukupan broj trokuta ostane u okviru.
var finest := 0
var skeleton: Skeleton3D

var _mesh: MeshInstance3D
var _lod := -1


func _init(color: Color, ghost := false, phase := 0.0) -> void:
	skeleton = build_skeleton()
	add_child(skeleton)
	pose = SkierPose.new(skeleton, phase)
	_mesh = MeshInstance3D.new()
	_mesh.skin = _build_skin()
	_mesh.material_override = _material(ghost)
	_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_mesh.custom_aabb = BOUNDS
	skeleton.add_child(_mesh)
	_mesh.skeleton = NodePath("..")
	finest = 1 if ghost else 0
	_mesh.set_instance_shader_parameter(&"jacket", color)
	set_lod(1)


func set_suit(accent: Color, trousers: Color, helmet: Color) -> void:
	_mesh.set_instance_shader_parameter(&"accent", accent)
	_mesh.set_instance_shader_parameter(&"trousers", trousers)
	_mesh.set_instance_shader_parameter(&"helmet", helmet)


func update(dt: float, state: SkierState) -> void:
	pose.update(dt, state)
	place(pose.root, pose.heading)
	skeleton.transform = pose.tumble
	var camera := get_viewport().get_camera_3d() if is_inside_tree() else null
	if camera != null:
		choose_lod(camera.global_position.distance_to(pose.root))


## Samo pomak korijena, za okvire u kojima se položaj tijela ne računa.
func place(at: Vector3, heading: float) -> void:
	transform = Transform3D(Basis(Vector3.UP, heading), at)


func choose_lod(distance: float) -> void:
	for i in LOD_RANGE.size():
		var limit := LOD_RANGE[i] * (LOD_SLACK if _lod <= i else 1.0)
		if distance < limit:
			set_lod(i)
			return
	set_lod(2)


func set_lod(lod: int) -> void:
	var wanted := maxi(lod, finest)
	if wanted == _lod:
		return
	_lod = wanted
	_mesh.mesh = mesh_of(wanted)


func lod() -> int:
	return _lod


static func mesh_of(level: int) -> Mesh:
	if _meshes.is_empty():
		var scene := (load(MODEL) as PackedScene).instantiate()
		for i in 3:
			_meshes.append((scene.find_child("skier_lod%d" % i, true, false) as MeshInstance3D).mesh)
		scene.free()
	return _meshes[level]


## Sve su kosti pod korijenom jer položaj svake već dolazi u sustavu skijaša.
static func build_skeleton() -> Skeleton3D:
	var bones := Skeleton3D.new()
	for i in SkierPose.NAMES.size():
		bones.add_bone(SkierPose.NAMES[i])
		var rest := Transform3D(Basis.IDENTITY, SkierPose.REST[i])
		bones.set_bone_rest(i, rest)
		bones.set_bone_pose_position(i, rest.origin)
	return bones


static func _build_skin() -> Skin:
	var skin := Skin.new()
	for i in SkierPose.REST.size():
		skin.add_bind(i, Transform3D(Basis.IDENTITY, -SkierPose.REST[i]))
	return skin


static func _material(ghost: bool) -> ShaderMaterial:
	if ghost:
		if _ghost_suit == null:
			_ghost_suit = ShaderMaterial.new()
			_ghost_suit.shader = preload("res://scripts/actors/suit_ghost.gdshader")
		return _ghost_suit
	if _suit == null:
		_suit = ShaderMaterial.new()
		_suit.shader = preload("res://scripts/actors/suit.gdshader")
	return _suit
