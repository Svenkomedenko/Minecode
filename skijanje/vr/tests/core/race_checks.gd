class_name RaceChecks
extends RefCounted
## Utrke prema vremenima izvornog modela (utrke.json, nastaje iz race_reference.ts) i pravila iz web/src/race/race.test.ts.

const LEVELS := ["easy", "medium", "hard"]
const STYLES := ["beginner", "child", "parallel", "carver"]


static func run(m: Mountain, cfg: Dictionary, r: CoreReport) -> void:
	var ref := Mountain.read_json("res://tests/core/utrke.json")
	for race: Dictionary in m.data["races"]:
		for level: int in LEVELS.size():
			_field(m, cfg, race, level, ref["races"][race["id"]][LEVELS[level]], r)
	_course(r)
	_sessions(m, cfg, r)
	_free(m, cfg, ref["free"], r)


static func _field(m: Mountain, cfg: Dictionary, race: Dictionary, level: int, ref: Dictionary, r: CoreReport) -> void:
	var field := RaceSession.build_field(m, race, level, cfg)
	var falls := 0
	var worst := 0.0
	var missed := 0
	var ref_missed := 0
	var sum := 0.0
	var ref_sum := 0.0
	for i in field.size():
		var o := field[i]
		var down := false
		for k in 60 * 240:
			if is_finite(o.racer.time):
				break
			o.update(1.0 / 60.0)
			var now := o.racer.state.mode == SkierState.Mode.FALLEN
			if now and not down:
				falls += 1
			down = now
		worst = maxf(worst, absf(o.racer.time / float(ref["times"][i]) - 1.0))
		missed += o.racer.missed
		ref_missed += int(ref["missed"][i])
		sum += o.racer.time / 4.0
		ref_sum += float(ref["times"][i]) / 4.0
	# Slabiji griješe namjerno, a promašena vrata mijenjaju vrijeme za cijelu kaznu; strogo se uspoređuju samo najjači.
	var hard := level == RaceSession.Difficulty.HARD
	var ok := missed == 0 and falls == 0 and worst < 0.02 if hard else missed <= 2 and absf(sum / ref_sum - 1.0) < 0.03
	r.check("utrke", "%s, %s" % [race["id"], LEVELS[level]], ok,
			"prosjek %.2f s (TS %.2f), najveće odstupanje %.2f %%, promašaja %d (TS %d), padova %d" % [sum, ref_sum, worst * 100.0, missed, ref_missed, falls])


static func _track(points: Array[Vector2]) -> String:
	var gates := []
	for i in 4:
		gates.append({"x": 0.0, "z": 20.0 + i * 20.0, "heading": PI, "width": 6.0})
	var t := CourseTracker.new({"gates": gates, "finish": {"x": 0.0, "z": 100.0, "heading": PI, "width": 10.0}})
	var log: Array[String] = []
	t.gate_passed.connect(func(i: int, ok: bool, time: float) -> void: log.append("%d%s%.2f" % [i, "+" if ok else "-", time]))
	t.finish_crossed.connect(func(time: float) -> void: log.append("cilj%.2f" % time))
	t.place(0.0, 0.0)
	for i in points.size():
		t.move(points[i].x, points[i].y, i + 1.0, 1.0)
	return " ".join(log)


static func _course(r: CoreReport) -> void:
	var got := [
		_track([Vector2(0, 10), Vector2(0, 30), Vector2(0, 50), Vector2(0, 70), Vector2(0, 90), Vector2(0, 110)]),
		_track([Vector2(8, 19), Vector2(8, 25), Vector2(0, 38), Vector2(0, 41)]),
		_track([Vector2(8, 25), Vector2(8, 19), Vector2(0, 19), Vector2(0, 21)]),
		_track([Vector2(0, 65)]),
	]
	var want := ["0+1.50 1+2.50 2+3.50 3+4.50 cilj5.50", "0-3.00 1+3.67", "0+3.50", "0+0.31 1+0.62 2+0.92"]
	r.check("utrke", "prolazak kroz vrata", got == want, "" if got == want else str(got))


static func _drive(m: Mountain, cfg: Dictionary, race: Dictionary, dt: float, ghost: Ghost, best: float, events: Array[RaceSession.Event]) -> RaceSession:
	var session := RaceSession.new(m, race, RaceSession.Difficulty.MEDIUM, cfg, "Vi", ghost, best, ghost)
	var st: Dictionary = race["start"]
	var sim := SkierSim.new(m, cfg)
	sim.reset(st["x"], st["z"], st["heading"])
	var driver := AiDriver.new(m, race, cfg, 0.9, 5, st["x"], st["z"])
	var me := AutoSkier.new(sim, driver.drive)
	for k in int(200.0 / dt):
		if session.snapshot.phase != RaceSession.Phase.COUNTDOWN:
			me.update(dt)
		session.update(dt, sim.state)
		events.append_array(session.drain_events())
		if session.snapshot.phase > RaceSession.Phase.RUNNING:
			break
	return session


static func _sessions(m: Mountain, cfg: Dictionary, r: CoreReport) -> void:
	var race: Dictionary = m.data["races"][0]
	var events: Array[RaceSession.Event] = []
	var first := _drive(m, cfg, race, 1.0 / 60.0, null, INF, events)
	var counts := {}
	for e in events:
		counts[e.kind] = int(counts.get(e.kind, 0)) + (1 if e.ok else 100)
	var gates: int = (race["gates"] as Array).size()
	var res := events[-1].result
	var sorted := res != null
	if res != null:
		for i in range(1, res.standings.size()):
			sorted = sorted and res.standings[i - 1].time <= res.standings[i].time
	var ghost := first.recorded_ghost()
	r.check("utrke", "tijek utrke, poredak i duh", res != null and counts == {0: 4, 1: gates, 2: 3, 3: 1} and res.standings.size() == 5
			and res.standings[res.rank - 1].player and sorted and res.record and absf(ghost.samples.size() / 6.0 - res.time * 10.0) < 5.0,
			"" if res == null else "%.2f s, mjesto %d, medalja %s" % [res.time, res.rank, RaceSession.Medal.keys()[res.medal]])
	if res == null:
		return
	events = []
	var again := _drive(m, cfg, race, 1.0 / 72.0, ghost, res.time, events)
	var worst := 0.0
	var splits := 0
	for e in events:
		if e.kind == RaceSession.EventKind.SPLIT:
			splits += 1
			worst = maxf(worst, absf(e.delta))
	var gap := again.snapshot.ghost.pos.distance_to(again.snapshot.player.state.pos)
	r.check("utrke", "razlike prema rekordu i duh pri 72 Hz", splits == 3 and worst < 0.1 and gap < 3.0, "razlika %.3f s, duh %.2f m od igrača" % [worst, gap])
	var other := events[-1].result
	var spread := 0.0
	for i in 5:
		spread = maxf(spread, absf(other.standings[i].time - res.standings[i].time))
	r.check("utrke", "ista vremena pri 60 i 72 Hz", spread < 0.1, "najviše %.3f s" % spread)
	var weak: WeakRef = weakref(again)
	again.dispose()
	again = null
	r.check("utrke", "utrka se oslobađa iz memorije", weak.get_ref() == null)


static func _free(m: Mountain, cfg: Dictionary, ref: Dictionary, r: CoreReport) -> void:
	for i in STYLES.size():
		var d := FreeDriver.new(m, cfg, "smrekova", 1, i)
		d.respawn(0.35)
		var n := 0
		var off := 0
		var falls := 0
		var was := false
		while n < 60 * 700 and not d.finished:
			d.update(1.0 / 60.0)
			n += 1
			if d.state.surface.sdf < 0.0:
				off += 1
			var now := d.state.mode == SkierState.Mode.FALLEN
			if now and not was:
				falls += 1
			was = now
		r.check("utrke", "skijaš na stazi, " + STYLES[i], d.finished and falls <= 1 and off < n * 0.05,
				"%.0f s (TS %.0f), izvan staze %.1f %%, padova %d" % [n / 60.0, ref[STYLES[i]], 100.0 * off / n, falls])
