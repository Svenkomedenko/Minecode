class_name LiftSystem
extends Node3D
## Svi liftovi planine: vožnja igrača, ukrcaj i prikaz. Prijenos `web/src/lifts/index.ts` i `view.ts`.
## Postaje su objekti planine i crta ih `WorldView`. `setup` se smije zvati iz pozadinske niti prije dodavanja u stablo.

const PROMPT_RANGE := 13.0
const PROMPT_SPEED := 7.0
const AUTO_RANGE := 2.4
const AUTO_SPEED := 3.5
## Tek kad se igrač odmakne, automatski se ukrcaj opet smije dogoditi.
const AUTO_REARM := 14.0

## Po kakvoći, udaljenosti (m): puni model nosača, putnici, puna glava stupa i kraj prikaza.
const DETAIL: Array[Array] = [[40.0, 75.0, 75.0, 1200.0], [55.0, 110.0, 100.0, 1900.0], [65.0, 125.0, 110.0, 3200.0]]
## Dalje od ovoga nosač se pomiče svaki treći okvir; pomak je tada manji od točke zaslona.
const LAZY := 350.0

const BAR_OPEN_ANGLE := 1.9
const BAR_PIVOT := Vector3(0.0, -2.95, 0.27)
const DOOR_TRAVEL := 0.55
## Desno staklo vrata isto je kao lijevo, pomaknuto uz kabinu.
const DOOR_GLASS_GAP := 0.556
## Koliko prije dolaska sjedala skijaši iz reda krenu prema crti i koliko nakon iskrcaja nestanu iz vida.
const NPC_APPROACH := 5.5
const NPC_LEAVE := 7.0
const NPC_SPEED := 2.6
## Motka sidra do prečke, mjesto na kućištu iz kojega izlazi konop i koliko ga viri dok sidro miruje.
const STICK := 1.09
const TBAR_BOX := 0.88
const TBAR_HANG := 0.25
## Cijev stupa završava ispod grede, koja visi ispod užeta: sjedežnica, gondola, vučnica.
const TUBE_CUT: Array[float] = [0.66, 0.66, 0.42]
const SUITS: Array[Color] = [
	Color(0.578, 0.060, 0.028), Color(0.028, 0.159, 0.462), Color(0.745, 0.397, 0.027), Color(0.044, 0.254, 0.095), Color(0.195, 0.069, 0.332),
	Color(0.694, 0.723, 0.761), Color(0.069, 0.102, 0.162), Color(0.745, 0.195, 0.323), Color(0.038, 0.352, 0.392),
]
const DAY_GLASS := Color(0.62, 0.77, 0.85, 0.14)
const NIGHT_GLASS := Color(0.5, 0.38, 0.24, 0.2)


## Lift čiji je ulaz blizu igrača.
class Prompt:
	extends RefCounted
	var lift := {}
	var distance := INF


## Skup primjeraka jednog dijela; svaki se okvir puni iznova samo onime što se može vidjeti.
class Pool:
	extends RefCounted
	var count := 0
	var triangles := 0
	var _mesh: MultiMesh
	var _node: MultiMeshInstance3D
	var _buffer := PackedFloat32Array()
	var _stride := 12
	var _capacity := 0

	func _init(parent: Node3D, mesh: Mesh, material: Material, capacity: int, tinted := false) -> void:
		_capacity = maxi(1, capacity)
		_stride = 16 if tinted else 12
		_mesh = MultiMesh.new()
		_mesh.transform_format = MultiMesh.TRANSFORM_3D
		_mesh.use_colors = tinted
		_mesh.mesh = mesh
		_mesh.instance_count = _capacity
		_mesh.visible_instance_count = 0
		# Primjerci su razasuti duž cijelog lifta; bez zadane kutije Godot bi je računao pri svakom upisu.
		_mesh.custom_aabb = AABB(Vector3(-2000.0, 0.0, -2000.0), Vector3(4000.0, 3000.0, 4000.0))
		_buffer.resize(_capacity * _stride)
		_node = MultiMeshInstance3D.new()
		_node.multimesh = _mesh
		_node.material_override = material
		_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_node.visible = false
		parent.add_child(_node)
		for i in mesh.get_surface_count():
			triangles += (mesh.surface_get_arrays(i)[Mesh.ARRAY_INDEX] as PackedInt32Array).size() / 3.0 if mesh.surface_get_format(i) & Mesh.ARRAY_FORMAT_INDEX \
					else (mesh.surface_get_arrays(i)[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() / 3.0

	func begin() -> void:
		count = 0

	func push(b: Basis, at: Vector3) -> void:
		if count < _capacity:
			put(count, b, at)
			count += 1

	func push_tinted(b: Basis, at: Vector3, c: Color) -> void:
		if count >= _capacity:
			return
		var o := count * _stride + 12
		put(count, b, at)
		_buffer[o] = c.r
		_buffer[o + 1] = c.g
		_buffer[o + 2] = c.b
		_buffer[o + 3] = 1.0
		count += 1

	func put(slot: int, b: Basis, at: Vector3) -> void:
		var o := slot * _stride
		var x := b.x
		var y := b.y
		var z := b.z
		_buffer[o] = x.x
		_buffer[o + 1] = y.x
		_buffer[o + 2] = z.x
		_buffer[o + 3] = at.x
		_buffer[o + 4] = x.y
		_buffer[o + 5] = y.y
		_buffer[o + 6] = z.y
		_buffer[o + 7] = at.y
		_buffer[o + 8] = x.z
		_buffer[o + 9] = y.z
		_buffer[o + 10] = z.z
		_buffer[o + 11] = at.z

	## Uspravan primjerak zakrenut samo oko okomice; brži put za daleke nosače.
	func put_upright(slot: int, sin_h: float, cos_h: float, x: float, y: float, z: float) -> void:
		var o := slot * _stride
		_buffer[o] = cos_h
		_buffer[o + 2] = sin_h
		_buffer[o + 3] = x
		_buffer[o + 5] = 1.0
		_buffer[o + 7] = y
		_buffer[o + 8] = -sin_h
		_buffer[o + 10] = cos_h
		_buffer[o + 11] = z

	## Primjerak skupljen u točku ne crta se, a mjesto mu ostaje.
	func hide(slot: int) -> void:
		var o := slot * _stride
		_buffer[o] = 0.0
		_buffer[o + 2] = 0.0
		_buffer[o + 5] = 0.0
		_buffer[o + 6] = 0.0
		_buffer[o + 8] = 0.0
		_buffer[o + 10] = 0.0

	func end() -> void:
		if count > 0:
			_mesh.buffer = _buffer
		if count != _mesh.visible_instance_count:
			_mesh.visible_instance_count = count
			_node.visible = count > 0


## Prikaz jednog lifta: putanja po vremenu i zapamćeni putnici.
class LineView:
	extends RefCounted
	var line: LiftKinematics.LiftLine
	var side := 1.0
	var far_pool: Pool
	## Prvo mjesto ovog lifta u skupu dalekih nosača.
	var first := 0
	## x, y, z, sin i cos smjera svakih TRACK_STEP sekundi kruga.
	var track := PackedFloat32Array()
	var track_step := 0.0
	var track_last := 0
	var wheel_angle := 0.0
	var wheels: Array[Vector3] = []
	## Udaljenost pri zadnjem crtanju: 0 srednja, 1 blizu (mjesto dalekog modela je skriveno), 2 daleko.
	var range_of := PackedByteArray()
	## Krug za koji je zapamćen raspored putnika i sam raspored; hash se tako računa jednom po krugu.
	var mask_lap := PackedInt32Array()
	var mask := PackedInt32Array()
	## Po četiri bita za boju odijela na svakom sjedalu.
	var suits := PackedInt64Array()

	const TRACK_STEP := 0.25
	var _number := 0

	func _init(l: LiftKinematics.LiftLine, number: int) -> void:
		line = l
		_number = number
		side = LiftKinematics.door_side(l)
		range_of.resize(l.count)
		mask_lap.resize(l.count)
		mask_lap.fill(-1)
		mask.resize(l.count)
		suits.resize(l.count)
		track_last = ceili(l.period / TRACK_STEP)
		track_step = l.period / track_last
		track.resize((track_last + 1) * 5)
		var p := LiftKinematics.LoopSample.new()
		for i in track_last + 1:
			l.table.sample(l.position_at(i * track_step) if i < track_last else l.length, p)
			track[i * 5] = p.x
			track[i * 5 + 1] = p.y
			track[i * 5 + 2] = p.z
			track[i * 5 + 3] = sin(p.heading)
			track[i * 5 + 4] = cos(p.heading)
		# Sredina luka udaljena je od osi za polumjer, prema unutrašnjosti petlje.
		var inward := -side * float(l.data["bullwheelRadius"])
		for s: float in [(l.top_arc_start + l.top_arc_end) / 2.0, (l.bottom_arc_start + l.bottom_arc_end) / 2.0]:
			l.table.sample(s, p)
			wheels.append(Vector3(p.x + cos(p.heading) * inward, p.y, p.z - sin(p.heading) * inward))

	func riders(i: int, lap: int) -> int:
		if mask_lap[i] != lap:
			mask_lap[i] = lap
			mask[i] = line.npc_seats(i, lap)
			var colors := 0
			for k in line.places:
				colors |= int(LiftKinematics.hash01(_number * 97 + k, i, lap) * SUITS.size()) << (k * 4)
			suits[i] = colors
		return mask[i]


var ride: LiftKinematics.LiftRide:
	get:
		return _rider.ride

var _m: Mountain
var _near := 0.0
var _riders := 0.0
var _towers := 0.0
var _far_limit := 0.0
var _views: Array[LineView] = []
var _rider: LiftKinematics.RideController
var _prompt := Prompt.new()
var _armed := true
var _night := false
## Točke koje se čuju: stupovi i postaje.
var _sources := PackedVector3Array()

var _moving: Array[Pool] = []
var _still: Array[Pool] = []
var _chair: Pool
var _bar: Pool
var _cabin: Pool
var _door_l: Pool
var _door_r: Pool
var _glass: Pool
var _door_glass: Pool
var _lamp: Pool
var _lamp_far: Pool
var _grip: Pool
var _anchor: Pool
var _cord: Pool
var _seated: Pool
var _standing: Pool
var _wheels: Pool
var _tubes: Pool
var _bases: Pool
## Po vrsti lifta: sjedežnica, gondola, vučnica.
var _far: Array[Pool] = []
var _heads: Array[Pool] = []
var _heads_far: Array[Pool] = []
var _glass_material: StandardMaterial3D
var _cable_material: ShaderMaterial
var _frame := 0
var _last_focus := Vector3.INF
var _pose := LiftKinematics.CarrierPose.new()
var _rope := LiftKinematics.LoopSample.new()


## `quality` je 0..2. `material` crta neprozirne modele s bojom po vrhu (alfa 0 = noću svijetli) i bojom primjerka;
## bez njega se koristi obični materijal koji poštuje svjetla i maglu scene.
func setup(mountain: Mountain, quality := 1, material: Material = null) -> void:
	_m = mountain
	var detail := DETAIL[clampi(quality, 0, 2)]
	_near = detail[0]
	_riders = detail[1]
	_towers = detail[2]
	_far_limit = detail[3]
	_rider = LiftKinematics.RideController.new(mountain)
	if material == null:
		var plain := StandardMaterial3D.new()
		plain.vertex_color_use_as_albedo = true
		plain.roughness = 0.8
		material = plain
	_glass_material = StandardMaterial3D.new()
	_glass_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_glass_material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	_glass_material.albedo_color = DAY_GLASS
	_glass_material.emission = Color(0.41, 0.29, 0.16)
	_glass_material.render_priority = 2
	var lamp := StandardMaterial3D.new()
	lamp.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	lamp.vertex_color_use_as_albedo = true

	var lifts: Array = mountain.data["lifts"]
	var counts := [0, 0, 0]
	var heads := [0, 0, 0]
	for i in lifts.size():
		var v := LineView.new(LiftKinematics.LiftLine.new(lifts[i], null, i * 7 + 3), i)
		v.first = counts[v.line.kind]
		counts[v.line.kind] += v.line.count
		heads[v.line.kind] += (v.line.data["towers"] as Array).size()
		_views.append(v)
	var towers: int = heads[0] + heads[1] + heads[2]

	var g := LiftMeshes.new()
	_chair = _add(_moving, g.part("chair"), material, 24)
	_bar = _add(_moving, g.part("chairBar"), material, 24)
	_cabin = _add(_moving, g.part("cabin"), material, 24)
	_door_l = _add(_moving, g.part("cabinDoorL"), material, 24)
	_door_r = _add(_moving, g.part("cabinDoorR"), material, 24)
	_glass = _add(_moving, g.part("cabinGlass"), _glass_material, 24)
	_door_glass = _add(_moving, g.part("cabinDoorGlassL"), _glass_material, 48)
	_lamp = _add(_moving, LiftMeshes.cabin_lamp(), lamp, 24)
	_lamp_far = Pool.new(self, LiftMeshes.cabin_lamp(), lamp, counts[1])
	_grip = _add(_moving, g.part("tbar"), material, 40)
	_anchor = _add(_moving, g.part("tbarBar"), material, 40)
	_cord = _add(_moving, LiftMeshes.cord(), material, 40)
	_wheels = _add(_moving, g.part("bullwheel"), material, lifts.size() * 2)
	_seated = _add(_moving, g.seated_rider(), material, 96, true)
	_standing = _add(_moving, LiftMeshes.standing_rider(), material, 64, true)
	_tubes = _add(_still, g.part("towerTube"), material, towers)
	_bases = _add(_still, g.part("towerBase"), material, towers)
	var far: Array[Mesh] = [g.part("chairLod"), g.part("cabinLod"), LiftMeshes.tow_box()]
	var head_names := ["towerHeadChair", "towerHeadGondola", "towerHeadTbar"]
	for kind in 3:
		_far.append(Pool.new(self, far[kind], material, counts[kind]))
		_far[kind].count = counts[kind]
		_heads.append(_add(_still, g.part(head_names[kind]), material, heads[kind]))
	# Glava vučnice je mala pa joj daleka inačica ne treba.
	for kind in 2:
		_heads_far.append(_add(_still, g.part(head_names[kind] + "Lod"), material, heads[kind]))
	_heads_far.append(_heads[2])
	for v in _views:
		v.far_pool = _far[v.line.kind]

	_cable_material = ShaderMaterial.new()
	_cable_material.shader = preload("res://scripts/lifts/lift_cable.gdshader")
	_cable_material.render_priority = 1
	var cables := MeshInstance3D.new()
	cables.mesh = LiftMeshes.cables(lifts)
	cables.material_override = _cable_material
	cables.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(cables)

	for lift: Dictionary in lifts:
		for t: Dictionary in lift["towers"]:
			_sources.append(Vector3(t["x"], float(t["y"]) + float(t["height"]), t["z"]))
		for s: Dictionary in [lift["bottomStation"], lift["topStation"]]:
			_sources.append(Vector3(s["x"], float(s["y"]) + 3.0, s["z"]))


func _add(into: Array[Pool], mesh: Mesh, material: Material, capacity: int, tinted := false) -> Pool:
	var p := Pool.new(self, mesh, material, capacity, tinted)
	into.append(p)
	return p


## `focus` je mjesto s kojeg se gleda (kamera); prema njemu se biraju detalji.
func update(dt: float, focus: Vector3) -> void:
	for v in _views:
		v.line.update(dt)
	_rider.update(dt)
	_refresh_towers(focus)
	for p in _moving:
		p.begin()
	_frame += 1
	for v in _views:
		_spin_wheels(dt, v, focus)
		_draw_line(v, focus)
	for p in _moving:
		p.end()
	for p in _far:
		p.end()
	_lamp_far.end()


# ---------------------------------------------------------------- ukrcaj

func _closest(pos: Vector3) -> LineView:
	var best: LineView = null
	_prompt.distance = INF
	for v in _views:
		var d := LiftKinematics.boarding_distance(v.line.data, pos)
		if d < _prompt.distance:
			_prompt.distance = d
			_prompt.lift = v.line.data
			best = v
	return best


## Lift čiji je ulaz nadohvat, ako je igrač dovoljno spor; inače null. Vraćeni objekt vrijedi do idućeg poziva.
func prompt(pos: Vector3, speed: float) -> Prompt:
	if _rider.active or speed > PROMPT_SPEED:
		return null
	_closest(pos)
	return _prompt if _prompt.distance < PROMPT_RANGE else null


func request_board(state: SkierState) -> bool:
	if _rider.active or state.mode != SkierState.Mode.SKI or state.speed > PROMPT_SPEED:
		return false
	var v := _closest(state.pos)
	if v == null or _prompt.distance > PROMPT_RANGE:
		return false
	_armed = false
	return _rider.begin(v.line, state.pos, state.heading, state.speed)


## Ukrcaj bez tipke kad igrač polako uđe na samu crtu; zvati svaki okvir.
func auto_board(state: SkierState) -> bool:
	if _rider.active or state.speed > PROMPT_SPEED or _closest(state.pos) == null:
		return false
	if _prompt.distance > AUTO_REARM:
		_armed = true
	if not _armed or _prompt.distance > PROMPT_RANGE or state.speed > AUTO_SPEED:
		return false
	var b: Dictionary = _prompt.lift["board"]
	if Vector2(float(b["x"]) - state.pos.x, float(b["z"]) - state.pos.z).length() > AUTO_RANGE:
		return false
	return request_board(state)


## Odmah na vrh, iz bilo koje faze.
func skip() -> void:
	_rider.skip()


## Prekid bez izlaska; igrača postavlja onaj tko prekida, a `ride.feet` pokazuje sigurno mjesto.
func cancel() -> void:
	_rider.cancel()


## Mjesto nastavka vožnje, točno jednom nakon završene ili preskočene vožnje; inače null.
func take_exit() -> LiftKinematics.ExitPose:
	return _rider.take_exit()


## Udaljenost do najbližeg stupa ili postaje.
func nearest_distance(pos: Vector3) -> float:
	var best := INF
	for p in _sources:
		best = minf(best, p.distance_squared_to(pos))
	return sqrt(best)


func set_night(on: bool) -> void:
	_night = on
	_glass_material.albedo_color = NIGHT_GLASS if on else DAY_GLASS
	_glass_material.emission_enabled = on
	_lamp_far.count = _views.reduce(func(n: int, v: LineView) -> int: return n + (v.line.count if v.line.kind == LiftKinematics.Kind.GONDOLA else 0), 0) if on else 0
	# Svi se nosači odmah iznova crtaju, da daleki ne čekaju svoj red bez svjetla.
	for v in _views:
		v.range_of.fill(0)


## Boja i gustoća (1/m) izmaglice za užad; ostali dijelovi koriste zadani materijal.
func set_haze(color: Color, density: float) -> void:
	_cable_material.set_shader_parameter("haze_color", color)
	_cable_material.set_shader_parameter("haze_density", density)


## Pozivi crtanja (x) i trokuti (y) zadnjeg okvira.
func cost() -> Vector2i:
	var out := Vector2i(1, 0)
	for lift: Dictionary in _m.data["lifts"]:
		out.y += (lift["loop"] as Array).size() * 2
	var lamps: Array[Pool] = [_lamp_far]
	for group: Array[Pool] in [_moving, _still, _far, lamps]:
		for p in group:
			if p.count > 0:
				out += Vector2i(1, p.count * p.triangles)
	return out


# ---------------------------------------------------------------- prikaz

## Stupovi miruju, pa se razina detalja bira samo kad se promatrač osjetno pomakne.
func _refresh_towers(focus: Vector3) -> void:
	if _last_focus.distance_squared_to(focus) < 64.0:
		return
	_last_focus = focus
	for p in _still:
		p.begin()
	for v in _views:
		var kind := v.line.kind
		for t: Dictionary in v.line.data["towers"]:
			var ground := Vector3(t["x"], t["y"], t["z"])
			var top := ground + Vector3(0.0, t["height"], 0.0)
			var d := top.distance_to(focus)
			if d > _far_limit:
				continue
			var b := Basis(Vector3.UP, t["heading"])
			_tubes.push(Basis(b.x, b.y * (float(t["height"]) - TUBE_CUT[kind]), b.z), ground)
			if d < _towers:
				_heads[kind].push(b, top)
				_bases.push(b, ground)
			else:
				_heads_far[kind].push(b, top)
	for p in _still:
		p.end()


func _spin_wheels(dt: float, v: LineView, focus: Vector3) -> void:
	var r: float = v.line.data["bullwheelRadius"]
	v.wheel_angle = fposmod(v.wheel_angle + dt * v.line.line_speed / r, TAU)
	for at in v.wheels:
		if at.distance_to(focus) < _riders * 2.0:
			# Uže s vanjske strane ide uz planinu; vrata su s iste strane, pa ona daju smjer vrtnje.
			_wheels.push(Basis(Vector3.UP, v.wheel_angle * v.side) * Basis.from_scale(Vector3(r, 1.0, r)), at)


## Većina nosača je daleko: za njih se položaj samo čita iz putanje po vremenu, bez poziva funkcija kinematike.
func _draw_line(v: LineView, focus: Vector3) -> void:
	var line := v.line
	var track := v.track
	var per_step := 1.0 / v.track_step
	var last := v.track_last - 1
	var far := v.far_pool
	var fx := focus.x
	var fy := focus.y
	var fz := focus.z
	var mine := _rider.carrier if _rider.line == line else -1
	var ranges := v.range_of
	var near2 := _near * _near
	var riders2 := _riders * _riders
	var far2 := _far_limit * _far_limit
	for i in line.count:
		# Dalek nosač do idućeg čitanja ne stigne prići, pa se preskače prije ikakvog računa.
		if ranges[i] == 2 and (i + _frame) % 3 != 0 and i != mine:
			continue
		var phase := line.time + i * line.headway
		if phase >= line.period:
			phase -= line.period
		var u := phase * per_step
		var j := mini(int(u), last)
		var f := u - j
		var g := 1.0 - f
		var o := j * 5
		var x := track[o] * g + track[o + 5] * f
		var z := track[o + 2] * g + track[o + 7] * f
		var y := track[o + 1] * g + track[o + 6] * f
		var d2 := (x - fx) * (x - fx) + (y - fy) * (y - fy) + (z - fz) * (z - fz)
		if d2 < near2 or i == mine:
			if ranges[i] != 1:
				ranges[i] = 1
				_hide_far(v, i)
			_draw_near(v, i, true, phase)
			continue
		if d2 < riders2:
			_draw_near(v, i, false, phase)
		ranges[i] = 2 if d2 > LAZY * LAZY else 0
		if d2 > far2:
			_hide_far(v, i)
			continue
		var sin_h := track[o + 3] * g + track[o + 8] * f
		var cos_h := track[o + 4] * g + track[o + 9] * f
		if line.kind == LiftKinematics.Kind.GONDOLA and v.side < 0.0:
			sin_h = -sin_h
			cos_h = -cos_h
		far.put_upright(v.first + i, sin_h, cos_h, x, y, z)
		if _night and line.kind == LiftKinematics.Kind.GONDOLA:
			# Daleka kabina ima neprozirne prozore, pa noću svijetli cijeli njihov pojas.
			_lamp_far.put(v.first + i, Basis(Vector3(cos_h * 1.76, 0.0, -sin_h * 1.76), Vector3(0.0, 9.0, 0.0), Vector3(sin_h * 1.94, 0.0, cos_h * 1.94)),
					Vector3(x, y + 1.8 * 9.0 - 2.32, z))


func _hide_far(v: LineView, i: int) -> void:
	v.far_pool.hide(v.first + i)
	if v.line.kind == LiftKinematics.Kind.GONDOLA:
		_lamp_far.hide(v.first + i)


## Nosač s putnicima; `full` crta i puni model.
func _draw_near(v: LineView, i: int, full: bool, phase: float) -> void:
	var line := v.line
	var c := _pose
	var mine := _rider.line == line and _rider.carrier == i
	var until := line.period - phase
	var lap := line.lap_of(i) + (1 if until < NPC_APPROACH else 0)
	var mask := 0 if mine else v.riders(i, lap)
	var approaching := until < NPC_APPROACH
	# Prazan ili već iskrcan nosač nema putnika.
	if not approaching and phase - line.unload_time > NPC_LEAVE:
		mask = 0
	if not full and mask == 0:
		return
	line.carrier(i, c)
	var body := Basis.from_euler(Vector3(c.swing, c.heading, c.roll), EULER_ORDER_YXZ)
	var at := Vector3(c.x, c.y, c.z)
	if full:
		match line.kind:
			LiftKinematics.Kind.CHAIR:
				_chair.push(body, at)
				var bar := line.bar(i, _rider.aboard > 0.0 if mine else mask != 0)
				_bar.push(body * Basis(Vector3.RIGHT, BAR_OPEN_ANGLE * (1.0 - bar)), at + body * BAR_PIVOT)
			LiftKinematics.Kind.GONDOLA:
				# Vrata su modelirana desno; kad je peron lijevo, okrene se cijela kabina.
				var shell := body if v.side > 0.0 else Basis(-body.x, body.y, -body.z)
				_draw_cabin(shell, at, line.door(i) * DOOR_TRAVEL)
			LiftKinematics.Kind.TBAR:
				_draw_tow(line, body, at, mine and _rider.aboard > 0.0, phase, mask)
	if mask != 0:
		_draw_riders(v, i, mask, phase, until, body, at)


func _draw_cabin(b: Basis, at: Vector3, open: float) -> void:
	_cabin.push(b, at)
	_glass.push(b, at)
	_door_l.push(b, at - b.z * open)
	_door_r.push(b, at + b.z * open)
	_door_glass.push(b, at - b.z * open)
	_door_glass.push(b, at + b.z * (open + DOOR_GLASS_GAP))
	if _night:
		_lamp.push(b, at)


## Zaostatak vučenog skijaša za hvataljkom u ustaljenoj vožnji i pri polasku.
static func _tow_trail(line: LiftKinematics.LiftLine, phase: float) -> float:
	return LiftKinematics.TOW_START + line.line_speed * LiftKinematics.TOW_LAG * (1.0 - exp(-phase / LiftKinematics.TOW_LAG))


## Sidro slobodno visi pod kućištem, a kad vuče, napeto je između užeta i bedara skijaša.
func _draw_tow(line: LiftKinematics.LiftLine, body: Basis, at: Vector3, mine: bool, phase: float, mask: int) -> void:
	_grip.push(body, at)
	var box := at - body.y * TBAR_BOX
	var use := 0.0
	var trail := LiftKinematics.TOW_START
	if mine:
		use = _rider.aboard
		trail = _rider.trail
	elif mask != 0:
		trail = _tow_trail(line, phase)
		var released := phase - line.unload_time
		use = 1.0 - LiftKinematics.smooth(released / 1.4) if released > 0.0 else LiftKinematics.smooth(phase / 0.5)
	# Donji kraj šipke, kod bedara skijaša.
	var hand := box - Vector3(0.0, TBAR_HANG + STICK, 0.0)
	if use > 0.0:
		line.table.sample(_pose.s - trail - 0.16, _rope)
		hand = hand.lerp(Vector3(_rope.x, _m.height(_rope.x, _rope.z) + 0.78, _rope.z), use)
	var pull := box - hand
	var reach := maxf(0.01, pull.length())
	pull /= reach
	var b := Basis(Quaternion(Vector3.UP, pull)) * Basis(Vector3.UP, _pose.heading)
	var top := hand + pull * STICK
	_anchor.push(b, top)
	_cord.push(Basis(b.x, b.y * maxf(0.02, reach - STICK), b.z), top)


func _draw_riders(v: LineView, i: int, mask: int, phase: float, until: float, body: Basis, at: Vector3) -> void:
	var line := v.line
	var approaching := until < NPC_APPROACH
	var since := phase - line.unload_time
	var suits := v.suits[i]
	for k in line.places:
		if mask & (1 << k) == 0:
			continue
		var suit := SUITS[(suits >> (k * 4)) & 15]
		var right := line.seat_offset(k)
		if line.kind == LiftKinematics.Kind.GONDOLA:
			# Dvije klupe okrenute jedna prema drugoj.
			if not approaching and since < 0.0:
				var back := 1.0 if k % 2 == 0 else -1.0
				var seat := Vector3(((k >> 1) - 1.5) * 0.4, 0.5 - line.geometry.drop, 0.72 * back)
				_seated.push_tinted(Basis(body.x * back, body.y, body.z * back), at + body * seat, suit)
		elif approaching:
			_draw_approach(line, v.side, right, until, suit)
		elif since > 0.0:
			_draw_leaving(line, right, since, suit)
		elif line.kind == LiftKinematics.Kind.CHAIR:
			_seated.push_tinted(body, at + body * Vector3(right, -line.geometry.drop, 0.0), suit)
		else:
			line.table.sample(_pose.s - _tow_trail(line, phase), _rope)
			var h := _rope.heading
			_draw_standing(_rope.x + cos(h) * right, _rope.z - sin(h) * right, h, 1.0, suit)


## Skijaši iz reda kližu na crtu; put je funkcija vremena do sjedala, pa ne treba pamtiti stanje.
func _draw_approach(line: LiftKinematics.LiftLine, side: float, right: float, until: float, suit: Color) -> void:
	var q: Dictionary = line.data["queue"]
	var qh: float = q["heading"]
	line.table.sample(0.0, _rope)
	var h := _rope.heading
	var mx := _rope.x + cos(h) * right
	var mz := _rope.z - sin(h) * right
	# Vlastita traka uz red, da ne prolaze kroz igrača koji ondje čeka.
	var lane := right * 1.3 + side * 2.6
	var sx: float = q["x"] + cos(qh) * lane + sin(qh) * 1.5
	var sz: float = q["z"] - sin(qh) * lane + cos(qh) * 1.5
	var w := LiftKinematics.smooth((NPC_APPROACH - until) / (NPC_APPROACH - 1.0))
	var course := atan2(sx - mx, sz - mz)
	var heading := course + LiftKinematics.angle_delta(course, h) * LiftKinematics.smooth((w - 0.6) / 0.4)
	_draw_standing(lerpf(sx, mx, w), lerpf(sz, mz, w), heading, LiftKinematics.smooth((NPC_APPROACH - until) / 0.5), suit)


func _draw_leaving(line: LiftKinematics.LiftLine, right: float, since: float, suit: Color) -> void:
	var e: Dictionary = line.data["exit"]
	var ex: float = e["x"]
	var ez: float = e["z"]
	var eh: float = e["heading"]
	line.table.sample(line.unload_at, _rope)
	var h := _rope.heading
	var sx := _rope.x + cos(h) * right
	var sz := _rope.z - sin(h) * right
	var dist := sqrt((ex - sx) * (ex - sx) + (ez - sz) * (ez - sz))
	var reach := dist / NPC_SPEED
	if since < reach:
		# Kvadratna Bézierova krivulja: iz smjera užeta u smjer izlaza.
		var t := since / reach
		var a := (1.0 - t) * (1.0 - t)
		var b := 2.0 * t * (1.0 - t)
		var c := t * t
		_draw_standing(a * sx + b * (sx - sin(h) * dist * 0.45) + c * ex, a * sz + b * (sz - cos(h) * dist * 0.45) + c * ez,
				h + LiftKinematics.angle_delta(h, eh) * LiftKinematics.smooth(t), 1.0, suit)
		return
	var run := (since - reach) * NPC_SPEED
	_draw_standing(ex - sin(eh) * run, ez - cos(eh) * run, eh, 1.0 - LiftKinematics.smooth((since - NPC_LEAVE + 0.6) / 0.6), suit)


func _draw_standing(x: float, z: float, heading: float, size: float, suit: Color) -> void:
	if size > 0.01:
		_standing.push_tinted(Basis(Vector3.UP, heading).scaled(Vector3(size, size, size)), Vector3(x, _m.height(x, z), z), suit)
