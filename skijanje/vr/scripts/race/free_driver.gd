class_name FreeDriver
extends RefCounted
## Skijaš iz publike: vijuga niz stazu povezanim zavojima svojeg stila. Smjer prati sinus po prijeđenom putu, pa su
## zavoji okrugli i jednako dugi, a amplituda raste kad je prebrz: tako i pravi skijaši drže brzinu.

enum Style { BEGINNER, CHILD, PARALLEL, CARVER, RACER }

## Po stilu: ugodna brzina (m/s), odstupanje smjera u zavoju (rad), duljina para zavoja (m), rub i najmanji klin.
const STYLES: Array[Array] = [
	[4.2, 0.95, 42.0, 0.0, 0.5],
	[5.2, 0.4, 34.0, 0.0, 0.6],
	[9.0, 0.85, 44.0, 0.15, 0.0],
	[13.0, 0.95, 74.0, 0.95, 0.0],
	[17.0, 0.6, 92.0, 1.0, 0.0],
]
## Koliko se kojih stilova očekuje na stazi zadane težine.
const MIX := {
	"green": [Style.BEGINNER, Style.PARALLEL, Style.CHILD, Style.PARALLEL, Style.BEGINNER, Style.CARVER],
	"blue": [Style.PARALLEL, Style.CARVER, Style.BEGINNER, Style.PARALLEL, Style.CARVER, Style.PARALLEL],
	"red": [Style.PARALLEL, Style.CARVER, Style.PARALLEL, Style.RACER],
	"black": [Style.PARALLEL, Style.CARVER, Style.PARALLEL],
}

var state: SkierState
var style: Style
## Skijaš je na dnu i miruje; nakon nekoliko sekundi sam se vrati na početak staze.
var finished: bool:
	get:
		return _rest > 0.0

var _auto: AutoSkier
var _line: RaceLine
var _speed := 0.0
var _swing := 0.0
var _wave := 0.0
var _edge := 0.0
var _wedge := 0.0
var _steering: SkiPilot.Steering
var _lookout: SkiPilot.Lookout
var _launcher := SkiPilot.Launcher.new()
var _lane := 0.0
var _widths := PackedFloat64Array()
var _phase := 0.0
var _s := 0.0
var _i := 0
var _rest := 0.0
var _want := 0.0


## `index` određuje stil, traku i početno mjesto (ponovljivo); `forced_style` < 0 bira stil prema težini staze.
func _init(mountain: Mountain, cfg: Dictionary, piste_id: String, index: int, forced_style := -1) -> void:
	var piste := {}
	for p: Dictionary in mountain.data["pistes"]:
		if p["id"] == piste_id:
			piste = p
	assert(not piste.is_empty(), "Nepoznata staza: " + piste_id)
	var rng := RaceRandom.new(RaceRandom.hash_text(piste_id) + index * 7919)
	if forced_style >= 0:
		style = forced_style as Style
	else:
		var mix: Array = MIX[piste["color"]]
		style = mix[int(rng.next() * mix.size())]
	_line = RaceLine.piste(piste)
	_steering = SkiPilot.Steering.new(cfg)
	_lookout = SkiPilot.Lookout.new(mountain)
	_lane = rng.between(-0.55, 0.55)
	var tempo := rng.between(0.85, 1.15)
	_phase = rng.between(0.0, TAU)
	var spec: Array = STYLES[style]
	_speed = spec[0] * tempo
	_swing = spec[1]
	_wave = spec[2] * tempo
	_edge = spec[3]
	_wedge = spec[4]
	for p: Array in piste["line"]:
		_widths.append(p[2])
	_auto = AutoSkier.new(SkierSim.new(mountain, cfg), drive)
	state = _auto.state
	respawn(fmod(index * 0.381966 + rng.next() * 0.1, 0.92))


## Premješta skijaša na udio 0..1 staze od vrha.
func respawn(t: float) -> void:
	_s = clampf(t, 0.0, 0.97) * _line.length
	_i = _line.index(_s, _i)
	_rest = 0.0
	var h := _line.heading(_i)
	var lat := _lane * _half_width()
	var p := _line.point(_s, _i)
	_auto.sim.reset(p.x + cos(h) * lat, p.y - sin(h) * lat, h, STYLES[style][0] * 0.6 if t > 0.02 else 0.0)


func update(dt: float) -> void:
	_auto.update(dt)
	if _s < _line.length - 30.0 or (state.speed > 0.5 and _s < _line.length - 4.0):
		return
	_rest += dt
	if _rest > 9.0:
		respawn(0.0)


func _half_width() -> float:
	return maxf(3.0, _widths[roundi(_s / _line.length * (_widths.size() - 1))] / 2.0 - 4.0)


## Odluka za jedan otkucaj; poziva je `AutoSkier`.
func drive(s: SkierState, dt: float, out: SkiInput) -> void:
	out.clear()
	var v := s.speed
	_s = maxf(_s, _line.project(s.pos.x, s.pos.z, _s, _i))
	if s.mode == SkierState.Mode.FALLEN:
		return
	if _s > _line.length - 26.0:
		out.brake = 1.0 if v > 1.0 else 0.0
		out.wedge = 0.0 if v > 1.0 else 0.4
		return

	_i = _line.index(_s + 4.0 + v * 0.8, _i)
	var h := _line.heading(_i)
	var half := _half_width()
	# Bočni pomak od osi: + je udesno od smjera staze.
	var at := _line.index(_s, _i)
	var hx := _line.heading(at)
	var axis := _line.point(_s, at)
	var lateral := (s.pos.x - axis.x) * cos(hx) - (s.pos.z - axis.y) * sin(hx)
	var back := clampf((_lane * half - lateral) / (half + 6.0), -0.7, 0.7)
	if _launcher.drive(s, SkierSim.wrap_angle(h - back), dt, out):
		return

	var over := clampf((v - _speed) / _speed, -0.6, 0.9)
	_phase += TAU * v * dt / _wave
	var swing := clampf(_swing * (1.0 + 0.55 * over), 0.15, 1.25)
	var dodge := _lookout.avoid(s, dt)
	# Ispred prepreke vijuganje prestaje, a skijaš se samo drži svoje trake; inače bi ga idući zavoj vratio prema njoj.
	if dodge != 0.0:
		swing = 0.0
	# Zakrivljenost iz promjene ciljnog smjera (derivacija sinusa) uz ispravak pogreške.
	var error := -SkierSim.wrap_angle(h - swing * sin(_phase) - back - SkiPilot.path_heading(s))
	var curve := swing * cos(_phase) * TAU / _wave + error / maxf(3.0, v * 0.5) + dodge * 1.5

	out.edge = clampf(_edge * (1.0 - 0.7 * clampf(over, 0.0, 1.0)), 0.0, 1.0)
	var steer := 0.0
	if _wedge > 0.0:
		out.wedge = clampf(_wedge * 0.7 + 0.12 * (v - _speed), 0.25, 1.0)
		steer = _steering.wedge_steer(curve, v)
	else:
		steer = _steering.steer_for(curve, out.edge, v, SkiPilot.grip_of(s))
		if over > 0.45:
			out.brake = clampf((over - 0.45) * 0.9, 0.0, 0.4)
	_want += (steer - _want) * (1.0 - exp(-dt / 0.09))
	out.steer = clampf(_want, -1.0, 1.0)
	if v < minf(3.5, _speed * 0.6):
		out.pole = 0.4 if _wedge > 0.0 else 0.8
		out.wedge = 0.0
