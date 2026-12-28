class_name Tutorial
extends RefCounted
## Obuka: niz vježbi koje igra prepoznaje iz stvarnog gibanja skijaša, a ne iz pritisnutih tipki.

enum Outcome { NONE, STEP, DONE }

const KEYS: Array[String] = [
	"tutorial.pole", "tutorial.glide", "tutorial.wedge", "tutorial.wedgeTurn", "tutorial.parallel",
	"tutorial.carve", "tutorial.tuck", "tutorial.hockey", "tutorial.jump", "tutorial.lift",
]

var index := 0
var progress := 0.0
var key: String:
	get:
		return KEYS[mini(index, KEYS.size() - 1)]


func update(dt: float, s: SkierState, i: SkiInput, on_lift: bool) -> Outcome:
	if index >= KEYS.size():
		return Outcome.NONE
	progress = minf(1.0, progress + _gain(dt, s, i, on_lift))
	if progress < 1.0:
		return Outcome.NONE
	index += 1
	progress = 0.0
	return Outcome.DONE if index >= KEYS.size() else Outcome.STEP


func _gain(dt: float, s: SkierState, i: SkiInput, on_lift: bool) -> float:
	var skiing := s.mode == SkierState.Mode.SKI
	var turning := absf(i.steer)
	match index:
		0: return (dt / 2.0 if s.pole_phase > 0.0 else 0.0) + (dt / 2.0 if skiing and s.speed > 3.0 else 0.0)
		1: return dt / 3.0 if skiing and s.speed > 3.5 else 0.0
		2: return dt / 2.5 if skiing and s.wedge > 0.4 else 0.0
		3: return dt / 3.0 if s.wedge > 0.3 and turning > 0.3 else 0.0
		4: return dt / 5.0 if skiing and s.speed > 4.0 and s.wedge < 0.3 and turning > 0.35 else 0.0
		5: return dt / 2.5 if skiing and s.speed > 6.0 and s.carve > 0.45 else 0.0
		6: return dt / 2.5 if skiing and s.speed > 5.0 and s.tuck > 0.6 else 0.0
		7: return dt / 0.8 if i.brake > 0.5 and s.skid > 0.3 else 0.0
		8: return 1.0 if s.mode == SkierState.Mode.AIR and s.air_time > 0.18 else 0.0
		9: return 1.0 if on_lift else 0.0
	return 0.0
