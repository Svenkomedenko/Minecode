class_name AiDriver
extends RefCounted
## Računalni natjecatelj. Vozi istu fiziku kao igrač i proizvodi samo `SkiInput`; razlike u vještini dolaze iz razmaka
## od motke, bočnog ubrzanja koje si dopusti, rada ruba, čučnja i pogrešaka, a nikad iz dodatne brzine.

## Duljina putanje iza cilja (m).
const RUNOUT := 35.0

## Napredak po trkaćoj putanji u metrima.
var progress := 0.0

var _line: RaceLine
var _target := PackedFloat64Array()
var _steering: SkiPilot.Steering
var _lookout: SkiPilot.Lookout
var _launcher := SkiPilot.Launcher.new()
var _rng: RaceRandom
var _wander: RaceRandom.Drift
var _nerves: RaceRandom.Drift
var _skill := 0.0
var _wander_size := 0.0
var _i := 0
var _slip_left := 0.0
var _next_slip := 0.0
var _steer := 0.0


## `skill` je 0 za početnika, 1 za vrhunskog natjecatelja; `lane_x`, `lane_z` su startno mjesto u vlastitoj traci.
func _init(mountain: Mountain, race: Dictionary, cfg: Dictionary, skill: float, random_seed: int, lane_x: float, lane_z: float) -> void:
	var k := clampf(skill, 0.0, 1.0)
	_skill = k
	_rng = RaceRandom.new(random_seed)
	_wander = RaceRandom.Drift.new(_rng, 2.4)
	_nerves = RaceRandom.Drift.new(_rng, 0.5)
	var clearance := 0.0
	var top := 0.0
	var braking := lerpf(1.2, 3.2, k)
	match String(race["kind"]):
		"slalom":
			clearance = lerpf(1.3, 0.7, k)
			_wander_size = 0.35
			top = lerpf(6.0, 14.0, k)
			braking *= 0.35
		"giant":
			clearance = lerpf(2.4, 1.1, k)
			_wander_size = 0.9
			top = lerpf(8.5, 24.0, k)
		_:
			clearance = lerpf(4.0, 1.6, k)
			_wander_size = 1.6
			top = lerpf(13.0, 40.0, k)
	_wander_size *= lerpf(1.0, 0.15, k)
	_line = RaceLine.racing(race, lane_x, lane_z, clearance, RUNOUT)
	_target = _speed_profile(_line, lerpf(3.4, 10.0, k), top, braking)
	_steering = SkiPilot.Steering.new(cfg)
	_lookout = SkiPilot.Lookout.new(mountain)
	_next_slip = _rng.between(8.0, 20.0)


func drive(state: SkierState, dt: float, out: SkiInput) -> void:
	out.clear()
	var k := _skill
	var v := state.speed
	progress = maxf(progress, _line.project(state.pos.x, state.pos.z, progress, _i))
	var wander := _wander.update(dt) * _wander_size
	var nerves := _nerves.update(dt)
	if state.mode == SkierState.Mode.FALLEN:
		return
	# Iza cilja se zaustavlja bočno; izlaz staze je kratak.
	if progress > _line.length - RUNOUT + 4.0:
		out.brake = 1.0
		return

	# Točka gledanja; brži skijaš gleda dalje, a preblizu bi izazvalo vijuganje.
	var ahead := progress + 2.2 + v * lerpf(0.55, 0.42, k)
	_i = _line.index(ahead, _i)
	var h := _line.heading(_i)
	var p := _line.point(ahead, _i)
	var tx := p.x + cos(h) * wander
	var tz := p.y - sin(h) * wander
	if _launcher.drive(state, atan2(state.pos.x - tx, state.pos.z - tz), dt, out):
		_steer = out.steer
		return

	var curve := SkiPilot.pursuit_curve(state, tx, tz) + _lookout.avoid(state, dt)
	# Mala pogreška: na trenutak prekasno ili preslabo skrene.
	_next_slip -= dt
	if _next_slip <= 0.0:
		_next_slip = lerpf(7.0, 40.0, k) * _rng.between(0.6, 1.4)
		_slip_left = lerpf(0.35, 0.12, k)
	if _slip_left > 0.0:
		_slip_left -= dt
		curve *= 0.45

	# Najmanja dopuštena brzina na idućih nekoliko desetinki sekunde (profil već sadrži zaustavni put).
	var over := v - _target[_line.index(progress + 0.15 * v, _i)]
	var bend := absf(curve)
	# Rub jača sa silom zavoja; prebrz skijaš ga otpusti i zavoj odvozi proklizavanjem, što koči.
	var edge := lerpf(0.1, 0.55, k) + lerpf(0.25, 0.6, k) * clampf(bend * v * v / SkiPilot.G * 1.6, 0.0, 1.0)
	out.edge = clampf(edge * (1.0 - clampf(over / 5.0, 0.0, 0.6)), 0.0, 1.0)

	var wedge := clampf(over * 0.25, 0.0, 0.7) if k < 0.35 and bend < 0.05 else 0.0
	var want := _steering.wedge_steer(curve, v) if wedge > 0.3 else _steering.steer_for(curve, out.edge, v, SkiPilot.grip_of(state))
	want += nerves * lerpf(0.1, 0.02, k)
	# Vrijeme reakcije mišića.
	_steer += (want - _steer) * (1.0 - exp(-dt / lerpf(0.12, 0.04, k)))
	out.steer = clampf(_steer, -1.0, 1.0)
	out.wedge = wedge
	if over > 0.4 and wedge == 0.0:
		out.brake = clampf((over - 0.4) * 0.28, 0.0, 0.55)
	if bend * v * v < 3.2 and over < -0.8 and k > 0.4:
		out.tuck = clampf(k * 1.25 - 0.2, 0.0, 1.0)
	if over < -1.0 and v < 5.2:
		out.pole = 1.0


## Dopuštena brzina po putanji: v² = a/|κ|, pa natrag od cilja uz raspoloživo kočenje v0² = v1² + 2·a·ds.
static func _speed_profile(line: RaceLine, lateral: float, top: float, braking: float) -> PackedFloat64Array:
	var n := line.count
	var out := PackedFloat64Array()
	out.resize(n)
	for i in n:
		var a := maxi(0, i - 1)
		var b := mini(n - 1, i + 1)
		var sum := 0.0
		for j in range(a, b + 1):
			sum += line.curve[j]
		out[i] = minf(top, sqrt(lateral / maxf(1e-4, absf(sum / (b - a + 1)))))
	for i in range(n - 2, -1, -1):
		out[i] = minf(out[i], sqrt(out[i + 1] * out[i + 1] + 2.0 * braking * (line.s[i + 1] - line.s[i])))
	return out
