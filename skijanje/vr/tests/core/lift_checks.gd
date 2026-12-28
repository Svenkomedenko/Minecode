class_name LiftChecks
extends RefCounted
## Cijele vožnje na stvarnim liftovima planine, uz iste granice kao web/src/lifts/kinematics.test.ts.

const DT := 1.0 / 60.0
const NAMES := ["sjedežnica", "gondola", "vučnica"]
const STARTS := [[0.0, 1.0, 6.0, 0.4, 2.0], [3.3, -2.0, 9.0, PI, 0.0], [7.9, 4.0, 3.0, -1.2, 5.0]]


static func run(m: Mountain, r: CoreReport) -> void:
	for lift: Dictionary in m.data["lifts"]:
		var t := Time.get_ticks_usec()
		var line := LiftKinematics.LiftLine.new(lift, null, 3)
		r.note("liftovi", NAMES[line.kind] + ": priprema", "%.1f ms, nosača %d, vožnja %.0f s" % [(Time.get_ticks_usec() - t) / 1000.0, line.count, line.unload_time])
		for i in STARTS.size():
			_ride(m, line, STARTS[i], i, r)
		_line(line, r)
		_interrupt(m, line, r)


static func _ride(m: Mountain, line: LiftKinematics.LiftLine, st: Array, index: int, r: CoreReport) -> void:
	var rc := LiftKinematics.RideController.new(m)
	line.update(st[0])
	var x := float(line.data["queue"]["x"]) + float(st[1])
	var z := float(line.data["queue"]["z"]) + float(st[2])
	var began := rc.begin(line, Vector3(x, m.height(x, z), z), st[3], st[4])
	var ride := rc.ride
	var feet := ride.feet
	var eye := ride.eye
	var heading := ride.heading
	var phases: Array[int] = []
	var time := 0.0
	var riding := 0.0
	var progress := 0.0
	var step := 0.0
	var turn := 0.0
	var sunk := 0.0
	var low := 9.0
	var back := false
	while rc.active and time < 2000.0:
		line.update(DT)
		rc.update(DT)
		time += DT
		step = maxf(step, maxf(feet.distance_to(ride.feet), eye.distance_to(ride.eye)))
		turn = maxf(turn, absf(LiftKinematics.angle_delta(heading, ride.heading)) / DT)
		feet = ride.feet
		eye = ride.eye
		heading = ride.heading
		sunk = maxf(sunk, m.height(feet.x, feet.z) - feet.y)
		low = minf(low, eye.y - feet.y)
		if ride.phase == LiftKinematics.Phase.RIDING:
			riding += DT
		if phases.is_empty() or phases[-1] != ride.phase:
			phases.append(ride.phase)
		if ride.phase != LiftKinematics.Phase.NONE:
			back = back or ride.progress < progress - 1e-9 or ride.remaining < 0.0
			progress = ride.progress
	var exit := rc.take_exit()
	var e: Dictionary = line.data["exit"]
	var miss := 1e9
	var out_ok := false
	if exit != null:
		miss = Vector2(exit.pos.x - float(e["x"]), exit.pos.z - float(e["z"])).length()
		out_ok = miss < 0.05 and absf(LiftKinematics.angle_delta(exit.heading, e["heading"])) < 0.35 and exit.speed > 1.9 and exit.speed < 3.1
	# Red se preskače samo kad je mjesto ukrcaja bliže od njega, pa niz faza smije početi i ukrcajem.
	var order := phases == [1, 2, 3, 4, 0] or phases == [2, 3, 4, 0]
	r.check("liftovi", "%s: vožnja %d" % [NAMES[line.kind], index + 1],
			began and order and step < 0.35 and turn < 4.0 and sunk < 3e-4 and low > 1.1 and not back and out_ok
			and absf(riding - line.unload_time) < 12.0 and rc.take_exit() == null,
			"pomak ≤ %.3f m, zakret ≤ %.2f rad/s, pod snijegom %.5f m, faze %s, izlaz %.3f m" % [step, turn, sunk, phases, miss])


static func _line(line: LiftKinematics.LiftLine, r: CoreReport) -> void:
	var a := LiftKinematics.CarrierPose.new()
	var b := LiftKinematics.CarrierPose.new()
	var least := 2.0 * float(line.data["bullwheelRadius"]) - 0.05 if line.kind == LiftKinematics.Kind.TBAR else 3.0
	var closest := INF
	var steps := int(line.headway / 0.25)
	for k in steps:
		line.update(0.25)
		for i in line.count:
			line.carrier(i, a)
			line.carrier((i + 1) % line.count, b)
			closest = minf(closest, Vector3(a.x, a.y, a.z).distance_to(Vector3(b.x, b.y, b.z)))
	var top := 0.0
	var slow := INF
	var t := 0.0
	while t < line.period:
		var v := fposmod(line.position_at(t + 0.05) - line.position_at(t), line.length) / 0.05
		top = maxf(top, v)
		slow = minf(slow, v)
		t += 0.05
	var back := absf(line.position_at(line.time_at(123.0)) - 123.0)
	r.check("liftovi", NAMES[line.kind] + ": razmak, brzina i krug",
			closest > least and absf(top - line.line_speed) < 0.05 and absf(slow - line.station_speed) < 0.05 and back < 0.05,
			"razmak %.2f m, brzina %.2f-%.2f m/s, obrat %.4f m" % [closest, slow, top, back])


## Preskakanje i odustajanje u svakoj fazi ostavljaju igrača na snijegu i lift spreman za novu vožnju.
static func _interrupt(m: Mountain, line: LiftKinematics.LiftLine, r: CoreReport) -> void:
	var bad := 0
	var q: Dictionary = line.data["queue"]
	var x := float(q["x"]) + 1.0
	var z := float(q["z"]) + 6.0
	for phase: int in [LiftKinematics.Phase.BOARDING, LiftKinematics.Phase.RIDING, LiftKinematics.Phase.UNLOADING]:
		for skip: bool in [true, false]:
			var rc := LiftKinematics.RideController.new(m)
			rc.begin(line, Vector3(x, m.height(x, z), z), 0.4, 2.0)
			var time := 0.0
			while rc.ride.phase != phase and time < 1500.0:
				line.update(DT)
				rc.update(DT)
				time += DT
			if skip:
				rc.skip()
			else:
				rc.cancel()
			var on_snow := absf(rc.ride.feet.y - m.height(rc.ride.feet.x, rc.ride.feet.z)) < 3e-4
			if rc.active or rc.ride.phase != LiftKinematics.Phase.NONE or not on_snow or (rc.take_exit() != null) != skip \
					or not rc.begin(line, Vector3(x, m.height(x, z), z), 0.4, 2.0):
				bad += 1
	r.check("liftovi", NAMES[line.kind] + ": prekid u svakoj fazi", bad == 0, "pogrešnih %d od 6" % bad)
