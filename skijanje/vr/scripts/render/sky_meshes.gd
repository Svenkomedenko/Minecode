class_name SkyMeshes
extends RefCounted
## Male mreže koje nastaju računom: kupola, zvijezde i sjaj reflektora.

const SIDES := 64
## Kutovi prstenova: gušći uz obzor, gdje se boja najbrže mijenja.
const RINGS: Array[float] = [-0.35, -0.02, 0.0, 0.02, 0.05, 0.09, 0.14, 0.20, 0.28, 0.38, 0.5, 0.64, 0.80, 0.98, 1.18, 1.38, PI / 2]


static func dome() -> RID:
	var points := PackedVector3Array()
	var index := PackedInt32Array()
	for e in RINGS:
		for k in SIDES + 1:
			var a := TAU * k / SIDES
			points.append(Vector3(sin(a) * cos(e), sin(e), -cos(a) * cos(e)))
	for r in RINGS.size() - 1:
		for k in SIDES:
			var a := r * (SIDES + 1) + k
			var b := a + SIDES + 1
			index.append_array([a, b, b + 1, a, b + 1, a + 1])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_INDEX] = index
	return mesh(arrays)


static func stars() -> RID:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7193
	var points := PackedVector3Array()
	var colors := PackedColorArray()
	for k in 900:
		var y := rng.randf_range(0.03, 1.0)
		var a := rng.randf() * TAU
		var d := Vector3(sin(a) * sqrt(1.0 - y * y), y, cos(a) * sqrt(1.0 - y * y))
		var bright := pow(rng.randf(), 5.0)
		var side := d.cross(Vector3(0.3, 0.1, 0.9)).normalized() * (0.0011 + 0.0011 * bright)
		var up := d.cross(side)
		points.append_array([d - side - up, d + side - up, d + side + up, d - side + up])
		var c := Color(1.0, 0.86, 0.72).lerp(Color(0.74, 0.86, 1.0), rng.randf()) * (0.14 + 0.86 * bright)
		colors.append_array([c, c, c, c])
	return quads(points, colors)


static func lamps(list: Array) -> RID:
	var points := PackedVector3Array()
	var colors := PackedColorArray()
	for p: Array in list:
		var v := Vector3(p[0], p[1], p[2])
		points.append_array([v, v, v, v])
		colors.append_array([Color.WHITE, Color.WHITE, Color.WHITE, Color.WHITE])
	return quads(points, colors)


static func quads(points: PackedVector3Array, colors: PackedColorArray) -> RID:
	var uv := PackedVector2Array()
	var index := PackedInt32Array()
	for k in range(0, points.size(), 4):
		uv.append_array([Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)])
		index.append_array([k, k + 1, k + 2, k, k + 2, k + 3])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_COLOR] = colors
	arrays[Mesh.ARRAY_TEX_UV] = uv
	arrays[Mesh.ARRAY_INDEX] = index
	return mesh(arrays)


static func mesh(arrays: Array) -> RID:
	var rid := RenderingServer.mesh_create()
	RenderingServer.mesh_add_surface_from_arrays(rid, RenderingServer.PRIMITIVE_TRIANGLES, arrays)
	return rid
