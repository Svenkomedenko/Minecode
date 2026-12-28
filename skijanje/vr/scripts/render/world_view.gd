class_name WorldView
extends Node3D
## Prikaz planine za naočale: teren, nebo, raslinje, predmeti, tragovi i čestice.
##
## `setup` samo pokreće radnu nit; svijet se zatim slaže u `_process` u obrocima (vidi BUDGET_US). Do signala
## `ready_to_show` svijeta još nema, pa igra pokazuje samo izbornik. Kamera: `near` 0,1, `far` 16000; Environment bez neba,
## magle i tonskog preslikavanja (linearno), jer boju do kraja računa materijal.
##
## Isto svjetlo i magla za druge module (LiftSystem, SkierActor): napišite `render_mode unshaded, shadows_disabled,
## ambient_light_disabled, fog_disabled` shader koji uključuje `res://shaders/common.gdshaderinc` i
## `res://shaders/object.gdshaderinc`, a materijal prijavite s `register_material(m)`. U `vertex()` izračunajte
## `shade_object(boja, normala, osunčanost, okluzija, rahlost)` i `fog_at(...)`, u `fragment()` pišite
## `ALBEDO = tone(boja * trans + scatter)`. Osunčanost na tlu daje `light.gdshaderinc` (G kanal `light_map`, uzorak na
## `map_uv(xz)`); takav materijal prijavite i s `register_light_material(m)`. Gotov primjer je `shaders/prop.gdshader`.

signal ready_to_show

## Najdulji obrok slaganja svijeta. Dok se čeka, smije uzeti većinu okvira.
const BUDGET_US := 9000
const SHADERS: Array[String] = ["terrain", "kicker", "tree", "prop", "sky", "stars", "far", "net", "lamp", "gate", "track", "spray", "snowfall"]
## Pahulje po kvaliteti.
const FLAKES: Array[int] = [500, 800, 1200]

enum Stage { IDLE, LOADING, BUILD, BLOCKS, DONE }

var quality := 0
var assets := WorldAssets.new()
var conditions: SnowConditions

var _mountain: Mountain
var _stage := Stage.IDLE
var _task := -1
var _loaded := false
var _started := 0
var _took := 0
var _worst_us := 0
var _steps: Array[Callable] = [_build_terrain, _build_plants, _build_props, _build_sky, _build_moving, _apply_light, _apply_conditions]
var _step := 0
var _step_us := PackedInt32Array()
var _load_ms := PackedInt32Array()
var _all := {}
var _shaders := {}
var _materials: Array[ShaderMaterial] = []
var _eye_materials: Array[ShaderMaterial] = []
var _light_materials: Array[ShaderMaterial] = []
var _snow_materials: Array[ShaderMaterial] = []
var _instances: Array[RID] = []
var _terrain := TerrainRings.new()
var _scatter := ScatterField.new()
var _terrain_material: ShaderMaterial
var _sky_material: ShaderMaterial
var _far_material: ShaderMaterial
var _stars := RID()
var _lamps := RID()
var _tracks := SkiTracks.new()
var _spray := SnowSpray.new()
var _gates := RaceGates.new()
var _race := {}
var _gate_material: ShaderMaterial
var _spray_material: ShaderMaterial
var _flake_material: ShaderMaterial
var _flakes := RID()
var _flake_mm := RID()
var _drift := 0.0
var _time := 0.0
var _fall := Vector3.ZERO
var _last_eye := Vector3.ZERO

var _light_task := -1
var _light_name := ""
var _light: ImageTexture
var _far_light: ImageTexture
var _wanted := "day"


func setup(mountain: Mountain, p_quality: int) -> void:
	assert(_stage == Stage.IDLE)
	_mountain = mountain
	quality = clampi(p_quality, 0, 2)
	_started = Time.get_ticks_msec()
	var raw := Mountain.read_json("res://podaci/uvjeti.json")
	for id in SnowConditions.NAMES:
		_all[id] = SnowConditions.parse(id, raw[id])
	conditions = _all[_wanted]
	for m in _materials:
		_apply_to(m)
	_stage = Stage.LOADING
	_task = WorkerThreadPool.add_task(_load, true, "prikaz")


func is_ready_to_show() -> bool:
	return _stage == Stage.DONE


func set_quality(q: int) -> void:
	quality = clampi(q, 0, 2)
	if _stage < Stage.BLOCKS:
		return
	_scatter.set_quality(quality)
	for m in _snow_materials:
		m.set_shader_parameter(&"quality", quality)


# Radna nit. Sve teksture i mreže predaju se RenderingServeru odavde pa glavna nit ne čeka prijenos.
func _load() -> void:
	if not assets.open():
		return
	for id in SHADERS:
		_shaders[id] = load("res://shaders/%s.gdshader" % id)
	_load_ms.append(Time.get_ticks_msec() - _started)
	for id: String in ["maske", "detalj", "reflektori", "nebo"]:
		assets.texture(id)
	_light_name = _wanted
	_load_light()
	assets.textures["visine"] = ImageTexture.create_from_image(
			Image.create_from_data(_mountain.nodes, _mountain.nodes, false, Image.FORMAT_RF, _mountain.heights.to_byte_array()))
	assets.textures["bocno"] = ImageTexture.create_from_image(
			Image.create_from_data(_mountain.nodes, _mountain.nodes, false, Image.FORMAT_RG8, _mountain.lateral))
	_load_ms.append(Time.get_ticks_msec() - _started)
	_terrain.prepare(_mountain)
	_load_ms.append(Time.get_ticks_msec() - _started)
	_scatter.prepare(assets, quality)
	_load_ms.append(Time.get_ticks_msec() - _started)
	for id: String in ["predmeti", "ograde", "skakaonice", "daljina", "vrata"]:
		assets.load_meshes(id)
	assets.meshes["nebo"] = [assets.own(SkyMeshes.dome()), assets.own(SkyMeshes.stars())]
	_flake_mm = assets.own(_flake_field())
	assets.meshes["trag"] = [assets.own(SkiTracks.strip())]
	assets.meshes["ploha"] = [assets.own(SkyMeshes.lamps([[0, 0, 0]]))]
	assets.meshes["zarulje"] = [assets.own(SkyMeshes.lamps(assets.info["lamps"]))]
	_loaded = true


func _load_light() -> void:
	_light = assets.make_texture("svjetlo-" + _light_name)
	# U sniježenju daleke planine ionako nestaju u magli.
	_far_light = assets.make_texture("daljina-" + ("day" if _light_name == "snow" else _light_name))


func _process(dt: float) -> void:
	var t := Time.get_ticks_usec()
	match _stage:
		Stage.LOADING:
			if WorkerThreadPool.is_task_completed(_task):
				WorkerThreadPool.wait_for_task_completion(_task)
				_task = -1
				_stage = Stage.BUILD if _loaded else Stage.IDLE
				_load_ms.append(Time.get_ticks_msec() - _started)
		Stage.BUILD:
			while _step < _steps.size() and Time.get_ticks_usec() - t < BUDGET_US:
				var s := Time.get_ticks_usec()
				_steps[_step].call()
				_step_us.append(Time.get_ticks_usec() - s)
				_step += 1
			if _step == _steps.size():
				_stage = Stage.BLOCKS
		Stage.BLOCKS:
			# Na sporom okviru obrok raste s njegovim trajanjem, da broj okvira ne odredi trajanje učitavanja.
			if _scatter.attach_blocks(get_world_3d().scenario, t + maxi(BUDGET_US, int(dt * 5e5))):
				_stage = Stage.DONE
				_took = Time.get_ticks_msec() - _started
				ready_to_show.emit()
		Stage.DONE:
			_poll_light()
	if _stage != Stage.IDLE:
		_worst_us = maxi(_worst_us, Time.get_ticks_usec() - t)


# Koraci izgradnje na glavnoj niti; svaki je dovoljno malen za jedan okvir.
func _build_terrain() -> void:
	_terrain_material = _snow_material("terrain", 0)
	_terrain_material.set_shader_parameter(&"height_map", assets.textures["visine"])
	_terrain_material.set_shader_parameter(&"lateral_map", assets.textures["bocno"])
	_mogul_params(_terrain_material)
	_terrain.attach(get_world_3d().scenario, _terrain_material.get_rid())
	_add(assets.meshes["skakaonice"][0], _snow_material("kicker", -1))


func _build_plants() -> void:
	for m in _scatter.make_materials(_shaders["tree"], assets):
		register_material(m)
		_eye_materials.append(m)
		m.set_shader_parameter(&"flood_map", assets.textures["reflektori"])
	_scatter.attach_near(get_world_3d().scenario)


func _build_props() -> void:
	var prop := _material("prop", -10)
	prop.set_shader_parameter(&"flood_map", assets.textures["reflektori"])
	var info: Array = assets.info["files"]["predmeti"]["meshes"]
	for k in info.size():
		var rid := _add(assets.meshes["predmeti"][k], prop)
		var d: Dictionary = info[k]
		var reach := float(d["reach"]) + WorldAssets.bounds(d["lo"], d["hi"]).size.length() * 0.5
		RenderingServer.instance_geometry_set_visibility_range(rid, 0.0, reach, 0.0, 0.0, RenderingServer.VISIBILITY_RANGE_FADE_DISABLED)
	_add(assets.meshes["ograde"][0], _material("net", 20))
	_lamps = _add(assets.meshes["zarulje"][0], _material("lamp", 30))


func _build_sky() -> void:
	_far_material = _material("far", 10)
	_far_material.set_shader_parameter(&"detail_map", assets.textures["detalj"])
	_far_material.set_shader_parameter(&"extent", float(_mountain.data["farSize"]))
	_add(assets.meshes["daljina"][0], _far_material)
	# Nebo je neprozirno i crta se zadnje među neprozirnima: iza terena ne troši piksele, a sučelje ostaje iznad njega.
	_sky_material = _material("sky", 100)
	_sky_material.set_shader_parameter(&"cloud_map", assets.textures["nebo"])
	_endless(_add(assets.meshes["nebo"][0], _sky_material))
	_stars = _add(assets.meshes["nebo"][1], _material("stars", -99))
	_endless(_stars)


func _build_moving() -> void:
	var track := _material("track", 5)
	track.set_shader_parameter(&"detail_map", assets.textures["detalj"])
	register_light_material(track)
	_endless(_batch(_tracks.create(_mountain, quality), assets.meshes["trag"][0], track))
	_spray_material = _material("spray", 40)
	register_light_material(_spray_material)
	_endless(_batch(_spray.create(quality), assets.meshes["ploha"][0], _spray_material))
	_flake_material = _material("snowfall", 41)
	_flakes = _batch(_flake_mm, assets.meshes["ploha"][0], _flake_material)
	_endless(_flakes)
	_gate_material = _material("gate", -15)
	register_light_material(_gate_material)
	_gates.create(_mountain, get_world_3d().scenario, assets.meshes["vrata"], _gate_material)
	_gates.set_race(_race)


func _batch(mm: RID, mesh: RID, material: ShaderMaterial) -> RID:
	RenderingServer.multimesh_set_mesh(mm, mesh)
	return _add(mm, material)


func _flake_field() -> RID:
	var mm := RenderingServer.multimesh_create()
	var n := FLAKES[quality]
	RenderingServer.multimesh_allocate_data(mm, n, RenderingServer.MULTIMESH_TRANSFORM_3D)
	var rng := RandomNumberGenerator.new()
	rng.seed = 5501
	var data := PackedFloat32Array()
	for k in n:
		data.append_array([1, 0, 0, rng.randf(), 0, 1, 0, rng.randf(), 0, 0, 1, rng.randf()])
	RenderingServer.multimesh_set_buffer(mm, data)
	return mm


func _material(shader: String, priority: int) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _shaders[shader]
	m.render_priority = priority
	register_material(m)
	return m


func _snow_material(shader: String, priority: int) -> ShaderMaterial:
	var m := _material(shader, priority)
	m.set_shader_parameter(&"detail_map", assets.textures["detalj"])
	m.set_shader_parameter(&"quality", quality)
	register_light_material(m)
	_snow_materials.append(m)
	return m


func _mogul_params(m: ShaderMaterial) -> void:
	var a := PackedVector4Array()
	var b := PackedVector4Array()
	for q: Dictionary in _mountain.data["moguls"]:
		var rot: float = q["rot"]
		a.append(Vector4(q["x"], q["z"], q["rx"], q["rz"]))
		b.append(Vector4(cos(rot), sin(rot), q["amp"], TAU / float(q["wavelength"])))
	assert(a.size() <= 4)
	m.set_shader_parameter(&"moguls", a.size())
	a.resize(4)
	b.resize(4)
	m.set_shader_parameter(&"mogul_a", a)
	m.set_shader_parameter(&"mogul_b", b)


func _add(mesh: RID, material: ShaderMaterial) -> RID:
	var rid := RenderingServer.instance_create2(mesh, get_world_3d().scenario)
	RenderingServer.instance_geometry_set_material_override(rid, material.get_rid())
	RenderingServer.instance_geometry_set_cast_shadows_setting(rid, RenderingServer.SHADOW_CASTING_SETTING_OFF)
	_instances.append(rid)
	return rid


func _endless(rid: RID) -> void:
	RenderingServer.instance_set_custom_aabb(rid, AABB(Vector3.ONE * -2e4, Vector3.ONE * 4e4))


## Materijal koji uključuje common.gdshaderinc dobiva trenutačne uvjete i prati njihove promjene. Smije se pozvati i prije `setup`.
func register_material(m: ShaderMaterial) -> void:
	_materials.append(m)
	if conditions != null:
		_apply_to(m)


## Karte svjetla na tlu za materijale koji uključuju light.gdshaderinc.
func register_light_material(m: ShaderMaterial) -> void:
	_light_materials.append(m)
	if _stage >= Stage.BLOCKS:
		_light_params(m)


func unregister_material(m: ShaderMaterial) -> void:
	_materials.erase(m)
	_light_materials.erase(m)


func _light_params(m: ShaderMaterial) -> void:
	m.set_shader_parameter(&"mask_map", assets.textures["maske"])
	m.set_shader_parameter(&"flood_map", assets.textures["reflektori"])
	m.set_shader_parameter(&"light_map", _light)


func _apply_to(m: ShaderMaterial) -> void:
	for key: StringName in conditions.params:
		m.set_shader_parameter(key, conditions.params[key])


## Karta svjetla učitava se u pozadini; izgled se mijenja odjednom kad je spremna.
func set_conditions(id: String) -> void:
	assert(SnowConditions.NAMES.has(id))
	_wanted = id


func _poll_light() -> void:
	if _light_task >= 0:
		if not WorkerThreadPool.is_task_completed(_light_task):
			return
		WorkerThreadPool.wait_for_task_completion(_light_task)
		_light_task = -1
		conditions = _all[_light_name]
		_apply_light()
		_apply_conditions()
	elif _wanted != _light_name:
		_light_name = _wanted
		_light_task = WorkerThreadPool.add_task(_load_light, true, "svjetlo")


func _apply_light() -> void:
	for m in _light_materials:
		_light_params(m)
	_far_material.set_shader_parameter(&"far_map", _far_light)


func _apply_conditions() -> void:
	for m in _materials:
		_apply_to(m)
	for key: StringName in conditions.sky:
		_sky_material.set_shader_parameter(key, conditions.sky[key])
	RenderingServer.instance_set_visible(_stars, conditions.name == "night")
	RenderingServer.instance_set_visible(_flakes, conditions.snowfall > 0.0)
	_spray_material.set_shader_parameter(&"wind", conditions.wind)
	RenderingServer.instance_set_visible(_lamps, conditions.params[&"flood"] > 0.0)


## Poziva se jednom po okviru, nakon što igra postavi položaj kamere.
func update(dt: float, camera_pos: Vector3, _speed: float) -> void:
	if _stage < Stage.BLOCKS:
		return
	_drift = fmod(_drift + dt * conditions.wind.length() * 0.000012, 1.0)
	_sky_material.set_shader_parameter(&"drift", _drift)
	_terrain_material.set_shader_parameter(&"centre", Vector2(camera_pos.x, camera_pos.z))
	for m in _eye_materials:
		m.set_shader_parameter(&"eye", camera_pos)
	_time += dt
	_spray_material.set_shader_parameter(&"time", _time)
	if not _race.is_empty():
		_gate_material.set_shader_parameter(&"time", _time)
	if conditions.snowfall > 0.0:
		var fall := conditions.wind * 0.45 + Vector3.DOWN * 1.5
		_fall += fall * dt
		var own := (camera_pos - _last_eye) / maxf(dt, 0.001)
		# Pahulja se izduži koliko se u kratkoj ekspoziciji pomakne prema oku; skok položaja (novi početak) ne smije razvući sve.
		_flake_material.set_shader_parameter(&"streak", (fall - own.limit_length(35.0)) * 0.009)
		_flake_material.set_shader_parameter(&"drift", _fall)
		_flake_material.set_shader_parameter(&"eye", camera_pos)
	_last_eye = camera_pos
	_terrain.update(camera_pos)
	_scatter.update(camera_pos)
	_gates.update(dt)
	_tracks.end_frame()


## Zapis utrke iz planina.json; {} uklanja vrata.
func set_race(race: Dictionary) -> void:
	_race = race
	if _stage >= Stage.BLOCKS:
		_gates.set_race(race)


func set_next_gate(i: int) -> void:
	_gates.highlight(i)


func hit_gate(i: int) -> void:
	_gates.hit(i)


## Jednom po okviru za svakog vidljivog skijaša, prije `update`. Prekid poziva prekida i trag.
func add_track(id: StringName, left: SkierState.SkiPose, right: SkierState.SkiPose, skid: float, carve: float, on_snow: bool) -> void:
	_tracks.add(id, left, right, skid, carve, on_snow)


## `dir` je brzina izbačenog snijega u m/s; kind: &"spray", &"powder", &"landing", &"fall".
func emit_snow(pos: Vector3, dir: Vector3, amount: float, kind: StringName) -> void:
	_spray.emit(_time, pos, dir, amount, kind)


func stats() -> Dictionary:
	return {
		"ready": _stage == Stage.DONE, "load_ms": _took, "worst_main_us": _worst_us, "build_us": _step_us, "stage_ms": _load_ms, "conditions": conditions.name if conditions else "",
		"blocks": _scatter.blocks(), "track_segments": _tracks.count(),
		"draw_calls": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		"primitives": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME),
		"texture_mb": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TEXTURE_MEM_USED) / 1048576.0,
		"buffer_mb": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_BUFFER_MEM_USED) / 1048576.0,
	}


func _exit_tree() -> void:
	for t: int in [_task, _light_task]:
		if t >= 0:
			WorkerThreadPool.wait_for_task_completion(t)
	_task = -1
	_light_task = -1
	for rid in _instances:
		RenderingServer.free_rid(rid)
	_instances.clear()
	_terrain.dispose()
	_scatter.dispose()
	_tracks.dispose()
	_spray.dispose()
	_gates.dispose()
	assets.free_all()
	_stage = Stage.IDLE
