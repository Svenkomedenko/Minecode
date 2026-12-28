class_name CoreBenchmark
extends RefCounted
## Trajanje vrućih dijelova u mikrosekundama, jedna nit. Granica vrijedi za ovaj stroj; Quest 2 je po procjeni 4-5x sporiji.

const DT := 1.0 / 72.0


static func run(m: Mountain, cfg: Dictionary, r: CoreReport) -> void:
	var t := Time.get_ticks_usec()
	Mountain.load_from()
	r.note("mjerenje", "učitavanje planine", "%.1f ms" % ((Time.get_ticks_usec() - t) / 1000.0))
	var n := 100000
	var sum := 0.0
	t = Time.get_ticks_usec()
	for i in n:
		sum += m.height(i % 1000 - 500.0, i % 731 - 300.0)
	r.note("mjerenje", "Mountain.height", "%.2f µs" % (float(Time.get_ticks_usec() - t) / n))
	t = Time.get_ticks_usec()
	for i in n:
		sum += m.probe(i % 1000 - 500.0, i % 731 - 300.0).x
	r.note("mjerenje", "Mountain.probe (visina i nagib)", "%.2f µs" % (float(Time.get_ticks_usec() - t) / n))
	t = Time.get_ticks_usec()
	for i in n:
		sum += m.snow(i % 1000 - 500.0, i % 731 - 300.0).x
	r.note("mjerenje", "Mountain.snow", "%.2f µs" % (float(Time.get_ticks_usec() - t) / n))
	for count: int in [1, 6]:
		r.note("mjerenje", "SkierSim.update, skijaša %d, 72 Hz" % count, "%.1f µs po okviru" % _skiers(m, cfg, count))


static func _skiers(m: Mountain, cfg: Dictionary, count: int) -> float:
	var sims: Array[SkierSim] = []
	var spawns: Array = m.data["spawns"]
	for i in count:
		var s := SkierSim.new(m, cfg)
		var p: Dictionary = spawns[i % spawns.size()]
		s.reset(p["x"], p["z"], p["heading"], 8.0)
		sims.append(s)
	var input := SkiInput.new()
	var frames := 72 * 15
	var total := 0
	for k in frames:
		input.steer = sin(k * 0.05)
		input.edge = 0.5
		var t := Time.get_ticks_usec()
		for s in sims:
			s.update(DT, input)
		total += Time.get_ticks_usec() - t
	return float(total) / frames
