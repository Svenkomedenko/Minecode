class_name LimbMesh
extends RefCounted
## Jednostavna tijela igrača s bojom po vrhu: zaobljene cijevi duž osi Y, duljine 1, ishodište u donjem kraju.


## `rings`: visina 0..1, polumjer u metrima i boja svakog prstena odozdo prema gore.
static func tube(rings: Array, segments := 10) -> ArrayMesh:
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var colors := PackedColorArray()
	var indices := PackedInt32Array()
	for ring: Array in rings:
		var y: float = ring[0]
		var radius: float = ring[1]
		var color: Color = ring[2]
		for i in segments + 1:
			var a := TAU * i / segments
			var out := Vector3(cos(a), 0.0, sin(a))
			vertices.append(out * radius + Vector3(0.0, y, 0.0))
			normals.append(out)
			# Donja strana malo tamnija umjesto okluzije.
			colors.append(color.darkened(0.12 * (0.5 - 0.5 * sin(a))))
	var n := segments + 1
	for k in rings.size() - 1:
		for i in segments:
			var o := k * n + i
			indices.append_array([o, o + 1, o + n, o + 1, o + n + 1, o + n])
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_COLOR] = colors
	arrays[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


static func box(size: Vector3, center: Vector3, color: Color) -> ArrayMesh:
	var shape := BoxMesh.new()
	shape.size = size
	var arrays := shape.get_mesh_arrays()
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var colors := PackedColorArray()
	for i in vertices.size():
		vertices[i] += center
		colors.append(color)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_COLOR] = colors
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


## Skija s podignutim vrhom: ishodište na snijegu ispod cipele, vrh prema -Z.
static func ski(color: Color, accent: Color) -> ArrayMesh:
	const PROFILE: Array[Vector3] = [
		Vector3(-0.98, 0.10, 0.012), Vector3(-0.92, 0.045, 0.040), Vector3(-0.80, 0.008, 0.052), Vector3(-0.40, 0.0, 0.040),
		Vector3(0.0, 0.0, 0.034), Vector3(0.40, 0.0, 0.040), Vector3(0.66, 0.004, 0.048), Vector3(0.70, 0.012, 0.040)]
	var vertices := PackedVector3Array()
	var colors := PackedColorArray()
	var indices := PackedInt32Array()
	for i in PROFILE.size():
		var p := PROFILE[i]
		var tone := accent if i < 3 or i > 5 else color
		for corner: Vector2 in [Vector2(-1, 0), Vector2(-1, 1), Vector2(1, 1), Vector2(1, 0)]:
			vertices.append(Vector3(corner.x * p.z, p.y + corner.y * 0.022, p.x))
			colors.append(tone if corner.y > 0.5 else Color(0.08, 0.08, 0.1))
	for i in PROFILE.size() - 1:
		for k in 4:
			var a := i * 4 + k
			var b := i * 4 + (k + 1) % 4
			indices.append_array([a, a + 4, b, b, a + 4, b + 4])
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.set_smooth_group(-1)
	for i in indices:
		tool.set_color(colors[i])
		tool.add_vertex(vertices[i])
	tool.generate_normals()
	return tool.commit()
