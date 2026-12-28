class_name LiftKinematics
extends RefCounted
## Kinematika liftova, prijenos `web/src/lifts/kinematics.ts`: putanja užeta, gibanje nosača i vožnja igrača.
## Bez čvorova i prikaza; prikaz čita `LiftLine.carrier`, `door`, `bar` i `RideController.ride`.

const GRAVITY := 9.81
const TABLE_STEP := 0.5
const SPEED_STEP := 0.25
const TIME_STEP := 0.1
## Sat vjetra vraća se na nulu svakih sat vremena; frekvencije su mu cjelobrojni umnošci pa skoka nema.
const WIND_PERIOD := 3600.0
const STAND_EYE := 1.62
const TOW_START := 0.6
const TOW_LAG := 0.65

enum Kind { CHAIR, GONDOLA, TBAR }
enum Phase { NONE, QUEUE, BOARDING, RIDING, UNLOADING }


## Stanje vožnje za igru, sučelje i zvuk (LiftRide iz contracts.ts).
class LiftRide:
	extends RefCounted
	var phase: Phase = Phase.NONE
	## LiftData iz planina.json; prazno kad vožnje nema.
	var lift := {}
	## 0..1 od ukrcaja do iskrcaja.
	var progress := 0.0
	## Preostalo sekundi vožnje.
	var remaining := 0.0
	var feet := Vector3.ZERO
	var eye := Vector3.ZERO
	var heading := 0.0
	var seated := false


class LoopSample:
	extends RefCounted
	var x := 0.0
	var y := 0.0
	var z := 0.0
	## Jedinična tangenta.
	var tx := 0.0
	var ty := 0.0
	var tz := -1.0
	var heading := 0.0


class CarrierPose:
	extends LoopSample
	var s := 0.0
	var speed := 0.0
	## Zakret njihanja: naprijed u smjeru vožnje i udesno (rad).
	var swing := 0.0
	var roll := 0.0


## Mjere nosača od užeta do sjedala ili poda, jednake onima u modelima.
class CarrierGeometry:
	extends RefCounted
	## Okomito od užeta do sjedala (sjedežnica) odnosno poda (gondola).
	var drop: float
	var seat_pitch: float

	func _init(kind: Kind) -> void:
		drop = [3.6, 3.8, 2.4][kind]
		seat_pitch = 0.4 if kind == Kind.GONDOLA else 0.525


class KindConfig:
	extends RefCounted
	var acceleration: float
	## Najmanji razmak nosača u postaji; ispod toga bi se sudarali.
	var min_gap: float
	## Spora zona poslije mjesta ukrcaja i prije iskrcaja.
	var slow_after_board: float
	var slow_before_unload: float
	var damping: float
	var wind: float

	func _init(kind: Kind) -> void:
		acceleration = [1.3, 1.1, 1.0][kind]
		min_gap = [3.2, 3.4, 4.0][kind]
		slow_after_board = [2.2, 2.6, 0.0][kind]
		slow_before_unload = [2.5, 2.2, 0.0][kind]
		damping = [0.11, 0.16, 0.25][kind]
		wind = [0.012, 0.007, 0.02][kind]


static func kind_of(data: Dictionary) -> Kind:
	match String(data["kind"]):
		"gondola":
			return Kind.GONDOLA
		"tbar":
			return Kind.TBAR
	return Kind.CHAIR


static func angle_delta(from: float, to: float) -> float:
	return fposmod(to - from + PI, TAU) - PI


static func smooth(t: float) -> float:
	var c := clampf(t, 0.0, 1.0)
	return c * c * (3.0 - 2.0 * c)


## Isti niz kao u pregledniku: 32-bitno množenje s odbacivanjem viših bitova.
static func hash01(a: int, b: int, c: int) -> float:
	const M := 0xffffffff
	var h := (((a ^ 0x9e3779b9) & M) * 0x85ebca6b) & M
	h ^= (((b + 0x3c6ef372) & M) * 0xc2b2ae35) & M
	h ^= (((c + 0x1b873593) & M) * 0x27d4eb2f) & M
	h = ((h ^ (h >> 15)) * 0x2c1b3c6d) & M
	h = ((h ^ (h >> 12)) * 0x297a2d39) & M
	return (h ^ (h >> 15)) / 4294967296.0


## Zatvorena putanja užeta preuzorkovana jednoliko po luku, da je položaj za zadani s dohvat iz polja.
class LoopTable:
	extends RefCounted
	var length := 0.0
	var _count := 0
	var _step := 0.0
	## x, y, z, tx, ty, tz po čvoru; zadnji je čvor jednak prvomu.
	var _data := PackedFloat64Array()

	func _init(points: Array) -> void:
		var src := PackedFloat64Array()
		for p: Array in points:
			src.append(p[0])
			src.append(p[1])
			src.append(p[2])
		var last := src.size() - 3
		if _dist(src, 0, last) >= 0.01:
			src.append_array(src.slice(0, 3))
		@warning_ignore("integer_division")
		var n := src.size() / 3
		var cumulative := PackedFloat64Array()
		cumulative.resize(n)
		for i in range(1, n):
			cumulative[i] = cumulative[i - 1] + _dist(src, (i - 1) * 3, i * 3)
		length = cumulative[n - 1]
		_count = maxi(8, roundi(length / TABLE_STEP))
		_step = length / _count
		_data.resize((_count + 1) * 6)
		var seg := 1
		for i in _count + 1:
			var s := minf(i * _step, length)
			while seg < n - 1 and cumulative[seg] < s:
				seg += 1
			var f := (s - cumulative[seg - 1]) / maxf(1e-9, cumulative[seg] - cumulative[seg - 1])
			var a := (seg - 1) * 3
			for c in 3:
				_data[i * 6 + c] = src[a + c] + (src[a + 3 + c] - src[a + c]) * f
		for i in _count + 1:
			# Tangenta preko dva koraka briše lomove na čvorovima izvornih podataka.
			var p := posmod(i - 2, _count) * 6
			var q := posmod(i + 2, _count) * 6
			var x := _data[q] - _data[p]
			var y := _data[q + 1] - _data[p + 1]
			var z := _data[q + 2] - _data[p + 2]
			var l := maxf(1e-12, sqrt(x * x + y * y + z * z))
			_data[i * 6 + 3] = x / l
			_data[i * 6 + 4] = y / l
			_data[i * 6 + 5] = z / l

	static func _dist(a: PackedFloat64Array, i: int, j: int) -> float:
		var x := a[j] - a[i]
		var y := a[j + 1] - a[i + 1]
		var z := a[j + 2] - a[i + 2]
		return sqrt(x * x + y * y + z * z)

	func sample(s: float, out: LoopSample) -> void:
		var u := fposmod(s, length) / _step
		var i := mini(_count - 1, int(u))
		var f := u - i
		var g := 1.0 - f
		var a := i * 6
		out.x = _data[a] * g + _data[a + 6] * f
		out.y = _data[a + 1] * g + _data[a + 7] * f
		out.z = _data[a + 2] * g + _data[a + 8] * f
		var tx := _data[a + 3] * g + _data[a + 9] * f
		var ty := _data[a + 4] * g + _data[a + 10] * f
		var tz := _data[a + 5] * g + _data[a + 11] * f
		var l := maxf(1e-12, sqrt(tx * tx + ty * ty + tz * tz))
		out.tx = tx / l
		out.ty = ty / l
		out.tz = tz / l
		out.heading = atan2(-tx, -tz)


## Jedna uspinjača: svi nosači dijele istu funkciju s(t) s jednakim vremenskim pomakom.
## Zato se u postaji sami zgusnu, na užetu razmaknu, a nikad se ne mogu sustići.
class LiftLine:
	extends RefCounted
	var data := {}
	var kind: Kind
	var geometry: CarrierGeometry
	var table: LoopTable
	var length := 0.0
	var unload_at := 0.0
	var count := 0
	## Mjesta na nosaču.
	var places := 0
	var station_speed := 0.0
	var line_speed := 0.0
	## Trajanje punog kruga i vremenski razmak dvaju nosača.
	var period := 0.0
	var headway := 0.0
	## Početak i kraj okreta oko donjeg i gornjeg kotača.
	var bottom_arc_start := 0.0
	var bottom_arc_end := 0.0
	var top_arc_start := 0.0
	var top_arc_end := 0.0
	var unload_time := 0.0
	var time := 0.0
	var laps := 0
	var wind := 0.0

	var _config: KindConfig
	var _seed := 1
	var _radius := 0.0
	var _nodes := 0
	var _node_step := 0.0
	var _pos_at := PackedFloat64Array()
	var _speed_at := PackedFloat64Array()
	var _swing_at := PackedFloat64Array()
	var _roll_at := PackedFloat64Array()
	## Faza njihanja od vjetra po nosaču; računa se jednom jer je raspršivanje skuplje od čitanja.
	var _wind_seed := PackedFloat64Array()
	var _door_open := 0.0
	var _door_close := 0.0
	var _door_open_top := 0.0
	var _door_close_top := 0.0

	func _init(lift: Dictionary, geo: CarrierGeometry = null, random_seed := 1) -> void:
		data = lift
		kind = LiftKinematics.kind_of(lift)
		geometry = geo if geo != null else CarrierGeometry.new(kind)
		_config = KindConfig.new(kind)
		_seed = random_seed
		_radius = lift["bullwheelRadius"]
		table = LoopTable.new(lift["loop"])
		length = table.length
		unload_at = float(lift["unloadAt"]) * (length / float(lift["loopLength"]))
		count = maxi(1, roundi(float(lift["loopLength"]) / float(lift["spacing"])))
		places = 2 if kind == Kind.TBAR else int(lift["seats"])
		line_speed = lift["lineSpeed"]
		top_arc_start = _find_turn(unload_at, 1.0, 0.985)
		top_arc_end = _find_turn(unload_at, 1.0, -0.985)
		bottom_arc_end = _find_turn(length, -1.0, 0.985)
		bottom_arc_start = _find_turn(length, -1.0, -0.985)

		var n := maxi(16, roundi(length / SPEED_STEP))
		var ds := length / n
		var speed := PackedFloat64Array()
		speed.resize(n + 1)
		var station := minf(lift["stationSpeed"], line_speed)
		# Brža postaja skraćuje krug i time razmak, pa se brzina traži u nekoliko prolaza.
		for attempt in 6:
			period = _fill_speed(speed, ds, station)
			var gap := station * (period / count)
			if gap >= _config.min_gap or station >= line_speed:
				break
			station = minf(line_speed, station * _config.min_gap * 1.02 / gap)
		station_speed = station
		headway = period / count

		_nodes = maxi(16, roundi(period / TIME_STEP))
		_node_step = period / _nodes
		_pos_at.resize(_nodes + 1)
		_speed_at.resize(_nodes + 1)
		_swing_at.resize(_nodes + 1)
		_roll_at.resize(_nodes + 1)
		var cell := 0
		var elapsed := 0.0
		var cell_time := 2.0 * ds / (speed[0] + speed[1])
		for j in _nodes:
			var t := j * _node_step
			while cell < n - 1 and elapsed + cell_time < t:
				elapsed += cell_time
				cell += 1
				cell_time = 2.0 * ds / (speed[cell] + speed[cell + 1])
			var local := minf(cell_time, t - elapsed)
			var acc := (speed[cell + 1] - speed[cell]) / cell_time
			_pos_at[j] = cell * ds + speed[cell] * local + 0.5 * acc * local * local
			_speed_at[j] = speed[cell] + acc * local
		_pos_at[_nodes] = length
		_speed_at[_nodes] = _speed_at[0]
		_fill_swing()

		unload_time = time_at(unload_at)
		# Vrata se otvaraju tek kad je kabina u sporoj zoni, a zatvorena su prije ubrzavanja.
		_door_open = time_at(maxf(bottom_arc_start + 0.5, length - 6.0))
		_door_close = time_at(1.1)
		_door_open_top = time_at(unload_at - 1.4)
		_door_close_top = time_at(minf(unload_at + 5.0, top_arc_end - 1.0))
		_wind_seed.resize(count)
		for i in count:
			_wind_seed[i] = LiftKinematics.hash01(_seed, i, 7) * TAU

	## Luk na kojem kosinus zakreta prema polaznom smjeru padne ispod zadanog.
	func _find_turn(from: float, direction: float, limit_cos: float) -> float:
		var p := LoopSample.new()
		table.sample(from - direction * 0.5, p)
		var h := Vector2(p.tx, p.tz).normalized()
		var d := 0.0
		while d < _radius * PI + 30.0:
			table.sample(from + direction * d, p)
			if Vector2(p.tx, p.tz).normalized().dot(h) < limit_cos:
				return from + direction * d
			d += 0.25
		return from if limit_cos > 0.0 else from + direction * (_radius * PI + 2.0)

	## Brzina po luku: spore zone u postajama uz stalno ubrzanje; vraća trajanje kruga.
	func _fill_speed(speed: PackedFloat64Array, ds: float, station: float) -> float:
		var n := speed.size() - 1
		var detachable := station < line_speed * 0.98
		speed.fill(line_speed)
		if detachable:
			for i in n + 1:
				var s := i * ds
				if s >= bottom_arc_start - 0.5 or s <= _config.slow_after_board \
						or (s >= unload_at - _config.slow_before_unload and s <= top_arc_end + 0.5):
					speed[i] = station
			var gain := 2.0 * _config.acceleration * ds
			# Dva kruga: ubrzavanje iz postaje na kraju polja prelazi na njegov početak.
			for i in range(1, n * 2 + 1):
				var p := speed[(i - 1) % n]
				if p < line_speed:
					speed[i % n] = minf(speed[i % n], sqrt(p * p + gain))
			for i in range(n * 2, 0, -1):
				var k := speed[i % n]
				if k < line_speed:
					speed[(i - 1) % n] = minf(speed[(i - 1) % n], sqrt(k * k + gain))
		speed[n] = speed[0]
		var total := 0.0
		for i in n:
			total += 2.0 * ds / (speed[i] + speed[i + 1])
		return total

	## Njihanje kao prigušeno njihalo koje pobuđuju ubrzanja u postaji i lomovi užeta na stupovima.
	## Izračuna se jednom za cijeli krug, pa ga svi nosači čitaju s vlastitim pomakom.
	func _fill_swing() -> void:
		var p := LoopSample.new()
		var n := _nodes
		var h := _node_step
		var arm := maxf(1.5, geometry.drop * 0.85)
		var omega := sqrt(GRAVITY / arm)
		var omega2 := omega * omega
		var sub := h / 5.0
		var a := 0.0
		var va := 0.0
		var r := 0.0
		var vr := 0.0
		var px := 0.0
		var pz := 0.0
		var start := n - mini(n, ceili(60.0 / h))
		for j in range(start, n * 2):
			var k := j % n
			table.sample(_pos_at[k], p)
			var v := _speed_at[k]
			var vx := p.tx * v
			var vz := p.tz * v
			var horizontal := maxf(1e-12, sqrt(p.tx * p.tx + p.tz * p.tz))
			var fx := p.tx / horizontal
			var fz := p.tz / horizontal
			var ax := 0.0 if j == start else (vx - px) / h
			var az := 0.0 if j == start else (vz - pz) / h
			px = vx
			pz = vz
			var forward := (ax * fx + az * fz) / arm
			var right := (-ax * fz + az * fx) / arm
			# U postaji nosač vode tračnice, pa se njihanje brzo smiri prije ukrcaja.
			var damp := 2.0 * omega * (0.55 if v < line_speed * 0.6 else _config.damping)
			for i in 5:
				va += (-omega2 * a - damp * va - forward) * sub
				a += va * sub
				vr += (-omega2 * r - damp * vr - right) * sub
				r += vr * sub
			_swing_at[k] = clampf(a, -0.3, 0.3)
			_roll_at[k] = clampf(r, -0.35, 0.35)
		_swing_at[n] = _swing_at[0]
		_roll_at[n] = _roll_at[0]

	func update(dt: float) -> void:
		time += dt
		while time >= period:
			time -= period
			laps += 1
		wind = fposmod(wind + dt, WIND_PERIOD)

	## Vrijeme unutar kruga za nosač i; 0 = na mjestu ukrcaja.
	func phase_of(i: int) -> float:
		return fposmod(time + i * headway, period)

	func lap_of(i: int) -> int:
		return laps + (1 if time + i * headway >= period else 0)

	func position_at(phase: float) -> float:
		var u := fposmod(phase, period) / _node_step
		var j := mini(_nodes - 1, int(u))
		var f := u - j
		var f2 := f * f
		var f3 := f2 * f
		return (2.0 * f3 - 3.0 * f2 + 1.0) * _pos_at[j] + (f3 - 2.0 * f2 + f) * _speed_at[j] * _node_step \
				+ (3.0 * f2 - 2.0 * f3) * _pos_at[j + 1] + (f3 - f2) * _speed_at[j + 1] * _node_step

	## Obrat od `position_at`: vrijeme u krugu na luku s.
	func time_at(s: float) -> float:
		var target := fposmod(s, length)
		var lo := 0
		var hi := _nodes
		while hi - lo > 1:
			var mid := (lo + hi) >> 1
			if _pos_at[mid] <= target:
				lo = mid
			else:
				hi = mid
		var span := _pos_at[hi] - _pos_at[lo]
		return (lo + ((target - _pos_at[lo]) / span if span > 1e-9 else 0.0)) * _node_step

	func carrier(i: int, out: CarrierPose) -> void:
		var u := phase_of(i) / _node_step
		var j := mini(_nodes - 1, int(u))
		var f := u - j
		var g := 1.0 - f
		out.s = position_at(u * _node_step)
		var v := _speed_at[j] * g + _speed_at[j + 1] * f
		out.speed = v
		table.sample(out.s, out)
		var free := smoothstep(0.35, 0.85, v / line_speed) * _config.wind
		var phase := _wind_seed[i]
		out.swing = _swing_at[j] * g + _swing_at[j + 1] * f + free * 0.5 * sin(wind * TAU * 1010.0 / WIND_PERIOD + phase)
		out.roll = _roll_at[j] * g + _roll_at[j + 1] * f + free * sin(wind * TAU * 830.0 / WIND_PERIOD + phase * 3.0)

	## Sekunde do trenutka kad nosač i dođe na zadano vrijeme kruga.
	func time_until(i: int, phase: float) -> float:
		return fposmod(phase - phase_of(i), period)

	## Prvi nosač koji na zadanu točku stiže najranije za `after` sekundi.
	func next_carrier(phase: float, after: float) -> int:
		var best := 0
		var best_time := INF
		for i in count:
			var t := time_until(i, phase)
			if t >= after and t < best_time:
				best_time = t
				best = i
		return best

	## 1 = vrata otvorena.
	func door(i: int) -> float:
		if kind != Kind.GONDOLA:
			return 0.0
		var t := phase_of(i)
		var since_bottom := fposmod(t - _door_open, period)
		var bottom_span := fposmod(_door_close - _door_open, period)
		if since_bottom < bottom_span:
			return LiftKinematics.smooth(since_bottom / 1.6)
		if since_bottom < bottom_span + 1.6:
			return 1.0 - LiftKinematics.smooth((since_bottom - bottom_span) / 1.6)
		if t < _door_open_top:
			return 0.0
		if t < _door_close_top:
			return LiftKinematics.smooth((t - _door_open_top) / 1.6)
		return 1.0 - LiftKinematics.smooth((t - _door_close_top) / 1.6)

	## 1 = zaštitna šipka spuštena; na praznim sjedežnicama ostaje podignuta.
	func bar(i: int, occupied: bool) -> float:
		if not occupied:
			return 0.0
		var t := phase_of(i)
		if t > unload_time:
			return 0.0
		return minf(LiftKinematics.smooth((t - 2.6) / 1.8), 1.0 - LiftKinematics.smooth((t - (unload_time - 11.0)) / 1.8))

	## Bitovi zauzetih sjedala računalnih skijaša; mijenjaju se jednom po krugu, uvijek jednako za isto sjeme.
	func npc_seats(i: int, lap: int) -> int:
		if LiftKinematics.hash01(_seed, i, lap) < 0.42:
			return 0
		var mask := 0
		for k in places:
			if LiftKinematics.hash01(_seed * 31 + k, i, lap) < 0.55:
				mask |= 1 << k
		return mask

	## Bočni pomak sjedala od užeta, + desno.
	func seat_offset(seat: int) -> float:
		return (seat - (places - 1) / 2.0) * geometry.seat_pitch


## Točka na nosaču u svijetu: desno, dolje od užeta i naprijed, uz njihanje.
static func carrier_point(c: CarrierPose, right: float, down: float, forward: float) -> Vector3:
	var sin_p := sin(c.swing)
	var cos_p := cos(c.swing)
	var sin_r := sin(c.roll)
	var cos_r := cos(c.roll)
	var f := forward * cos_p + down * sin_p
	var r := right * cos_r + down * sin_r
	var sin_h := sin(c.heading)
	var cos_h := cos(c.heading)
	return Vector3(c.x - sin_h * f + cos_h * r,
			c.y - down * cos_p * cos_r + forward * sin_p + right * sin_r,
			c.z - cos_h * f - sin_h * r)


## Vođeno klizanje po snijegu: Hermiteova krivulja po duljini luka, pa skije uvijek gledaju niz putanju.
class GlidePath:
	extends RefCounted
	const SEGMENTS := 48
	var length := 0.0
	var travelled := 0.0
	var speed := 0.0
	var x := 0.0
	var z := 0.0
	var heading := 0.0
	var duration := 0.0
	var _end_speed := 0.0
	var _cruise := 0.0
	var _acceleration := 1.6
	var _px := PackedFloat64Array()
	var _pz := PackedFloat64Array()
	var _cumulative := PackedFloat64Array()

	func _init() -> void:
		_px.resize(SEGMENTS + 1)
		_pz.resize(SEGMENTS + 1)
		_cumulative.resize(SEGMENTS + 1)

	func build(x0: float, z0: float, h0: float, v0: float, x1: float, z1: float, h1: float, v1: float, cruise: float, lead := 0.6) -> void:
		var dist := sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0))
		# Spor skijaš može se okrenuti gotovo na mjestu; brzomu treba luk u početnom smjeru.
		var k0 := minf(dist, lead + v0 * 1.4)
		var k1 := minf(dist * 1.2, 7.0)
		var ax := -sin(h0) * k0
		var az := -cos(h0) * k0
		var bx := -sin(h1) * k1
		var bz := -cos(h1) * k1
		_cumulative[0] = 0.0
		for i in SEGMENTS + 1:
			var t := float(i) / SEGMENTS
			var t2 := t * t
			var t3 := t2 * t
			var a := 2.0 * t3 - 3.0 * t2 + 1.0
			var b := t3 - 2.0 * t2 + t
			var c := 3.0 * t2 - 2.0 * t3
			var d := t3 - t2
			_px[i] = a * x0 + b * ax + c * x1 + d * bx
			_pz[i] = a * z0 + b * az + c * z1 + d * bz
			if i > 0:
				var dx := _px[i] - _px[i - 1]
				var dz := _pz[i] - _pz[i - 1]
				_cumulative[i] = _cumulative[i - 1] + sqrt(dx * dx + dz * dz)
		length = _cumulative[SEGMENTS]
		_end_speed = v1
		_cruise = maxf(0.6, cruise)
		# Prekratak put za zadano kočenje traži jače kočenje, a ne prolazak kroz cilj.
		_acceleration = maxf(1.6, (v0 * v0 - v1 * v1) / (2.0 * maxf(0.5, length)))
		travelled = 0.0
		speed = v0
		var time := 0.0
		while time < 60.0 and not _roll(1.0 / 30.0):
			time += 1.0 / 30.0
		duration = time
		travelled = 0.0
		speed = v0
		heading = h0
		x = x0
		z = z0

	## Samo brzina i put; `build` tako procijeni trajanje bez traženja položaja u svakom koraku.
	func _roll(dt: float) -> bool:
		var braking := sqrt(_end_speed * _end_speed + 2.0 * _acceleration * maxf(0.0, length - travelled))
		var step := _acceleration * dt
		speed = maxf(0.25, speed + clampf(minf(_cruise, braking) - speed, -step * 1.5, step))
		travelled = minf(length, travelled + speed * dt)
		return length - travelled < 0.005

	## Pomak za dt; istina kad je cilj dosegnut. `turn_rate` ograničava okretanje skija.
	func advance(dt: float, turn_rate: float) -> bool:
		var done := _roll(dt)
		var lo := 0
		var hi := SEGMENTS
		while hi - lo > 1:
			var mid := (lo + hi) >> 1
			if _cumulative[mid] <= travelled:
				lo = mid
			else:
				hi = mid
		var span := _cumulative[hi] - _cumulative[lo]
		var f := (travelled - _cumulative[lo]) / span if span > 1e-9 else 0.0
		var dx := _px[hi] - _px[lo]
		var dz := _pz[hi] - _pz[lo]
		x = _px[lo] + dx * f
		z = _pz[lo] + dz * f
		if span > 1e-4:
			heading += clampf(LiftKinematics.angle_delta(heading, atan2(-dx, -dz)), -turn_rate * dt, turn_rate * dt)
		return done


class ExitPose:
	extends RefCounted
	var pos := Vector3.ZERO
	var heading := 0.0
	var speed := 0.0


## Igračeva vožnja liftom od reda do iskrcaja.
class RideController:
	extends RefCounted

	enum Stage { IDLE, TO_QUEUE, WAITING, TO_MARK, ON_MARK, PICKUP, ABOARD, STEP_OUT, GLIDE_OUT }

	## Stopala ispred sjedala i ispod njega; oči sjedećeg putnika.
	const SEAT_FEET_FORWARD := 0.52
	const SEAT_FEET_DOWN := 0.48
	const SEAT_EYE_UP := 0.8
	const SEAT_EYE_FORWARD := 0.06
	## Mjesto u kabini uz prednje staklo.
	const CABIN_FORWARD := 0.3
	const CABIN_WAIT_SIDE := 1.75
	const EXIT_SPEED := 2.6
	const TURN_RATE := 2.6

	var ride := LiftRide.new()
	var line: LiftLine = null
	## Nosač rezerviran za igrača; -1 kad ga nema.
	var carrier := -1
	var seat := 0
	## 0..1 koliko je igrač na nosaču.
	var aboard := 0.0
	## Zaostatak vučenog skijaša iza hvataljke.
	var trail := TOW_START
	var active: bool:
		get:
			return _stage != Stage.IDLE

	var _m: Mountain
	var _stage := Stage.IDLE
	var _path := GlidePath.new()
	var _pose := CarrierPose.new()
	var _rope := LoopSample.new()
	var _exit := ExitPose.new()
	var _exit_ready := false
	var _feet_target := Vector3.ZERO
	var _eye_target := Vector3.ZERO
	var _from := Vector3.ZERO
	var _eye_from := Vector3.ZERO
	var _mark_x := 0.0
	var _mark_z := 0.0
	var _mark_heading := 0.0
	var _stage_time := 0.0
	var _total_time := 0.0
	var _mark_duration := 0.0
	var _last_until := 0.0
	var _pickup_phase := 0.0
	var _lift := 0.0
	var _eye_forward := 0.0
	var _eye_up := STAND_EYE
	var _heading_from := 0.0
	## Strana na kojoj su vrata kabine: + desno, izvan petlje užeta.
	var _side := 1.0

	func _init(mountain: Mountain) -> void:
		_m = mountain

	## Vođeni ukrcaj počinje s mjesta i brzinom kojom je igrač stigao.
	func begin(on: LiftLine, pos: Vector3, heading: float, speed: float) -> bool:
		if active:
			return false
		line = on
		_exit_ready = false
		_total_time = 0.0
		aboard = 0.0
		trail = TOW_START
		_side = LiftKinematics.door_side(on)
		var gondola := on.kind == Kind.GONDOLA
		@warning_ignore("integer_division")
		seat = 0 if gondola else on.places / 2
		on.table.sample(0.0, _rope)
		var side_step := _side * CABIN_WAIT_SIDE if gondola else on.seat_offset(seat)
		_mark_heading = _rope.heading + _side * PI / 2.0 if gondola else _rope.heading
		_mark_x = _rope.x + cos(_rope.heading) * side_step
		_mark_z = _rope.z - sin(_rope.heading) * side_step
		# Hvatište: sjedalo stiže do koljena, vrata do igrača, odnosno sidro malo ispred njega.
		_pickup_phase = on.time_at([-SEAT_FEET_FORWARD, -0.35, TOW_START][on.kind])

		ride.lift = on.data
		ride.seated = false
		ride.progress = 0.0
		_lift = maxf(0.0, pos.y - _m.height(pos.x, pos.z))
		_eye_forward = 0.0
		_eye_up = STAND_EYE
		var v0 := minf(speed, 9.0)
		var queue: Dictionary = on.data["queue"]
		var qx: float = queue["x"]
		var qz: float = queue["z"]
		var qh: float = queue["heading"]
		var to_mark := Vector2(_mark_x - pos.x, _mark_z - pos.z).length()
		var direct := to_mark < 4.0 or to_mark < Vector2(qx - pos.x, qz - pos.z).length()
		var approach := 0.0
		if direct:
			_path.build(pos.x, pos.z, heading, v0, _mark_x, _mark_z, _mark_heading, 0.0, 3.0)
			_mark_duration = _path.duration
			approach = _path.duration
			_enter(Stage.TO_MARK)
		else:
			_path.build(qx, qz, qh, 0.0, _mark_x, _mark_z, _mark_heading, 0.0, 2.4)
			_mark_duration = _path.duration
			_path.build(pos.x, pos.z, heading, v0, qx, qz, qh, 0.0, 4.0)
			approach = _mark_duration + _path.duration
			_enter(Stage.TO_QUEUE)
		ride.phase = Phase.BOARDING if direct else Phase.QUEUE
		_reserve(approach + 1.2)
		_refresh_ground()
		return true

	func skip() -> void:
		if not active:
			return
		var e: Dictionary = line.data["exit"]
		_finish(e["x"], e["z"], e["heading"], 1.5)

	## Prekid bez izlaska: tko prekida, sam postavlja igrača. `ride.feet` pritom pokazuje sigurno mjesto na snijegu
	## (gdje igrač stoji, a sa sjedala ili iz kabine red u dolini).
	func cancel() -> void:
		if active:
			var q: Dictionary = line.data["queue"]
			if aboard == 0.0 or line.kind == Kind.TBAR:
				_finish(ride.feet.x, ride.feet.z, ride.heading, 0.0)
			else:
				_finish(q["x"], q["z"], q["heading"], 0.0)
		_exit_ready = false

	## Mjesto i brzina izlaska, jednom po vožnji; inače null.
	func take_exit() -> ExitPose:
		if not _exit_ready:
			return null
		_exit_ready = false
		return _exit

	func _finish(x: float, z: float, heading: float, speed: float) -> void:
		_exit.pos = Vector3(x, _m.height(x, z), z)
		_exit.heading = LiftKinematics.angle_delta(0.0, heading)
		_exit.speed = speed
		_exit_ready = true
		_stage = Stage.IDLE
		carrier = -1
		aboard = 0.0
		line = null
		ride.phase = Phase.NONE
		ride.lift = {}
		ride.progress = 0.0
		ride.remaining = 0.0
		ride.seated = false
		ride.feet = _exit.pos
		ride.heading = _exit.heading
		_eye_forward = 0.0
		_eye_up = STAND_EYE
		_refresh_eye()

	func _enter(stage: Stage) -> void:
		_stage = stage
		_stage_time = 0.0

	func _reserve(after: float) -> void:
		carrier = line.next_carrier(_pickup_phase, after)
		_last_until = line.time_until(carrier, _pickup_phase)

	func _refresh_ground() -> void:
		ride.feet = Vector3(_path.x, _m.height(_path.x, _path.z) + _lift, _path.z)
		ride.heading = _path.heading
		_refresh_eye()

	func _refresh_eye() -> void:
		ride.eye = ride.feet + Vector3(-sin(ride.heading) * _eye_forward, _eye_up, -cos(ride.heading) * _eye_forward)

	## Ciljni položaj putnika na nosaču.
	func _compute_aboard() -> void:
		line.carrier(carrier, _pose)
		var drop := line.geometry.drop
		if line.kind == Kind.CHAIR:
			var right := line.seat_offset(seat)
			_feet_target = LiftKinematics.carrier_point(_pose, right, drop + SEAT_FEET_DOWN, SEAT_FEET_FORWARD)
			_eye_target = LiftKinematics.carrier_point(_pose, right, drop - SEAT_EYE_UP, SEAT_EYE_FORWARD)
		elif line.kind == Kind.GONDOLA:
			_feet_target = LiftKinematics.carrier_point(_pose, 0.0, drop, CABIN_FORWARD)
			_eye_target = LiftKinematics.carrier_point(_pose, 0.0, drop - STAND_EYE, CABIN_FORWARD)
		else:
			line.table.sample(_pose.s - trail, _rope)
			var side_step := line.seat_offset(seat)
			var x := _rope.x + cos(_rope.heading) * side_step
			var z := _rope.z - sin(_rope.heading) * side_step
			_feet_target = Vector3(x, _m.height(x, z), z)
			_eye_target = _feet_target + Vector3(0.0, STAND_EYE, 0.0)
			return
		# Uz visok snijeg pod sjedalom diže se cijeli putnik, a ne samo noge.
		var raise := maxf(0.0, _m.height(_feet_target.x, _feet_target.z) - _feet_target.y)
		_feet_target.y += raise
		_eye_target.y += raise

	func update(dt: float) -> void:
		if _stage == Stage.IDLE:
			return
		_stage_time += dt
		_total_time += dt
		# Nijedno stanje ne smije trajati dulje nego što fizički može; tada igrač izlazi na vrhu.
		if _total_time > line.unload_time + line.headway * 3.0 + 150.0:
			skip()
			return
		var until := line.time_until(carrier, _pickup_phase)
		var arrived := until > _last_until + line.period / 2.0
		_last_until = until
		_lift = maxf(0.0, _lift - dt * 2.0)
		var phase := line.phase_of(carrier)
		_refresh_remaining(until, phase)
		# Nosač je prošao prije nego što je igrač stigao; čeka se sljedeći.
		if arrived and _stage == Stage.TO_MARK:
			_reserve(_path.duration + 0.5)
		elif arrived and (_stage == Stage.TO_QUEUE or _stage == Stage.WAITING):
			_reserve(_mark_duration + 1.0)

		match _stage:
			Stage.TO_QUEUE:
				if _path.advance(dt, TURN_RATE):
					_enter(Stage.WAITING)
				_refresh_ground()
			Stage.WAITING:
				if until <= _mark_duration + 1.2:
					_path.build(_path.x, _path.z, _path.heading, 0.0, _mark_x, _mark_z, _mark_heading, 0.0, 2.4)
					_mark_duration = _path.duration
					if _path.duration > until:
						_reserve(_mark_duration + 0.5)
					ride.phase = Phase.BOARDING
					_enter(Stage.TO_MARK)
				_refresh_ground()
			Stage.TO_MARK:
				if _path.advance(dt, TURN_RATE):
					_enter(Stage.ON_MARK)
				_refresh_ground()
			Stage.ON_MARK:
				_settle_on_mark(dt)
				if arrived:
					_begin_pickup()
			Stage.PICKUP:
				_update_pickup(dt)
			Stage.ABOARD:
				_update_aboard(dt, phase)
			Stage.STEP_OUT:
				_update_step_out()
			Stage.GLIDE_OUT:
				_update_glide_out(dt)

	func _refresh_remaining(until: float, phase: float) -> void:
		if _stage == Stage.GLIDE_OUT or _stage == Stage.STEP_OUT:
			ride.remaining = 0.0
		elif _stage == Stage.ABOARD or (_stage == Stage.PICKUP and phase < line.period / 2.0):
			ride.remaining = maxf(0.0, line.unload_time - phase)
		elif _stage == Stage.PICKUP:
			ride.remaining = line.unload_time + line.period - phase
		else:
			ride.remaining = until + fposmod(line.unload_time - _pickup_phase, line.period)

	func _settle_on_mark(dt: float) -> void:
		_path.heading += clampf(LiftKinematics.angle_delta(_path.heading, _mark_heading), -TURN_RATE * dt, TURN_RATE * dt)
		# Koljena se malo saviju dok sjedalo prilazi.
		if line.kind == Kind.CHAIR and _last_until < 0.8:
			_eye_up += (STAND_EYE - 0.12 - _eye_up) * (1.0 - exp(-dt / 0.25))
		_refresh_ground()

	func _begin_pickup() -> void:
		_from = ride.feet
		_eye_from = ride.eye
		_heading_from = ride.heading
		trail = TOW_START
		_enter(Stage.PICKUP)

	func _update_pickup(dt: float) -> void:
		var w := LiftKinematics.smooth(_stage_time / [0.9, 2.0, 0.6][line.kind])
		if line.kind == Kind.TBAR:
			_tighten_tow(dt)
		_compute_aboard()
		# Kod vučnice noge ostaju na snijegu, pa se miješa samo smjer pogleda.
		var move := 1.0 if line.kind == Kind.TBAR else w
		# Prag kabine prelazi se prije ulaska, da noge ne prolaze kroz pod.
		var raise := LiftKinematics.smooth(_stage_time / 1.1) if line.kind == Kind.GONDOLA else move
		var feet := _from.lerp(_feet_target, move)
		feet.y = maxf(lerpf(_from.y, _feet_target.y, raise), _m.height(feet.x, feet.z))
		ride.feet = feet
		var eye := _eye_from.lerp(_eye_target, move)
		eye.y = lerpf(_eye_from.y, _eye_target.y, raise)
		ride.eye = eye
		ride.heading = _heading_from + LiftKinematics.angle_delta(_heading_from, _pose.heading) * w
		ride.seated = line.kind == Kind.CHAIR and w > 0.5
		aboard = w
		if w >= 1.0:
			ride.phase = Phase.RIDING
			_enter(Stage.ABOARD)

	## Igrač kreće iz mirovanja, a uže se izvlači dok se brzine ne izjednače.
	func _tighten_tow(dt: float) -> void:
		trail += (TOW_START + line.line_speed * TOW_LAG - trail) * (1.0 - exp(-dt / TOW_LAG))

	func _update_aboard(dt: float, phase: float) -> void:
		var tow := line.kind == Kind.TBAR
		if tow:
			_tighten_tow(dt)
		_compute_aboard()
		ride.feet = _feet_target
		ride.eye = _eye_target
		ride.heading = _pose.heading
		aboard = 1.0
		# Ukrcaj završava malo prije nule luka, pa je s u prvim trenucima još na kraju prethodnog kruga.
		var s := _pose.s - (line.length if _pose.s > (line.length + line.unload_at) / 2.0 else 0.0) - (trail if tow else 0.0)
		ride.progress = clampf(s / line.unload_at, 0.0, 1.0)
		if phase > line.unload_time - 4.0 and s > line.unload_at / 2.0:
			ride.phase = Phase.UNLOADING
		if s < line.unload_at - (0.8 if tow else 0.02):
			return
		ride.progress = 1.0
		ride.seated = false
		if line.kind == Kind.GONDOLA:
			_heading_from = ride.heading
			_enter(Stage.STEP_OUT)
		else:
			_start_glide_out(_pose.speed)

	## Iz kabine se korača bočno na peron, a tek onda klizi prema izlazu.
	func _update_step_out() -> void:
		line.carrier(carrier, _pose)
		var w := LiftKinematics.smooth(_stage_time / 2.0)
		var right := _side * CABIN_WAIT_SIDE * w
		var forward := CABIN_FORWARD * (1.0 - w)
		var sin_h := sin(_pose.heading)
		var cos_h := cos(_pose.heading)
		var x := _pose.x - sin_h * forward + cos_h * right
		var z := _pose.z - cos_h * forward - sin_h * right
		var ground := _m.height(x, z)
		var deck := _pose.y - line.geometry.drop
		ride.feet = Vector3(x, maxf(ground, deck + (ground - deck) * LiftKinematics.smooth((_stage_time - 0.6) / 1.2)), z)
		ride.heading = _heading_from - _side * w * 1.25
		aboard = 1.0 - w
		_eye_forward = 0.0
		_eye_up = STAND_EYE
		_refresh_eye()
		if _stage_time >= 2.0:
			_start_glide_out(line.station_speed)

	func _start_glide_out(speed: float) -> void:
		var feet := ride.feet
		var e: Dictionary = line.data["exit"]
		_lift = maxf(0.0, feet.y - _m.height(feet.x, feet.z))
		_eye_up = ride.eye.y - feet.y
		_eye_forward = -(ride.eye.x - feet.x) * sin(ride.heading) - (ride.eye.z - feet.z) * cos(ride.heading)
		_path.build(feet.x, feet.z, ride.heading, maxf(0.3, speed), e["x"], e["z"], e["heading"], EXIT_SPEED, 3.0, 5.0)
		ride.phase = Phase.UNLOADING
		aboard = 0.0
		_enter(Stage.GLIDE_OUT)

	func _update_glide_out(dt: float) -> void:
		var done := _path.advance(dt, TURN_RATE)
		var w := 1.0 - exp(-dt / 0.3)
		_eye_forward -= _eye_forward * w
		_eye_up += (STAND_EYE - _eye_up) * w
		_refresh_ground()
		if done:
			var e: Dictionary = line.data["exit"]
			_finish(e["x"], e["z"], _path.heading, EXIT_SPEED)
		elif _stage_time >= 25.0:
			_finish(_path.x, _path.z, _path.heading, 1.0)


## Peron je s vanjske strane petlje, gdje silazno uže ne smeta.
static func door_side(line: LiftLine) -> float:
	var a := LoopSample.new()
	var b := LoopSample.new()
	line.table.sample(0.0, a)
	line.table.sample(line.bottom_arc_start - 1.0, b)
	return -1.0 if (b.x - a.x) * cos(a.heading) - (b.z - a.z) * sin(a.heading) > 0.0 else 1.0


## Udaljenost igrača od reda ili mjesta ukrcaja, što je bliže.
static func boarding_distance(d: Dictionary, pos: Vector3) -> float:
	var q: Dictionary = d["queue"]
	var b: Dictionary = d["board"]
	return minf(Vector2(float(q["x"]) - pos.x, float(q["z"]) - pos.z).length(), Vector2(float(b["x"]) - pos.x, float(b["z"]) - pos.z).length())
