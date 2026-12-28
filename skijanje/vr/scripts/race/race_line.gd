class_name RaceLine
extends RefCounted
## Putanja kao gusta lomljena crta s duljinom luka i predznačenom zakrivljenošću (+ zavoj udesno).
## Nakon izgradnje se ne mijenja, pa je smije dijeliti više skijaša i niti.

## Rješavanje jedne trkaće putanje traje oko sekunde, pa se putanje protivnika pripremaju unaprijed (bake_lines.gd).
const BAKED := "res://podaci/putanje.bin"

var count := 0
var length := 0.0
var x := PackedFloat64Array()
var z := PackedFloat64Array()
var s := PackedFloat64Array()
var curve := PackedFloat64Array()

static var _lines := {}
static var _baked := {}
static var _baked_loaded := false
static var _lock := Mutex.new()


func _init(px: PackedFloat64Array, pz: PackedFloat64Array) -> void:
	x = px
	z = pz
	count = x.size()
	s.resize(count)
	curve.resize(count)
	for i in range(1, count):
		s[i] = s[i - 1] + sqrt((x[i] - x[i - 1]) * (x[i] - x[i - 1]) + (z[i] - z[i - 1]) * (z[i] - z[i - 1]))
	length = s[count - 1]
	for i in range(1, count - 1):
		curve[i] = -SkierSim.wrap_angle(heading(i) - heading(i - 1)) / maxf(0.1, (s[i + 1] - s[i - 1]) / 2.0)


## Indeks odsječka koji sadrži duljinu v, tražen od zadnjeg poznatog.
func index(v: float, hint: int) -> int:
	var i := clampi(hint, 0, count - 2)
	while i < count - 2 and s[i + 1] < v:
		i += 1
	while i > 0 and s[i] > v:
		i -= 1
	return i


## Duljina luka najbliže točke; traži se u prozoru oko zadnje da se ne preskoči na drugi dio staze.
func project(px: float, pz: float, near: float, hint: int) -> float:
	var i := index(maxf(0.0, near - 15.0), hint)
	var last := count - 1
	var stop := near + 40.0
	var best := INF
	var best_s := near
	var ax := x[i]
	var az := z[i]
	while i < last and s[i] < stop:
		var bx := x[i + 1]
		var bz := z[i + 1]
		var ex := bx - ax
		var ez := bz - az
		var t := clampf(((px - ax) * ex + (pz - az) * ez) / maxf(1e-9, ex * ex + ez * ez), 0.0, 1.0)
		var dx := px - ax - t * ex
		var dz := pz - az - t * ez
		var d := dx * dx + dz * dz
		if d < best:
			best = d
			best_s = s[i] + t * (s[i + 1] - s[i])
		ax = bx
		az = bz
		i += 1
	return best_s


## Točka na duljini v u odsječku i, kao (x, z).
func point(v: float, i: int) -> Vector2:
	var span := s[i + 1] - s[i]
	var t := clampf((v - s[i]) / span, 0.0, 1.0) if span > 0.0 else 0.0
	return Vector2(x[i] + t * (x[i + 1] - x[i]), z[i] + t * (z[i + 1] - z[i]))


## Smjer (yaw) odsječka i.
func heading(i: int) -> float:
	var k := clampi(i, 0, count - 2)
	return atan2(-(x[k + 1] - x[k]), -(z[k + 1] - z[k]))


## Trkaća putanja: najglađa krivulja (najmanji zbroj kvadrata promjene smjera) koja kroz svaka vrata prolazi između
## motki, na razmaku `clearance` od unutarnje. Točke na vratima smiju kliziti po spojnici motki, pa rješavač sam nađe
## mjesto s najblažim zavojem.
static func racing(race: Dictionary, lane_x: float, lane_z: float, clearance: float, runout: float) -> RaceLine:
	var key := "%s/%d/%d/%d/%d" % [race["id"], roundi(lane_x * 100.0), roundi(lane_z * 100.0), roundi(clearance * 1000.0), roundi(runout)]
	var way := _waypoints(race, lane_x, lane_z, clearance, runout)
	_lock.lock()
	if not _baked_loaded:
		_baked_loaded = true
		if FileAccess.file_exists(BAKED):
			_baked = bytes_to_var(FileAccess.get_file_as_bytes(BAKED))
	var known: RaceLine = _lines.get(key)
	var entry: Array = _baked.get(key, [])
	_lock.unlock()
	if known != null:
		return known
	# Pripremljena putanja vrijedi samo dok vrata stoje gdje su stajala pri pripremi.
	if entry.is_empty() or not _same(entry[0], way):
		entry = _solve(race, way, clearance)
		entry.push_front(way)
	var line := RaceLine.new(entry[1], entry[2])
	_lock.lock()
	_lines[key] = line
	_baked[key] = entry
	_lock.unlock()
	return line


static func save_baked() -> void:
	var f := FileAccess.open(BAKED, FileAccess.WRITE)
	f.store_buffer(var_to_bytes(_baked))


static func baked_count() -> int:
	return _baked.size()


static func _same(a: PackedFloat64Array, b: PackedFloat64Array) -> bool:
	if a.size() != b.size():
		return false
	for i in a.size():
		if absf(a[i] - b[i]) > 1e-3:
			return false
	return true


## Start, mjesto prolaska kroz svaka vrata, cilj i kraj izlaza; x, z naizmjence.
static func _waypoints(race: Dictionary, lane_x: float, lane_z: float, clearance: float, runout: float) -> PackedFloat64Array:
	var out := PackedFloat64Array([lane_x, lane_z])
	for g: Dictionary in race["gates"]:
		var width: float = g["width"]
		var h: float = g["heading"]
		# Unutarnja je motka na strani zavoja.
		var side := float(g["turn"]) * width * (0.5 - clampf(clearance / width, 0.05, 0.5))
		out.append(float(g["x"]) + cos(h) * side)
		out.append(float(g["z"]) - sin(h) * side)
	var f: Dictionary = race["finish"]
	var fx: float = f["x"]
	var fz: float = f["z"]
	var fh: float = f["heading"]
	out.append_array([fx, fz, fx - sin(fh) * runout, fz - cos(fh) * runout])
	return out


static func _solve(race: Dictionary, way: PackedFloat64Array, clearance: float) -> Array:
	var kind: String = race["kind"]
	var gates: Array = race["gates"]
	var spacing := 1.2 if kind == "slalom" else (2.0 if kind == "giant" else 3.5)
	var ax := PackedFloat64Array()
	var az := PackedFloat64Array()
	var gate_of := PackedInt32Array()
	@warning_ignore("integer_division")
	var legs := way.size() / 2 - 1
	var finish_at := 0
	for k in legs:
		var x0 := way[k * 2]
		var z0 := way[k * 2 + 1]
		var dx := way[k * 2 + 2] - x0
		var dz := way[k * 2 + 3] - z0
		var steps := maxi(2, roundi(sqrt(dx * dx + dz * dz) / spacing))
		if k == gates.size() + 1:
			finish_at = ax.size()
		for i in steps:
			# Početna krivulja već ima zaobljene prijelaze, pa rješavač brže dođe do rješenja.
			var t := float(i) / steps
			var along := t if kind == "downhill" else t * 0.4 + t * t * (3.0 - 2.0 * t) * 0.6
			ax.append(x0 + dx * along)
			az.append(z0 + dz * along)
			gate_of.append(k - 1 if i == 0 and k > 0 and k <= gates.size() else -1)
	ax.append(way[legs * 2])
	az.append(way[legs * 2 + 1])
	gate_of.append(-1)

	var gate := PackedFloat64Array()
	for g: Dictionary in gates:
		var h: float = g["heading"]
		var width: float = g["width"]
		var turn: float = g["turn"]
		# Dopušten bočni pomak od sredine vrata, + prema unutarnjoj motki.
		var most := width / 2.0 - clearance
		var least := width / 2.0 - maxf(clearance, width - maxf(0.8, clearance))
		gate.append_array([g["x"], g["z"], cos(h) * turn, -sin(h) * turn, least, most])

	var n := ax.size()
	for it in 900:
		for i in range(2, n - 1):
			if i == finish_at:
				continue
			var inner := i + 2 < n
			var nx := (4.0 * (ax[i - 1] + ax[i + 1]) - ax[i - 2] - (ax[i + 2] if inner else 2.0 * ax[n - 1] - ax[i])) / 6.0
			var nz := (4.0 * (az[i - 1] + az[i + 1]) - az[i - 2] - (az[i + 2] if inner else 2.0 * az[n - 1] - az[i])) / 6.0
			if gate_of[i] >= 0:
				var o := gate_of[i] * 6
				var off := clampf((nx - gate[o]) * gate[o + 2] + (nz - gate[o + 1]) * gate[o + 3], gate[o + 4], gate[o + 5])
				nx = gate[o] + gate[o + 2] * off
				nz = gate[o + 1] + gate[o + 3] * off
			ax[i] = nx
			az[i] = nz
	return [ax, az]


## Os staze kao putanja s razmakom točaka oko 4 m, zaglađena da skijaš ne slijedi lomove uzorkovanja.
static func piste(data: Dictionary) -> RaceLine:
	var px := PackedFloat64Array()
	var pz := PackedFloat64Array()
	for p: Array in data["line"]:
		px.append(p[0])
		pz.append(p[1])
	var src := RaceLine.new(px, pz)
	var n := maxi(4, roundi(src.length / 4.0))
	var ax := PackedFloat64Array()
	var az := PackedFloat64Array()
	var k := 0
	for i in n + 1:
		var v := src.length * i / n
		k = src.index(v, k)
		var p := src.point(v, k)
		ax.append(p.x)
		az.append(p.y)
	for it in 12:
		for i in range(1, n):
			ax[i] = (ax[i - 1] + 2.0 * ax[i] + ax[i + 1]) / 4.0
			az[i] = (az[i - 1] + 2.0 * az[i] + az[i + 1]) / 4.0
	return RaceLine.new(ax, az)
