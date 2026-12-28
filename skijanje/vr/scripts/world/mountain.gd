class_name Mountain
extends RefCounted
## Planina: visina, normala, podloga, prepreke i najbliža staza. Prijenos `web/src/world`, uz podatke koje je
## `tools/vr_podaci.py` unaprijed raspakirao i razvrstao, pa pri pokretanju nema petlji nad mrežama.
##
## Učitani objekt se više ne mijenja, zato ga smije stvoriti radna nit i čitati više njih.

enum ObstacleKind { TREE, ROCK, PROP, TOWER }

## Najviše prepreka i odsječaka mreže koje jedan upit upisuje u polje pozivatelja.
const MAX_NEAR := 48
## x, y, z, polumjer, visina, vrsta.
const OBSTACLE_STRIDE := 6
## Najveći polumjer upita `nets_near`; toliko su proširene ćelije u vr_podaci.py.
const NET_REACH := 6.0
## Širina kosog ruba skakaonice (m).
const SHOULDER := 0.4

const FLAG_CELL := 24.0
const FLAG_MOGUL := 1
const FLAG_KICKER := 2
const SEG := 10


class PisteHit:
	extends RefCounted
	## Indeks u `data.pistes`, -1 kad staze nema.
	var index := -1
	## 0..1 od vrha.
	var t := 0.0
	var lateral := 0.0
	## Metri do ruba staze; 0 na stazi.
	var distance := INF


## Sadržaj planina.json (ključevi kao u mountain-types.ts). Čita se pri pokretanju, ne u svakom okviru.
var data := {}
var size := 3072.0

## Kontrolne točke B-splinea i ravnine maski; dostupne prikazu, ne mijenjati.
var heights := PackedFloat32Array()
## sdf, ice, rock, forest jedna za drugom, svaka `nodes * nodes` bajtova.
var masks := PackedByteArray()
## int16 LE, cm.
var lateral := PackedByteArray()
var nodes := 1025

var _inv := 1.0 / 3.0
var _half := 1536.0
var _last := 1024.0 - 1e-6
var _plane := 0

## Oznake ćelija koje dotiču grbe ili skakaonice: gotovo svi upiti njima preskoče račun oblika.
var _flags := PackedByteArray()
var _flag_cells := 0
## x, z, rx, rz, cos rot, sin rot, amp, 2π/λ, kvadrat većeg polumjera.
var _moguls := PackedFloat64Array()
## x, z, cos, sin, length, polovica širine, height, kvadrat dosega.
var _kickers := PackedFloat64Array()

var _ob_cells := 0
var _ob_cell := 24.0
var _ob_reach := 0.0
var _ob_start := PackedInt32Array()
var _ob := PackedFloat32Array()

var _net_cells := 0
var _net_cell := 24.0
var _net_start := PackedInt32Array()
var _net := PackedFloat32Array()

var _piste_cells := 0
var _piste_cell := 48.0
var _piste_start := PackedInt32Array()
var _piste_list := PackedInt32Array()
## x0, z0, w0, dx, dz, dw, 1/L², t0, dt, staza po dionici.
var _seg := PackedFloat32Array()


## Vraća null ako podaci nedostaju ili ne odgovaraju planina.json.
static func load_from(dir := "res://podaci") -> Mountain:
	var m := Mountain.new()
	return m if m._load(dir) else null


static func read_json(path: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if parsed is Dictionary:
		return parsed
	push_error("Neispravan ili nedostupan JSON: " + path)
	return {}


func _load(dir: String) -> bool:
	data = read_json(dir + "/planina.json")
	if data.is_empty():
		return false
	# Medalje su u zasebnoj datoteci jer se ugađaju mjerenjem vožnji.
	var medals := read_json(dir + "/medalje.json")
	for race: Dictionary in data["races"]:
		race["medals"] = medals.get(race["id"], race["medals"])
	size = data["size"]
	nodes = int(data["cells"]) + 1
	_inv = float(data["cells"]) / size
	_half = size * 0.5
	_last = float(data["cells"]) - 1e-6
	_plane = nodes * nodes
	heights = FileAccess.get_file_as_bytes(dir + "/visine.bin").to_float32_array()
	masks = FileAccess.get_file_as_bytes(dir + "/maske.bin")
	lateral = FileAccess.get_file_as_bytes(dir + "/bocno.bin")
	if heights.size() != _plane or masks.size() != _plane * 4 or lateral.size() != _plane * 2:
		push_error("Podaci planine nisu potpuni; pokrenite tools/vr_podaci.py")
		return false
	return _load_obstacles(dir) and _load_nets(dir) and _load_pistes(dir) and _build_shapes()


func _load_obstacles(dir: String) -> bool:
	var b := FileAccess.get_file_as_bytes(dir + "/prepreke.bin")
	if b.size() < 20:
		push_error("Nedostaje prepreke.bin")
		return false
	_ob_cells = b.decode_s32(0)
	_ob_cell = b.decode_s32(4)
	_ob_reach = b.decode_float(16)
	var at := 20 + (_ob_cells * _ob_cells + 1) * 4
	_ob_start = b.slice(20, at).to_int32_array()
	_ob = b.slice(at).to_float32_array()
	return _ob.size() == b.decode_s32(8) * OBSTACLE_STRIDE


func _load_nets(dir: String) -> bool:
	var b := FileAccess.get_file_as_bytes(dir + "/mreze.bin")
	if b.size() < 16:
		push_error("Nedostaje mreze.bin")
		return false
	_net_cells = b.decode_s32(0)
	_net_cell = b.decode_s32(4)
	var at := 16 + (_net_cells * _net_cells + 1) * 4
	_net_start = b.slice(16, at).to_int32_array()
	_net = b.slice(at).to_float32_array()
	return _net.size() == b.decode_s32(8) * 4


func _load_pistes(dir: String) -> bool:
	var b := FileAccess.get_file_as_bytes(dir + "/staze.bin")
	if b.size() < 16:
		push_error("Nedostaje staze.bin")
		return false
	_piste_cells = b.decode_s32(0)
	_piste_cell = b.decode_s32(4)
	var at := 16 + (_piste_cells * _piste_cells + 1) * 4
	var end := at + b.decode_s32(12) * 4
	_piste_start = b.slice(16, at).to_int32_array()
	_piste_list = b.slice(at, end).to_int32_array()
	_seg = b.slice(end).to_float32_array()
	return _seg.size() == b.decode_s32(8) * SEG


func _build_shapes() -> bool:
	_flag_cells = ceili(size / FLAG_CELL)
	_flags.resize(_flag_cells * _flag_cells)
	for m: Dictionary in data["moguls"]:
		var x: float = m["x"]
		var z: float = m["z"]
		var rot: float = m["rot"]
		var r := maxf(m["rx"], m["rz"])
		_moguls.append_array([x, z, m["rx"], m["rz"], cos(rot), sin(rot), m["amp"], TAU / float(m["wavelength"]), r * r])
		_mark(x, z, r, FLAG_MOGUL)
	for k: Dictionary in data["kickers"]:
		var x: float = k["x"]
		var z: float = k["z"]
		var yaw: float = k["heading"]
		var length: float = k["length"]
		var width: float = k["width"]
		var r2 := length * length + width * width
		_kickers.append_array([x, z, cos(yaw), sin(yaw), length, width * 0.5, k["height"], r2])
		_mark(x, z, sqrt(r2), FLAG_KICKER)
	return true


func _mark(x: float, z: float, r: float, flag: int) -> void:
	for j in range(_axis(z - r), _axis(z + r) + 1):
		for i in range(_axis(x - r), _axis(x + r) + 1):
			_flags[j * _flag_cells + i] |= flag


func _axis(v: float) -> int:
	return clampi(floori((v + _half) / FLAG_CELL), 0, _flag_cells - 1)


# ---------------------------------------------------------------- visina


## Visina snijega: B-spline + grbe + skakaonice.
func height(x: float, z: float) -> float:
	var h := _spline(x, z)
	var f := _flags[_axis(z) * _flag_cells + _axis(x)]
	if f != 0:
		if f & FLAG_MOGUL:
			h += _mogul(x, z).y
		if f & FLAG_KICKER:
			h += _kicker(x, z).y
	return h


## Visina bez skakaonica; ovo crta mreža terena.
func terrain_height(x: float, z: float) -> float:
	var h := _spline(x, z)
	if _flags[_axis(z) * _flag_cells + _axis(x)] & FLAG_MOGUL:
		h += _mogul(x, z).y
	return h


func normal(x: float, z: float) -> Vector3:
	var p := probe(x, z)
	var l := 1.0 / sqrt(p.x * p.x + p.z * p.z + 1.0)
	return Vector3(-p.x * l, l, -p.z * l)


## Nagib i visina jednim čitanjem kontrolnih točaka: (∂h/∂x, h, ∂h/∂z).
func probe(x: float, z: float) -> Vector3:
	var u := clampf((x + _half) * _inv, 0.0, _last)
	var v := clampf((z + _half) * _inv, 0.0, _last)
	var i := int(u)
	var j := int(v)
	u -= i
	v -= j
	var u2 := u * u
	var u3 := u2 * u
	var v2 := v * v
	var v3 := v2 * v
	var a := (1.0 - 3.0 * u + 3.0 * u2 - u3) / 6.0
	var b := (3.0 * u3 - 6.0 * u2 + 4.0) / 6.0
	var c := (3.0 * (u + u2 - u3) + 1.0) / 6.0
	var d := u3 / 6.0
	var da := -(1.0 - 2.0 * u + u2) * 0.5
	var db := (3.0 * u2 - 4.0 * u) * 0.5
	var dc := (1.0 + 2.0 * u - 3.0 * u2) * 0.5
	var dd := u2 * 0.5
	var n := nodes
	# Izvan karte vrijedi rubna točka; pomaci su nula samo na rubu.
	var il := -1 if i > 0 else 0
	var ir := 2 if i + 2 < n else 1
	var k := j * n + i
	var h0 := heights[k + il]
	var h1 := heights[k]
	var h2 := heights[k + 1]
	var h3 := heights[k + ir]
	var r1 := h0 * a + h1 * b + h2 * c + h3 * d
	var s1 := h0 * da + h1 * db + h2 * dc + h3 * dd
	var q := k - n if j > 0 else k
	h0 = heights[q + il]
	h1 = heights[q]
	h2 = heights[q + 1]
	h3 = heights[q + ir]
	var r0 := h0 * a + h1 * b + h2 * c + h3 * d
	var s0 := h0 * da + h1 * db + h2 * dc + h3 * dd
	q = k + n
	h0 = heights[q + il]
	h1 = heights[q]
	h2 = heights[q + 1]
	h3 = heights[q + ir]
	var r2 := h0 * a + h1 * b + h2 * c + h3 * d
	var s2 := h0 * da + h1 * db + h2 * dc + h3 * dd
	if j + 2 < n:
		q += n
	h0 = heights[q + il]
	h1 = heights[q]
	h2 = heights[q + 1]
	h3 = heights[q + ir]
	var r3 := h0 * a + h1 * b + h2 * c + h3 * d
	var s3 := h0 * da + h1 * db + h2 * dc + h3 * dd
	a = (1.0 - 3.0 * v + 3.0 * v2 - v3) / 6.0
	b = (3.0 * v3 - 6.0 * v2 + 4.0) / 6.0
	c = (3.0 * (v + v2 - v3) + 1.0) / 6.0
	d = v3 / 6.0
	var out := Vector3(
			(s0 * a + s1 * b + s2 * c + s3 * d) * _inv,
			r0 * a + r1 * b + r2 * c + r3 * d,
			(r1 * (3.0 * v2 - 4.0 * v) + r2 * (1.0 + 2.0 * v - 3.0 * v2) + r3 * v2 - r0 * (1.0 - 2.0 * v + v2)) * 0.5 * _inv)
	var f := _flags[_axis(z) * _flag_cells + _axis(x)]
	if f != 0:
		if f & FLAG_MOGUL:
			out += _mogul(x, z)
		if f & FLAG_KICKER:
			out += _kicker(x, z)
	return out


func _spline(x: float, z: float) -> float:
	var u := clampf((x + _half) * _inv, 0.0, _last)
	var v := clampf((z + _half) * _inv, 0.0, _last)
	var i := int(u)
	var j := int(v)
	u -= i
	v -= j
	var u2 := u * u
	var u3 := u2 * u
	var v2 := v * v
	var v3 := v2 * v
	var a := (1.0 - 3.0 * u + 3.0 * u2 - u3) / 6.0
	var b := (3.0 * u3 - 6.0 * u2 + 4.0) / 6.0
	var c := (3.0 * (u + u2 - u3) + 1.0) / 6.0
	var d := u3 / 6.0
	var n := nodes
	var k := j * n + i
	var il := -1 if i > 0 else 0
	var ir := 2 if i + 2 < n else 1
	var p := k - n if j > 0 else k
	var q := k + n
	var r := q + n if j + 2 < n else q
	return (heights[p + il] * a + heights[p] * b + heights[p + 1] * c + heights[p + ir] * d) * (1.0 - 3.0 * v + 3.0 * v2 - v3) / 6.0 \
			+ (heights[k + il] * a + heights[k] * b + heights[k + 1] * c + heights[k + ir] * d) * (3.0 * v3 - 6.0 * v2 + 4.0) / 6.0 \
			+ (heights[q + il] * a + heights[q] * b + heights[q + 1] * c + heights[q + ir] * d) * (3.0 * (v + v2 - v3) + 1.0) / 6.0 \
			+ (heights[r + il] * a + heights[r] * b + heights[r + 1] * c + heights[r + ir] * d) * v3 / 6.0


## Grbe: h = amp·f·sin(2πu/λ)·sin(2πv/λ), f = smoothstep(min(1, 2,5·(1 - q))). Nagib je izveden, a ne razlika
## susjednih visina kao u pregledniku; razlika je reda 1e-4, a štede se četiri računa visine.
func _mogul(x: float, z: float) -> Vector3:
	var out := Vector3.ZERO
	for i in range(0, _moguls.size(), 9):
		var dx := x - _moguls[i]
		var dz := z - _moguls[i + 1]
		if dx * dx + dz * dz >= _moguls[i + 8]:
			continue
		var c := _moguls[i + 4]
		var s := _moguls[i + 5]
		var u := dx * c - dz * s
		var v := dx * s + dz * c
		var ux := u / (_moguls[i + 2] * _moguls[i + 2])
		var vz := v / (_moguls[i + 3] * _moguls[i + 3])
		var q := u * ux + v * vz
		if q >= 1.0:
			continue
		var t := minf(1.0, 2.5 * (1.0 - q))
		var f := t * t * (3.0 - 2.0 * t)
		var df := 6.0 * t * (1.0 - t) * -5.0
		var w := _moguls[i + 7]
		var su := sin(u * w)
		var sv := sin(v * w)
		var gu := df * ux * su * sv + f * w * cos(u * w) * sv
		var gv := df * vz * su * sv + f * w * su * cos(v * w)
		var amp := _moguls[i + 6]
		out += Vector3(amp * (gu * c + gv * s), amp * f * su * sv, amp * (gv * c - gu * s))
	return out


## Skakaonice: visina iznad terena i nagib uzduž zaleta. Skok preko ruba namjerno ne ulazi u nagib,
## inače bi dao okomitu plohu.
func _kicker(x: float, z: float) -> Vector3:
	var out := Vector3.ZERO
	for i in range(0, _kickers.size(), 8):
		var dx := x - _kickers[i]
		var dz := z - _kickers[i + 1]
		if dx * dx + dz * dz > _kickers[i + 7]:
			continue
		var c := _kickers[i + 2]
		var s := _kickers[i + 3]
		var a := -dx * s - dz * c
		var side := _kickers[i + 5] - absf(dx * c - dz * s)
		var length := _kickers[i + 4]
		if a > 0.0 or a < -length or side <= 0.0:
			continue
		var t := 1.0 + a / length
		var h := _kickers[i + 6] * t * t * minf(1.0, side / SHOULDER)
		if h <= 0.0:
			continue
		var slope := 2.0 * h / (maxf(t, 1e-3) * length)
		out.x -= s * slope
		out.y = maxf(out.y, h)
		out.z -= c * slope
	return out


# ---------------------------------------------------------------- podloga


## Samo ono što fizika treba u svakom koraku: (powder, ice, rock, sdf).
func snow(x: float, z: float) -> Vector4:
	var u := clampf((x + _half) * _inv, 0.0, _last)
	var v := clampf((z + _half) * _inv, 0.0, _last)
	var i := int(u)
	var j := int(v)
	u -= i
	v -= j
	var w3 := u * v
	var w1 := u - w3
	var w2 := v - w3
	var w0 := 1.0 - u - w2
	var n := nodes
	var p := _plane
	var k := j * n + i
	var edge := (masks[k] * w0 + masks[k + 1] * w1 + masks[k + n] * w2 + masks[k + n + 1] * w3 - 128.0) * 0.25
	k += p
	var ice := (masks[k] * w0 + masks[k + 1] * w1 + masks[k + n] * w2 + masks[k + n + 1] * w3) / 255.0
	k += p
	var rock := (masks[k] * w0 + masks[k + 1] * w1 + masks[k + n] * w2 + masks[k + n + 1] * w3) / 255.0
	if edge >= 1.2:
		return Vector4(0.0, ice, rock, edge)
	k += p
	var trees := (masks[k] * w0 + masks[k + 1] * w1 + masks[k + n] * w2 + masks[k + n + 1] * w3) / 255.0
	# Pod krošnjama je snijega manje, a vjetar i stijena ga odnose.
	return Vector4((1.0 - smoothstep(-1.0, 1.2, edge)) * (1.0 - 0.35 * trees) * (1.0 - rock) * (1.0 - 0.8 * ice), ice, rock, edge)


func surface(x: float, z: float, out: SkierState.Surface) -> void:
	var s := snow(x, z)
	out.powder = s.x
	out.ice = s.y
	out.rock = s.z
	out.sdf = s.w
	out.lateral = lateral_at(x, z)
	var groomed := smoothstep(-1.0, 1.2, s.w)
	# Polje grba se ne ravna.
	if groomed > 0.0 and _flags[_axis(z) * _flag_cells + _axis(x)] & FLAG_MOGUL:
		groomed *= 1.0 - 0.75 * _bumpy(x, z)
	out.groomed = groomed


## Bočni pomak od osi najbliže staze u metrima.
func lateral_at(x: float, z: float) -> float:
	var u := clampf((x + _half) * _inv, 0.0, _last)
	var v := clampf((z + _half) * _inv, 0.0, _last)
	var i := int(u)
	var j := int(v)
	u -= i
	v -= j
	var k := (j * nodes + i) * 2
	var q := k + nodes * 2
	var l0 := lateral.decode_s16(k)
	var l1 := lateral.decode_s16(k + 2)
	var l2 := lateral.decode_s16(q)
	var l3 := lateral.decode_s16(q + 2)
	# Na granici dviju staza pomak skače, pa ondje vrijedi najbliži čvor.
	if maxi(maxi(l0, l1), maxi(l2, l3)) - mini(mini(l0, l1), mini(l2, l3)) > 650:
		if v < 0.5:
			return (l0 if u < 0.5 else l1) * 0.01
		return (l2 if u < 0.5 else l3) * 0.01
	return ((l0 * (1.0 - u) + l1 * u) * (1.0 - v) + (l2 * (1.0 - u) + l3 * u) * v) * 0.01


func _bumpy(x: float, z: float) -> float:
	var f := 0.0
	for i in range(0, _moguls.size(), 9):
		var dx := x - _moguls[i]
		var dz := z - _moguls[i + 1]
		var u := (dx * _moguls[i + 4] - dz * _moguls[i + 5]) / _moguls[i + 2]
		var v := (dx * _moguls[i + 5] + dz * _moguls[i + 4]) / _moguls[i + 3]
		f = maxf(f, clampf(2.5 * (1.0 - u * u - v * v), 0.0, 1.0))
	return f


# ---------------------------------------------------------------- prepreke i mreže


## Prepreke čiji krug siječe zadani krug; upisuje ih u `out` (najmanje MAX_NEAR * OBSTACLE_STRIDE) i vraća broj.
func obstacles(x: float, z: float, radius: float, out: PackedFloat32Array) -> int:
	var reach := radius + _ob_reach
	var top := _ob_cells - 1
	var i0 := clampi(floori((x - reach + _half) / _ob_cell), 0, top)
	var i1 := clampi(floori((x + reach + _half) / _ob_cell), 0, top)
	var j0 := clampi(floori((z - reach + _half) / _ob_cell), 0, top)
	var j1 := clampi(floori((z + reach + _half) / _ob_cell), 0, top)
	var n := 0
	for j in range(j0, j1 + 1):
		var end := _ob_start[j * _ob_cells + i1 + 1] * OBSTACLE_STRIDE
		var p := _ob_start[j * _ob_cells + i0] * OBSTACLE_STRIDE
		while p < end:
			var dx := _ob[p] - x
			var dz := _ob[p + 2] - z
			var r := radius + _ob[p + 3]
			if dx * dx + dz * dz <= r * r:
				if n == MAX_NEAR:
					return n
				var o := n * OBSTACLE_STRIDE
				out[o] = _ob[p]
				out[o + 1] = _ob[p + 1]
				out[o + 2] = _ob[p + 2]
				out[o + 3] = _ob[p + 3]
				out[o + 4] = _ob[p + 4]
				out[o + 5] = _ob[p + 5]
				n += 1
			p += OBSTACLE_STRIDE
	return n


## Odsječci zaštitnih mreža (x0, z0, x1, z1) bliži od `radius` (najviše NET_REACH).
func nets_near(x: float, z: float, radius: float, out: PackedFloat32Array) -> int:
	var c := clampi(floori((z + _half) / _net_cell), 0, _net_cells - 1) * _net_cells \
			+ clampi(floori((x + _half) / _net_cell), 0, _net_cells - 1)
	var n := 0
	var p := _net_start[c] * 4
	var end := _net_start[c + 1] * 4
	while p < end and n < MAX_NEAR:
		var ax := _net[p]
		var az := _net[p + 1]
		var ex := _net[p + 2] - ax
		var ez := _net[p + 3] - az
		var t := clampf(((x - ax) * ex + (z - az) * ez) / maxf(1e-6, ex * ex + ez * ez), 0.0, 1.0)
		var dx := x - ax - t * ex
		var dz := z - az - t * ez
		if dx * dx + dz * dz < radius * radius:
			var o := n * 4
			out[o] = ax
			out[o + 1] = az
			out[o + 2] = _net[p + 2]
			out[o + 3] = _net[p + 3]
			n += 1
		p += 4
	return n


# ---------------------------------------------------------------- staze


## Zapis staze (PisteData) za `PisteHit.index`; prazan rječnik kad staze nema.
func piste(index: int) -> Dictionary:
	return data["pistes"][index] if index >= 0 else {}


func nearest_piste(x: float, z: float, out: PisteHit) -> void:
	var c := clampi(floori((z + _half) / _piste_cell), 0, _piste_cells - 1) * _piste_cells \
			+ clampi(floori((x + _half) / _piste_cell), 0, _piste_cells - 1)
	var best := INF
	var hit := -1
	var hit_t := 0.0
	for q in range(_piste_start[c], _piste_start[c + 1]):
		var p := _piste_list[q] * SEG
		var dx := x - _seg[p]
		var dz := z - _seg[p + 1]
		var sx := _seg[p + 3]
		var sz := _seg[p + 4]
		var t := clampf((dx * sx + dz * sz) * _seg[p + 6], 0.0, 1.0)
		dx -= t * sx
		dz -= t * sz
		var d := sqrt(dx * dx + dz * dz) - (_seg[p + 2] + t * _seg[p + 5]) * 0.5
		if d < best:
			best = d
			hit = p
			hit_t = t
	if hit < 0:
		out.index = -1
		out.t = 0.0
		out.lateral = 0.0
		out.distance = INF
		return
	var ex := x - _seg[hit] - hit_t * _seg[hit + 3]
	var ez := z - _seg[hit + 1] - hit_t * _seg[hit + 4]
	out.index = int(_seg[hit + 9])
	out.t = _seg[hit + 7] + hit_t * _seg[hit + 8]
	out.lateral = (ez * _seg[hit + 3] - ex * _seg[hit + 4]) * sqrt(_seg[hit + 6])
	out.distance = maxf(0.0, best)


## Sve prepreke, OBSTACLE_STRIDE brojeva po prepreci; samo za čitanje.
func obstacle_table() -> PackedFloat32Array:
	return _ob
