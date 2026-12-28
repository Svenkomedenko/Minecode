class_name UiPanel
extends MeshInstance3D
## Ploha u prostoru na kojoj stoji `UiCanvas`. Slika se iznova računa samo nakon `redraw()`.

const SHADER := preload("res://scripts/ui/ui_page.gdshader")

var canvas: UiCanvas
var fade := 1.0:
	set(value):
		fade = value
		_material.set_shader_parameter(&"fade", value)

var _viewport := SubViewport.new()
var _material := ShaderMaterial.new()


## Prednost iscrtavanja iznad 100: nebo se crta zadnje (100) i inače bi prebrisalo plohu ispred sebe.
## `metres` je širina plohe; `density` broj piksela slike po jedinici crteža.
func _init(page: UiCanvas, metres: float, density := 1.0, priority := 60) -> void:
	canvas = page
	var area := page.size
	_viewport.size = Vector2i(area * density)
	_viewport.size_2d_override = Vector2i(area)
	_viewport.size_2d_override_stretch = true
	_viewport.disable_3d = true
	_viewport.transparent_bg = true
	# Velikoj stranici dvostruki uzorak štedi oko 20 MB, a sjenčar je ionako uzorkuje još četiri puta.
	_viewport.msaa_2d = Viewport.MSAA_2X if metres > 1.5 else Viewport.MSAA_4X
	_viewport.gui_disable_input = true
	_viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	_viewport.add_child(page)
	add_child(_viewport)
	var quad := QuadMesh.new()
	quad.size = Vector2(metres, metres * area.y / area.x)
	mesh = quad
	_material.shader = SHADER
	_material.render_priority = priority
	material_override = _material
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _ready() -> void:
	_material.set_shader_parameter(&"page", _viewport.get_texture())
	redraw()


func redraw() -> void:
	canvas.refresh()
	_viewport.render_target_update_mode = SubViewport.UPDATE_ONCE


## Točka na crtežu koju pogađa zraka, ili (-1, -1). Udaljenost je u `z`.
func intersect(from: Vector3, direction: Vector3) -> Vector3:
	var inverse := global_transform.affine_inverse()
	var start := inverse * from
	var ray := inverse.basis * direction
	if ray.z > -0.0001 or start.z <= 0.0:
		return Vector3(-1.0, -1.0, INF)
	var distance := -start.z / ray.z
	var at := start + ray * distance
	var extent := (mesh as QuadMesh).size
	return Vector3((at.x / extent.x + 0.5) * canvas.size.x, (0.5 - at.y / extent.y) * canvas.size.y, distance)


func point_at(at: Vector2) -> Vector3:
	var extent := (mesh as QuadMesh).size
	return global_transform * Vector3((at.x / canvas.size.x - 0.5) * extent.x, (0.5 - at.y / canvas.size.y) * extent.y, 0.0)
