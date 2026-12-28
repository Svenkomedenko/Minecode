class_name LiftMeshes
extends RefCounted
## Mreže liftova: dijelovi iz liftovi.glb te mala vlastita geometrija koju nije vrijedno držati u datoteci modela.

const MODELS := "res://podaci/modeli/liftovi.glb"
## Polumjer užeta: sjedežnica, gondola, vučnica.
const ROPE_RADIUS: Array[float] = [0.024, 0.029, 0.012]

## Ime -> Mesh.
var parts := {}


func _init() -> void:
	var scene := load(MODELS) as PackedScene
	if scene == null:
		push_error("Nedostaje " + MODELS)
		return
	var root := scene.instantiate()
	for node: MeshInstance3D in root.find_children("*", "MeshInstance3D", true, false):
		parts[String(node.name)] = node.mesh
	root.free()


## Bez pojedinog modela lift i dalje vozi, samo se taj dio ne vidi.
func part(name: String) -> Mesh:
	return parts.get(name, ArrayMesh.new())


## Putnik na sjedalu. Odijelo je u modelu označeno čistom magentom; ovdje postaje svijetlo da ga boji boja primjerka.
func seated_rider() -> Mesh:
	var source := part("riderSeated")
	if source.get_surface_count() == 0:
		return source
	var a := source.surface_get_arrays(0)
	var colors: PackedColorArray = a[Mesh.ARRAY_COLOR]
	for i in colors.size():
		var c := colors[i]
		if c.r > 0.98 and c.g < 0.02 and c.b > 0.98:
			colors[i] = Color(0.9, 0.9, 0.9)
	a[Mesh.ARRAY_COLOR] = colors
	var out := ArrayMesh.new()
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return out


## Stojeći skijaš, oko 180 trokuta; boja primjerka množi cijeli model, zato je svijetla samo jakna.
static func standing_rider() -> Mesh:
	var dark := Color.html("2a2f38")
	var jacket := Color.html("f2f2f2")
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for side: float in [-1.0, 1.0]:
		_box(st, Vector3(0.09, 0.03, 1.68), Vector3(0.12 * side, 0.015, -0.08), Color.html("3a3f46"))
		_box(st, Vector3(0.12, 0.26, 0.28), Vector3(0.12 * side, 0.16, 0.0), Color.html("1d2026"))
		_box(st, Vector3(0.15, 0.34, 0.18), Vector3(0.12 * side, 0.44, -0.05), dark, 0.22)
		_box(st, Vector3(0.17, 0.38, 0.2), Vector3(0.11 * side, 0.74, -0.01), dark, -0.25)
		_box(st, Vector3(0.11, 0.42, 0.12), Vector3(0.27 * side, 1.14, -0.06), jacket, 0.5)
	_box(st, Vector3(0.42, 0.56, 0.26), Vector3(0.0, 1.16, 0.0), jacket, -0.12)
	_box(st, Vector3(0.2, 0.08, 0.05), Vector3(0.0, 1.58, -0.17), Color.html("1a1a22"))
	var head := SphereMesh.new()
	head.radius = 0.135
	head.height = 0.27
	head.radial_segments = 7
	head.rings = 4
	_add(st, head, Transform3D(Basis.IDENTITY, Vector3(0.0, 1.58, -0.05)), Color.html("d8d8d8"))
	return st.commit()


## Stropna svjetiljka kabine; zadebljana prema dolje da se noću vidi i sa strane.
static func cabin_lamp() -> Mesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	# Alfa 0 znači da ploha noću svijetli.
	_box(st, Vector3(1.1, 0.09, 1.1), Vector3(0.0, -1.8, 0.0), Color(Color.html("ffd49a"), 0.0))
	return st.commit()


## Daleko kućište vučnice; model hvataljke ima previše trokuta za pedeset točaka na obzoru.
static func tow_box() -> Mesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_box(st, Vector3(0.18, 0.38, 0.38), Vector3(0.0, -0.68, 0.0), Color.html("b3261e"))
	return st.commit()


## Konop jedinične duljine prema +Y.
static func cord() -> Mesh:
	var tube := CylinderMesh.new()
	tube.top_radius = 0.011
	tube.bottom_radius = 0.011
	tube.height = 1.0
	tube.radial_segments = 5
	tube.rings = 0
	tube.cap_top = false
	tube.cap_bottom = false
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_add(st, tube, Transform3D(Basis.IDENTITY, Vector3(0.0, 0.5, 0.0)), Color.html("23262b"))
	return st.commit()


## Užad svih liftova u jednoj mreži: traka koju shader okreće kameri i širi do najmanje jedne točke zaslona.
static func cables(lifts: Array) -> Mesh:
	var position := PackedVector3Array()
	var along := PackedVector3Array()
	var side := PackedVector2Array()
	var index := PackedInt32Array()
	for lift: Dictionary in lifts:
		var pts := PackedVector3Array()
		for p: Array in lift["loop"]:
			pts.append(Vector3(p[0], p[1], p[2]))
		var n := pts.size()
		var radius := ROPE_RADIUS[LiftKinematics.kind_of(lift)]
		for i in n + 1:
			var way := (pts[(i + 1) % n] - pts[(i + n - 1) % n]).normalized()
			var v := position.size()
			for s: float in [-1.0, 1.0]:
				position.append(pts[i % n])
				along.append(way)
				side.append(Vector2(s, radius))
			if i < n:
				index.append_array([v, v + 1, v + 2, v + 2, v + 1, v + 3])
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = position
	a[Mesh.ARRAY_NORMAL] = along
	a[Mesh.ARRAY_TEX_UV] = side
	a[Mesh.ARRAY_INDEX] = index
	var out := ArrayMesh.new()
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return out


static func _box(st: SurfaceTool, size: Vector3, at: Vector3, color: Color, tilt := 0.0) -> void:
	var box := BoxMesh.new()
	box.size = size
	_add(st, box, Transform3D(Basis(Vector3.RIGHT, tilt), at), color)


static func _add(st: SurfaceTool, mesh: PrimitiveMesh, t: Transform3D, color: Color) -> void:
	var a := mesh.get_mesh_arrays()
	var v: PackedVector3Array = a[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array = a[Mesh.ARRAY_NORMAL]
	# Boje u modelima su linearne, pa su takve i ovdje.
	st.set_color(color.srgb_to_linear())
	for i: int in a[Mesh.ARRAY_INDEX]:
		st.set_normal(t.basis * normals[i])
		st.add_vertex(t * v[i])
