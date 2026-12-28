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
	_race(m, cfg, r)


## Cijeli kadar utrke: igrač i četiri protivnika, 72 Hz. Sjena se mjeri zasebno jer radi u drugoj niti.
static func _race(m: Mountain, cfg: Dictionary, r: CoreReport) -> void:
	var race: Dictionary = m.data["races"][0]
	var st: Dictionary = race["start"]
	var t := Time.get_ticks_usec()
	var field := RaceSession.build_field(m, race, RaceSession.Difficulty.HARD, cfg)
	r.note("mjerenje", "priprema četiri protivnika", "%.1f ms" % ((Time.get_ticks_usec() - t) / 1000.0))
	var sim := SkierSim.new(m, cfg)
	sim.reset(st["x"], st["z"], st["heading"], 8.0)
	var driver := AiDriver.new(m, race, cfg, 0.9, 5, st["x"], st["z"])
	var input := SkiInput.new()
	var frames := 72 * 40
	var total := 0
	var worst := 0
	var worst_at := 0
	var over := 0
	var think := 0
	for k in frames:
		t = Time.get_ticks_usec()
		driver.drive(sim.state, DT, input)
		var thought := Time.get_ticks_usec()
		sim.update(DT, input)
		for o in field:
			o.update(DT)
		var used := Time.get_ticks_usec() - thought
		think += thought - t
		total += used
		if used > 1500:
			over += 1
		if used > worst:
			worst = used
			worst_at = k
	r.note("mjerenje", "AiDriver.drive", "%.1f µs" % (float(think) / frames))
	var mean := float(total) / frames
	r.check("mjerenje", "igrač i 4 protivnika, 72 Hz < 800 µs", mean < 800.0, "%.0f µs po okviru, najviše %d µs (okvir %d), dulje od 1,5 ms: %d od %d" % [mean, worst, worst_at, over, frames])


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
