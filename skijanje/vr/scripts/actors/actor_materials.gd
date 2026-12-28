class_name ActorMaterials
extends RefCounted
## Zajednički materijali svih skijaša. Igra ih jednom prijavi prikazu, pa dobivaju isto svjetlo i maglu kao svijet.

static var _made := {}


static func suit() -> ShaderMaterial:
	return _shared(&"suit")


static func ghost() -> ShaderMaterial:
	return _shared(&"suit_ghost")


static func far() -> ShaderMaterial:
	return _shared(&"suit_far")


static func shadow() -> ShaderMaterial:
	return _shared(&"contact_shadow")


## Prijava prikazu: `WorldView.register_material` za sve, `register_light_material` za one koji čitaju karte svjetla.
static func register(world: WorldView) -> void:
	for m: ShaderMaterial in [suit(), ghost(), far(), shadow()]:
		world.register_material(m)
	for m: ShaderMaterial in [suit(), far()]:
		world.register_light_material(m)


static func _shared(id: StringName) -> ShaderMaterial:
	if not _made.has(id):
		var material := ShaderMaterial.new()
		material.shader = load("res://scripts/actors/%s.gdshader" % id)
		_made[id] = material
	return _made[id]
