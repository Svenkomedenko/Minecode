class_name LiftSystemChecks
extends RefCounted
## Prikaz i ukrcaj na stvarnoj planini: proračun crtanja, trajanje i cijela vožnja preko javnog sučelja.

const DT := 1.0 / 72.0
const MAX_DRAWS := 20
const MAX_TRIANGLES := 60000


static func run(m: Mountain, root: Node, r: CoreReport) -> void:
	var t := Time.get_ticks_usec()
	var lifts := LiftSystem.new()
	lifts.setup(m, 1)
	r.note("liftovi", "izrada sustava", "%.0f ms" % ((Time.get_ticks_usec() - t) / 1000.0))
	root.add_child(lifts)
	var worst := Vector2i.ZERO
	var place := ""
	var used := 0
	var frames := 0
	var slowest := 0.0
	var slow_place := ""
	for night: bool in [false, true]:
		lifts.set_night(night)
		for lift: Dictionary in m.data["lifts"]:
			var loop: Array = lift["loop"]
			for k in 24:
				var p: Array = loop[int(loop.size() * k / 24.0)]
				var focus := Vector3(p[0], p[1] - 2.0, p[2])
				lifts.update(DT, focus)
				t = Time.get_ticks_usec()
				for n in 40:
					lifts.update(DT, focus)
				var spent := Time.get_ticks_usec() - t
				used += spent
				if spent / 40.0 > slowest:
					slowest = spent / 40.0
					slow_place = "%s %d/24" % [lift["id"], k]
				frames += 40
				var cost := lifts.cost()
				worst.y = maxi(worst.y, cost.y)
				if cost.x > worst.x:
					worst.x = cost.x
					place = "%s %d/24%s" % [lift["id"], k, ", noć" if night else ""]
	r.check("liftovi", "proračun crtanja", worst.x <= MAX_DRAWS and worst.y <= MAX_TRIANGLES, "najviše %d poziva (%s), %d trokuta" % [worst.x, place, worst.y])
	r.note("liftovi", "LiftSystem.update, 72 Hz", "prosjek %.0f µs, najsporije %.0f µs (%s)" % [float(used) / frames, slowest, slow_place])
	for lift: Dictionary in m.data["lifts"]:
		_ride(m, lifts, lift, r)
	lifts.free()


static func _ride(m: Mountain, lifts: LiftSystem, lift: Dictionary, r: CoreReport) -> void:
	var board: Dictionary = lift["board"]
	var state := SkierState.new()
	state.pos = Vector3(float(board["x"]) + 60.0, 0.0, float(board["z"]))
	var ok := not lifts.auto_board(state) and lifts.prompt(state.pos, 0.0) == null
	state.pos = Vector3(float(board["x"]) + 1.0, m.height(float(board["x"]) + 1.0, board["z"]), board["z"])
	var found := lifts.prompt(state.pos, 1.0)
	ok = ok and found != null and found.lift == lift and lifts.prompt(state.pos, 9.0) == null
	ok = ok and lifts.auto_board(state) and not lifts.auto_board(state) and lifts.prompt(state.pos, 0.0) == null
	var exit: LiftKinematics.ExitPose = null
	var time := 0.0
	while exit == null and time < 1500.0:
		lifts.update(DT, lifts.ride.eye)
		exit = lifts.take_exit()
		time += DT
	ok = ok and exit != null and Vector2(exit.pos.x - float(lift["exit"]["x"]), exit.pos.z - float(lift["exit"]["z"])).length() < 0.05
	r.check("liftovi", "ukrcaj i vožnja: " + String(lift["id"]), ok, "%.0f s" % time)
