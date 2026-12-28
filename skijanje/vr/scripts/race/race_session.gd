class_name RaceSession
extends RefCounted
## Utrka: odbrojavanje, protivnici, vrata, prolazi, poredak, medalja i duh.
## `dispose()` prekida pozadinsku nit; poziva se i sama kad se utrka oslobodi.

enum Phase { COUNTDOWN, RUNNING, FINISHED, DISQUALIFIED }
enum Difficulty { EASY, MEDIUM, HARD }
enum Medal { NONE, BRONZE, SILVER, GOLD }
enum EventKind { BEEP, GATE, SPLIT, FINISH }

const COUNTDOWN := 3.6
## Pojedinačni start u razmacima: svatko vozi protiv vlastitog sata, kao u pravoj alpskoj utrci. Dvoje kreće
## ispred igrača i dvoje iza njega, svatko iz svoje trake, pa se na istim vratima nitko ne preklapa, a igrač ipak ima
## koga loviti i tko lovi njega. Ime, boja, traka (m) i start (s) u odnosu na igračev.
const FIELD: Array[Array] = [
	["Mira Vihor", Color8(0x1f, 0x8a, 0x8c), -4.2, -3.4],
	["Jakov Studenac", Color8(0xe0, 0xa5, 0x26), -2.2, -1.7],
	["Tena Bregović", Color8(0x7a, 0x3f, 0x9d), 2.2, 1.7],
	["Roko Lednik", Color8(0x3a, 0x6f, 0xd0), 4.2, 3.4],
]
## Vještina svakog protivnika po težini; raspon unutar težine daje borbu za poredak.
const SKILLS: Array[Array] = [
	[0.3, 0.12, 0.22, 0.05],
	[0.6, 0.45, 0.52, 0.4],
	[0.95, 0.82, 0.89, 0.77],
]


class Racer:
	extends RefCounted
	var id := ""
	var name := ""
	var color := Color.WHITE
	var state: SkierState
	var next_gate := 0
	var missed := 0
	## Vrijeme s kaznama; INF dok ne završi.
	var time := INF
	var splits := PackedFloat64Array()


class Standing:
	extends RefCounted
	var name := ""
	var time := 0.0
	var missed := 0
	var player := false


class Result:
	extends RefCounted
	var race_id := ""
	var time := 0.0
	var missed := 0
	var medal: Medal = Medal.NONE
	var rank := 1
	var record := false
	## INF bez rekorda.
	var previous_best := INF
	var standings: Array[Standing] = []
	var splits := PackedFloat64Array()


class Event:
	extends RefCounted
	var kind: EventKind
	## BEEP: zadnji, dulji znak na samom startu.
	var final := false
	## GATE i SPLIT.
	var index := -1
	var ok := true
	## SPLIT: vrijeme s kaznama i razlika prema rekordu (NAN bez rekorda).
	var time := 0.0
	var delta := NAN
	var result: Result

	func _init(event_kind: EventKind) -> void:
		kind = event_kind


class Snapshot:
	extends RefCounted
	## RaceData iz planina.json.
	var race := {}
	var phase: Phase = Phase.COUNTDOWN
	## Sekunde do starta u odbrojavanju.
	var countdown := COUNTDOWN
	var elapsed := 0.0
	var player := Racer.new()
	var opponents: Array[Racer] = []
	## Razlika prema rekordu na zadnjem prolazu; NAN ako je nema.
	var split_delta := NAN
	## Trenutni poredak igrača (1 = prvi).
	var rank := 1
	## null kad se duh ne prikazuje.
	var ghost: Ghost.Pose


## Protivnik s vlastitim satom i pratiocem vrata.
class Opponent:
	extends RefCounted
	var racer := Racer.new()
	## Vrijeme s kaznama na svakim vratima; INF dok nisu prijeđena.
	var gate_times := PackedFloat64Array()
	var _skier: AutoSkier
	var _driver: AiDriver
	var _tracker: CourseTracker
	var _clock := 0.0
	var _splits: Array
	var _penalty := 0.0

	func _init(race: Dictionary, m: Mountain, cfg: Dictionary, index: int, difficulty: Difficulty) -> void:
		var entry := FIELD[index]
		var start: Dictionary = race["start"]
		var h: float = start["heading"]
		var x: float = start["x"] + cos(h) * entry[2]
		var z: float = start["z"] - sin(h) * entry[2]
		var level: String = ["easy", "medium", "hard"][difficulty]
		var sim := SkierSim.new(m, cfg)
		sim.reset(x, z, h)
		_driver = AiDriver.new(m, race, cfg, SKILLS[difficulty][index], RaceRandom.hash_text("%s/%s/%s" % [race["id"], level, entry[0]]), x, z)
		_skier = AutoSkier.new(sim, _driver.drive)
		_tracker = CourseTracker.new(race)
		_tracker.place(x, z)
		_tracker.gate_passed.connect(_on_gate)
		_tracker.finish_crossed.connect(_on_finish)
		_clock = -float(entry[3]) - COUNTDOWN
		_splits = race["splits"]
		_penalty = race["missPenalty"]
		gate_times.resize((race["gates"] as Array).size())
		gate_times.fill(INF)
		racer.id = "protivnik-%d" % (index + 1)
		racer.name = entry[0]
		racer.color = entry[1]
		racer.state = sim.state

	## `dt` teče od početka odbrojavanja; vožnja počinje kad vlastiti sat prijeđe nulu.
	func update(dt: float) -> void:
		var before := _clock
		_clock += dt
		var go := minf(dt, _clock)
		if go <= 0.0 or (before > 0.0 and is_finite(racer.time) and racer.state.speed < 0.05):
			return
		_skier.update(go)
		_tracker.move(racer.state.pos.x, racer.state.pos.z, _clock, go)

	func _on_gate(index: int, ok: bool, time: float) -> void:
		racer.next_gate = index + 1
		if not ok:
			racer.missed += 1
		gate_times[index] = time + racer.missed * _penalty
		if _splits.has(float(index)):
			racer.splits.append(gate_times[index])

	func _on_finish(time: float) -> void:
		racer.time = time + racer.missed * _penalty


## Isto polje protivnika odvozi se unaprijed u pozadinskoj niti. Vožnje su determinističke pa sjena daje točna konačna
## vremena, a poredak i rezultati potpuni su i kad je igrač ispred protivnika.
class Shadow:
	extends RefCounted
	const LIMIT := 240.0
	const BATCH := 30

	var _field: Array[Opponent] = []
	var _times: Array[PackedFloat64Array] = []
	var _lock := Mutex.new()
	var _task := -1
	var _stop := false

	func _init(field: Array[Opponent]) -> void:
		_field = field
		_publish()

	func start() -> void:
		_task = WorkerThreadPool.add_task(_run, false, "sjena utrke")

	func _run() -> void:
		var time := 0.0
		var running := true
		while running and time < LIMIT and not _stop:
			for k in BATCH:
				running = false
				for o in _field:
					if not is_finite(o.racer.time):
						o.update(AutoSkier.TICK)
						running = true
				time += AutoSkier.TICK
			_publish()

	func _publish() -> void:
		var copy: Array[PackedFloat64Array] = []
		for o in _field:
			copy.append(o.gate_times.duplicate())
		_lock.lock()
		_times = copy
		_lock.unlock()

	func gate_time(opponent: int, gate: int) -> float:
		_lock.lock()
		var t := _times[opponent][gate]
		_lock.unlock()
		return t

	## Čeka kraj svih vožnji; dopušteno je pozvati više puta.
	func complete() -> Array[Opponent]:
		if _task >= 0:
			WorkerThreadPool.wait_for_task_completion(_task)
			_task = -1
		return _field

	func stop() -> void:
		_stop = true
		complete()


var snapshot := Snapshot.new()

var _race := {}
var _field: Array[Opponent] = []
var _shadow: Shadow
var _tracker: CourseTracker
var _recorder := Ghost.Recorder.new()
var _ghost: Ghost
var _best := INF
var _best_times := PackedFloat64Array()
var _splits: Array
var _penalty := 0.0
var _events: Array[Event] = []
var _beep := 3
var _placed := false
var _recorded: Ghost


## `ghost` je duh koji se prikazuje (ili null), `best` osobni rekord s kaznama (INF bez rekorda), a `best_run` vožnja prema
## kojoj se računaju razlike na prolazima; može postojati i kad se duh ne prikazuje.
func _init(mountain: Mountain, race: Dictionary, difficulty: Difficulty, cfg: Dictionary, player_name: String,
		ghost: Ghost = null, best := INF, best_run: Ghost = null) -> void:
	_race = race
	_ghost = ghost
	_best = best
	_splits = race["splits"]
	_penalty = race["missPenalty"]
	_field = build_field(mountain, race, difficulty, cfg)
	_shadow = Shadow.new(build_field(mountain, race, difficulty, cfg))
	_shadow.start()
	_tracker = CourseTracker.new(race)
	_tracker.gate_passed.connect(_on_gate)
	_tracker.finish_crossed.connect(_on_finish)
	if best_run != null:
		_best_times = best_run.splits(race)
	snapshot.race = race
	if ghost != null:
		snapshot.ghost = Ghost.Pose.new()
		ghost.pose_at(0.0, snapshot.ghost)
	for o in _field:
		snapshot.opponents.append(o.racer)
	var start: Dictionary = race["start"]
	var idle := SkierSim.new(mountain, cfg)
	idle.reset(start["x"], start["z"], start["heading"])
	snapshot.player.id = "igrac"
	snapshot.player.name = player_name
	snapshot.player.color = Color8(0xd8, 0x40, 0x2a)
	snapshot.player.state = idle.state


func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE and _shadow != null:
		_shadow.stop()


static func build_field(mountain: Mountain, race: Dictionary, difficulty: Difficulty, cfg: Dictionary) -> Array[Opponent]:
	var out: Array[Opponent] = []
	for i in FIELD.size():
		out.append(Opponent.new(race, mountain, cfg, i, difficulty))
	return out


static func medal_for(time: float, medals: Dictionary) -> Medal:
	if time <= float(medals["gold"]):
		return Medal.GOLD
	if time <= float(medals["silver"]):
		return Medal.SILVER
	return Medal.BRONZE if time <= float(medals["bronze"]) else Medal.NONE


## Poziva se jednom po okviru, nakon pomaka igrača.
func update(dt: float, player: SkierState) -> void:
	snapshot.player.state = player
	if not _placed:
		_placed = true
		_tracker.place(player.pos.x, player.pos.z)
	for o in _field:
		o.update(dt)
	if snapshot.phase == Phase.COUNTDOWN:
		_count(dt, player)
	elif snapshot.phase == Phase.RUNNING:
		snapshot.elapsed += dt
		_recorder.sample(snapshot.elapsed, player)
		_tracker.move(player.pos.x, player.pos.z, snapshot.elapsed, dt)
	if _ghost != null:
		_ghost.pose_at(snapshot.elapsed, snapshot.ghost)


## Događaji od zadnjeg poziva.
func drain_events() -> Array[Event]:
	if _events.is_empty():
		return _events
	var out := _events
	_events = []
	return out


## Duh ove vožnje, nakon cilja; prije toga null.
func recorded_ghost() -> Ghost:
	return _recorded


func dispose() -> void:
	_shadow.stop()
	_events = []
	_field.clear()


func _count(dt: float, player: SkierState) -> void:
	snapshot.countdown -= dt
	while _beep > 0 and snapshot.countdown <= _beep:
		_events.append(Event.new(EventKind.BEEP))
		_beep -= 1
	if snapshot.countdown > 0.0:
		return
	snapshot.countdown = 0.0
	snapshot.phase = Phase.RUNNING
	var go := Event.new(EventKind.BEEP)
	go.final = true
	_events.append(go)
	_tracker.place(player.pos.x, player.pos.z)
	_recorder.sample(0.0, player)


func _on_gate(index: int, ok: bool, time: float) -> void:
	var p := snapshot.player
	p.next_gate = index + 1
	if not ok:
		p.missed += 1
	var total := time + p.missed * _penalty
	var gate := Event.new(EventKind.GATE)
	gate.index = index
	gate.ok = ok
	_events.append(gate)
	snapshot.rank = _rank_at(index, total)
	if not _splits.has(float(index)):
		return
	var k := p.splits.size()
	p.splits.append(total)
	snapshot.split_delta = total - _best_times[k] if k < _best_times.size() else NAN
	var split := Event.new(EventKind.SPLIT)
	split.index = index
	split.time = total
	split.delta = snapshot.split_delta
	_events.append(split)


## Poredak na istim vratima; protivnik koji ih još nije prošao uzima se iz unaprijed odvožene sjene.
func _rank_at(index: int, total: float) -> int:
	var rank := 1
	for i in _field.size():
		var t := _field[i].gate_times[index]
		if not is_finite(t):
			t = _shadow.gate_time(i, index)
		if t < total:
			rank += 1
	return rank


func _on_finish(time: float) -> void:
	var p := snapshot.player
	var r := Result.new()
	r.time = time + p.missed * _penalty
	r.missed = p.missed
	# Tek više od trećine propuštenih vrata poništava vožnju; manji promašaji koštaju samo vremena.
	var valid := p.missed <= (_race["gates"] as Array).size() / 3.0
	p.time = r.time
	snapshot.elapsed = time
	snapshot.phase = Phase.FINISHED if valid else Phase.DISQUALIFIED
	var early := _shadow.complete()
	for i in _field.size():
		var o := _field[i].racer if is_finite(_field[i].racer.time) else early[i].racer
		if is_finite(o.time):
			r.standings.append(_standing(o, false))
	r.standings.append(_standing(p, true))
	r.standings.sort_custom(func(a: Standing, b: Standing) -> bool:
		if not valid and a.player != b.player:
			return b.player
		return a.time < b.time)
	for i in r.standings.size():
		if r.standings[i].player:
			r.rank = i + 1
	snapshot.rank = r.rank
	r.race_id = _race["id"]
	r.medal = medal_for(r.time, _race["medals"]) if valid else Medal.NONE
	r.previous_best = _best
	r.record = valid and r.time < _best
	r.splits = p.splits.duplicate()
	_recorded = _recorder.ghost(r.race_id, r.time)
	var done := Event.new(EventKind.FINISH)
	done.result = r
	_events.append(done)


static func _standing(racer: Racer, player: bool) -> Standing:
	var s := Standing.new()
	s.name = racer.name
	s.time = racer.time
	s.missed = racer.missed
	s.player = player
	return s
