class_name ContactShadows
extends MultiMeshInstance3D
## Meke mrlje ispod skija svih bliskih skijaša, u jednom pozivu crtanja. Bez njih skije na snijegu izgledaju kao da lebde.
## Svaki okvir: `begin()`, zatim `add()` za svakog skijaša i na kraju `end()`.

const CAPACITY := 40
## Mrlja je malo šira i dulja od skije.
const WIDTH := 0.46
const LENGTH := 2.15
## Na ovoj visini (m) iznad snijega mrlja nestane.
const FADE := 1.6

var _mountain: Mountain
var _count := 0


func _init(mountain: Mountain) -> void:
	_mountain = mountain
	var quad := PlaneMesh.new()
	quad.size = Vector2(1.0, 1.0)
	multimesh = MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_custom_data = true
	multimesh.mesh = quad
	multimesh.instance_count = CAPACITY
	multimesh.visible_instance_count = 0
	material_override = ActorMaterials.shadow()
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	custom_aabb = AABB(Vector3(-4000.0, -1000.0, -4000.0), Vector3(8000.0, 6000.0, 8000.0))


func begin() -> void:
	_count = 0


func add(state: SkierState) -> void:
	_ski(state.left)
	_ski(state.right)


func end() -> void:
	multimesh.visible_instance_count = _count


func _ski(ski: SkierState.SkiPose) -> void:
	if _count >= CAPACITY:
		return
	var ground := _mountain.probe(ski.pos.x, ski.pos.z)
	var gap := maxf(0.0, ski.pos.y - ground.y)
	if gap >= FADE:
		return
	var up := Vector3(-ground.x, 1.0, -ground.z).normalized()
	var back := Vector3(sin(ski.heading), 0.0, cos(ski.heading))
	back = (back - up * back.dot(up)).normalized()
	# Dalje od snijega mrlja je šira i bljeđa, kao prava sjena raspršenog svjetla.
	var spread := 1.0 + gap
	var at := Vector3(ski.pos.x, ground.y, ski.pos.z) + up * 0.004
	multimesh.set_instance_transform(_count, Transform3D(Basis(up.cross(back) * (WIDTH * spread), up, back * (LENGTH * spread)), at))
	multimesh.set_instance_custom_data(_count, Color(1.0 - gap / FADE, 0.0, 0.0))
	_count += 1
