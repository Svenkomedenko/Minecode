class_name SkiPilot
extends RefCounted
## Zajedničko znanje računalnih skijaša: koliko skrenuti, kako krenuti s mjesta i kako zaobići prepreke.

const G := 9.81


## Najveći hvat (u g) za podlogu na kojoj skijaš stoji.
static func grip_of(s: SkierState) -> float:
	return lerpf(lerpf(1.3, 0.8, s.surface.powder), 0.6, s.surface.ice)


## Smjer gibanja (yaw); pri maloj brzini smjer skija.
static func path_heading(s: SkierState) -> float:
	return s.heading if s.speed < 1.5 else atan2(-s.vel.x, -s.vel.z)


## Zakrivljenost luka (+ udesno) koji iz trenutačnog smjera vodi kroz zadanu točku.
static func pursuit_curve(s: SkierState, tx: float, tz: float) -> float:
	var dx := tx - s.pos.x
	var dz := tz - s.pos.z
	var off := -SkierSim.wrap_angle(atan2(-dx, -dz) - path_heading(s))
	return 2.0 * sin(clampf(off, -PI / 2.0, PI / 2.0)) / maxf(1.5, sqrt(dx * dx + dz * dz))


## Pretvara željenu zakrivljenost putanje u otklon skretanja. Računa kao skijaš koji poznaje svoje skije: isti
## polumjer R_sc·cos θ i ista granica platforme tan θ kao u fizici, samo obrnuto (bisekcijom).
class Steering:
	extends RefCounted
	var _radius: float
	var _skid: float
	var _carve: float
	var _bias: float
	var _engage: float
	var _wedge_radius: float
	var _wedge_accel: float

	func _init(cfg: Dictionary) -> void:
		_radius = cfg["sidecutRadius"]
		_skid = cfg["edgeSkid"]
		_carve = cfg["edgeCarve"]
		_bias = cfg["gripBias"]
		_engage = cfg["edgeEngageHigh"]
		_wedge_radius = cfg["wedgeRadius"]
		_wedge_accel = cfg["wedgeTurnAccel"]

	func steer_for(curve: float, edge: float, v: float, cap: float) -> float:
		var want := absf(curve)
		var full := lerpf(_skid, _carve, edge)
		var accel := G / maxf(1.0, v * v)
		var lo := 0.0
		var hi := 1.0
		for i in 9:
			var mid := (lo + hi) / 2.0
			var theta := mid * full
			var hold := minf(cap, tan(theta + _bias * minf(theta / 0.2, 1.0))) * accel
			var reached := lerpf(minf(hold * 0.85, 1.0 / 3.4), minf(1.0 / (_radius * cos(theta)), hold), minf(theta / _engage, 1.0) * edge)
			if reached < want:
				lo = mid
			else:
				hi = mid
		return -hi if curve < 0.0 else hi

	func wedge_steer(curve: float, v: float) -> float:
		return clampf(curve / minf(1.0 / _wedge_radius, _wedge_accel / maxf(1.0, v * v)), -1.0, 1.0)


## Uočava stabla i druge prepreke na putu i predlaže zaobilaženje.
class Lookout:
	extends RefCounted
	var _m: Mountain
	var _near := PackedFloat32Array()
	var _timer := 0.0
	var _bias := 0.0

	func _init(mountain: Mountain) -> void:
		_m = mountain
		_near.resize(Mountain.MAX_NEAR * Mountain.OBSTACLE_STRIDE)

	## Dodatna zakrivljenost za obilazak; 0 kad je put slobodan. Pretražuje svakih 0,15 s.
	func avoid(s: SkierState, dt: float) -> float:
		_timer -= dt
		if _timer > 0.0:
			return _bias
		_timer = 0.15
		_bias = 0.0
		if s.speed < 1.5:
			return 0.0
		var reach := clampf(s.speed * 1.9, 10.0, 36.0)
		var h := SkiPilot.path_heading(s)
		var fx := -sin(h)
		var fz := -cos(h)
		var px := s.pos.x
		var pz := s.pos.z
		var first := INF
		for i in _m.obstacles(px + fx * reach / 2.0, pz + fz * reach / 2.0, reach / 2.0, _near):
			var o := i * Mountain.OBSTACLE_STRIDE
			if s.pos.y > _near[o + 1] + _near[o + 4]:
				continue
			var dx := _near[o] - px
			var dz := _near[o + 2] - pz
			var along := dx * fx + dz * fz
			var side := dz * fx - dx * fz
			var need := _near[o + 3] + 1.5
			if along < 0.5 or along >= first or absf(side) > need:
				continue
			first = along
			# Prepreka je lijevo (side < 0) => obilazi se zdesna.
			_bias = (1.0 if side < 0.0 else -1.0) * 2.0 * (need - absf(side) + 0.4) / (along * along + 4.0)
		return _bias


## Kretanje s mjesta: skije se prestupaju prema cilju, a štapovi guraju.
class Launcher:
	extends RefCounted
	var _still := 0.0

	## Istina dok skijaš tek kreće; tada je `out` već popunjen.
	func drive(s: SkierState, want_heading: float, dt: float, out: SkiInput) -> bool:
		if s.speed > 2.2:
			_still = 0.0
			return false
		_still += dt
		var off := -SkierSim.wrap_angle(want_heading - s.heading)
		out.clear()
		out.steer = 0.0 if absf(off) < 0.12 else clampf(off * 2.0, -1.0, 1.0)
		# Fizika nakon zaustavljanja traži da se skretanje nakratko pusti.
		if fmod(_still, 1.6) < 0.1 and s.speed < 0.2:
			out.steer = 0.0
		out.pole = 1.0 if absf(off) < 0.6 else 0.0
		return true
