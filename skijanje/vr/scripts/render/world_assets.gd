class_name WorldAssets
extends RefCounted
## Čita ispečene datoteke iz `podaci/prikaz` (tools/vr_teksture.py). Sve se poziva iz radne niti: raspored bajtova već je
## onaj koji traži grafika, pa se ništa ne pretvara, samo raspakira i preda RenderingServeru.

const DIR := "res://podaci/prikaz/"

var info := {}
var textures := {}
## Naziv skupa -> popis RID-ova mreža.
var meshes := {}
var _owned: Array[RID] = []


func open() -> bool:
	info = Mountain.read_json(DIR + "prikaz.json")
	if info.is_empty():
		push_error("Nedostaje ispečeni prikaz; pokrenite tools/vr_teksture.py")
		return false
	return true


func bytes(name: String) -> PackedByteArray:
	var entry: Dictionary = info["files"][name]
	return FileAccess.get_file_as_bytes(DIR + name + ".bin").decompress(int(entry["raw"]), FileAccess.COMPRESSION_GZIP)


func texture(name: String) -> ImageTexture:
	if textures.has(name):
		return textures[name]
	var t := make_texture(name)
	textures[name] = t
	return t


## Bez spremanja: karte svjetla mijenjaju se s uvjetima i u memoriji ostaje samo trenutačna.
func make_texture(name: String) -> ImageTexture:
	var entry: Dictionary = info["files"][name]
	var n := int(entry.get("n", 0))
	var w := int(entry.get("w", n))
	var h := int(entry.get("h", n))
	var format: Image.Format = {"RG11": Image.FORMAT_ETC2_RG11, "R11": Image.FORMAT_ETC2_R11, "RGBA8": Image.FORMAT_RGBA8}[entry["format"]]
	return ImageTexture.create_from_image(Image.create_from_data(w, h, true, format, bytes(name)))


func load_meshes(name: String) -> Array[RID]:
	var data := bytes(name)
	var list: Array[RID] = []
	var at := 0
	for m: Dictionary in info["files"][name]["meshes"]:
		var v := int(m["v"])
		var i := int(m["i"])
		var vertex_size := v * 16
		var attr_size := v * int(m["attr"])
		var index_size := i * (2 if v < 65536 else 4)
		var format := RenderingServer.ARRAY_FORMAT_VERTEX | RenderingServer.ARRAY_FORMAT_NORMAL | RenderingServer.ARRAY_FORMAT_COLOR \
				| RenderingServer.ARRAY_FORMAT_INDEX | RenderingServer.ARRAY_FLAG_FORMAT_CURRENT_VERSION
		if m["uv"]:
			format |= RenderingServer.ARRAY_FORMAT_TEX_UV
		if m["c0"]:
			format |= RenderingServer.ARRAY_FORMAT_CUSTOM0 | (RenderingServer.ARRAY_CUSTOM_RGBA8_UNORM << RenderingServer.ARRAY_FORMAT_CUSTOM0_SHIFT)
		if m["c1"]:
			format |= RenderingServer.ARRAY_FORMAT_CUSTOM1 | (RenderingServer.ARRAY_CUSTOM_RGBA_FLOAT << RenderingServer.ARRAY_FORMAT_CUSTOM1_SHIFT)
		var rid := RenderingServer.mesh_create()
		RenderingServer.mesh_add_surface(rid, {
			"primitive": RenderingServer.PRIMITIVE_TRIANGLES, "format": format,
			"vertex_data": data.slice(at, at + vertex_size), "vertex_count": v,
			"attribute_data": data.slice(at + vertex_size, at + vertex_size + attr_size),
			"index_data": data.slice(at + vertex_size + attr_size, at + vertex_size + attr_size + index_size), "index_count": i,
			"aabb": bounds(m["lo"], m["hi"]),
		})
		at += vertex_size + attr_size + index_size
		list.append(rid)
		_owned.append(rid)
	meshes[name] = list
	return list


static func bounds(lo: Array, hi: Array) -> AABB:
	var a := Vector3(lo[0], lo[1], lo[2])
	return AABB(a, Vector3(hi[0], hi[1], hi[2]) - a)


func own(rid: RID) -> RID:
	_owned.append(rid)
	return rid


func free_all() -> void:
	for rid in _owned:
		RenderingServer.free_rid(rid)
	_owned.clear()
	textures.clear()
	meshes.clear()
