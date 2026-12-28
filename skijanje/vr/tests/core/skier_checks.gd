class_name SkierChecks
extends RefCounted
## Model skijaša prema referentnim vožnjama iz TypeScripta (opis izvođenja: web/src/physics/golden.ts).

const Runner := preload("res://tests/core/run_core_tests.gd")
const DT := 1.0 / 120.0


static func run(m: Mountain, cfg: Dictionary, r: CoreReport) -> void:
	var golden := Mountain.read_json(Runner.shared("provjera-fizike.json"))
	for s: Dictionary in golden["scenarios"]:
		_replay(m, cfg, s, r)
	_independent_of_frame(m, cfg, r)
	_lift(m, cfg, r)


static func fill(input: SkiInput, q: Dictionary) -> void:
	input.steer = q["steer"]
	input.edge = q["edge"]
	input.wedge = q["wedge"]
	input.brake = q["brake"]
	input.tuck = q["tuck"]
	input.pole = q["pole"]
	input.jump = q["jump"]
	input.fore_aft = q["foreAft"]


static func _replay(m: Mountain, cfg: Dictionary, sc: Dictionary, r: CoreReport) -> void:
	var sim := SkierSim.new(m, cfg)
	var st: Dictionary = sc["start"]
	sim.reset(st["x"], st["z"], st["heading"], st["speed"])
	var segments: Array = sc["input"]
	var samples: Array = sc["samples"]
	var input := SkiInput.new()
	var at := 0
	fill(input, segments[0])
	var s := sim.state
	var pos20 := 0.0
	var pos_all := 0.0
	var angle := 0.0
	var modes := 0
	for k in roundi(float(sc["seconds"]) / DT):
		while at + 1 < segments.size() and float(segments[at + 1]["t"]) <= k * DT + 1e-9:
			at += 1
			fill(input, segments[at])
		if segments[at]["recover"]:
			sim.recover()
		sim.update(DT, input)
		if (k + 1) % 60 != 0:
			continue
		var w: Array = samples[(k + 1) / 60 - 1]
		var e := (s.pos - Vector3(w[1], w[2], w[3])).length()
		pos_all = maxf(pos_all, e)
		if k < 2400:
			pos20 = maxf(pos20, e)
		angle = maxf(angle, absf(SkierSim.wrap_angle(s.heading - float(w[7]))))
		if s.mode != int(w[11]):
			modes += 1
	r.check("fizika", "vožnja „%s“" % sc["name"], pos20 < 0.25 and pos_all < 0.5 and modes == 0,
			"položaj do 20 s %.4f m, cijelo %.4f m, smjer %.4f rad, razlika načina %d" % [pos20, pos_all, angle, modes])


## Osvježavanje naočala (72, 90, 120 Hz) ne smije mijenjati vožnju.
static func _independent_of_frame(m: Mountain, cfg: Dictionary, r: CoreReport) -> void:
	var ends: Array[Vector3] = []
	var spawn: Dictionary = m.data["spawns"][0]
	for hz: float in [120.0, 90.0, 72.0]:
		var sim := SkierSim.new(m, cfg)
		sim.reset(spawn["x"], spawn["z"], spawn["heading"], 5.0)
		var input := SkiInput.new()
		for k in int(hz * 10.0):
			input.steer = 0.6
			sim.update(1.0 / hz, input)
		ends.append(sim.state.pos)
	var worst := maxf(ends[0].distance_to(ends[1]), ends[0].distance_to(ends[2]))
	r.check("fizika", "isti trag pri 72, 90 i 120 Hz", worst < 0.01, "razlika %.5f m" % worst)


static func _lift(m: Mountain, cfg: Dictionary, r: CoreReport) -> void:
	var sim := SkierSim.new(m, cfg)
	var spawn: Dictionary = m.data["spawns"][0]
	sim.reset(spawn["x"], spawn["z"], spawn["heading"], 5.0)
	sim.attach(Vector3(10.0, 2100.0, -900.0), 1.0)
	var input := SkiInput.new()
	sim.update(1.0, input)
	var held := sim.state.mode == SkierState.Mode.LIFT and sim.state.pos.y == 2100.0
	sim.release(2.0)
	var down := absf(sim.state.pos.y - m.height(10.0, -900.0)) < 0.001 and absf(sim.state.speed - 2.0) < 1e-6
	r.check("fizika", "lift preuzima i vraća skijaša", held and down)
	input.steer = NAN
	input.pole = -INF
	sim.update(0.5, input)
	r.check("fizika", "neispravan ulaz ne kvari stanje", sim.state.pos.is_finite() and is_finite(sim.state.heading))
