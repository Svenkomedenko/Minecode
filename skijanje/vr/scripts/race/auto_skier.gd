class_name AutoSkier
extends RefCounted
## Skijaš kojim upravlja računalo. Odluke donosi točno 60 puta u sekundi bez obzira na osvježavanje zaslona, pa isti
## protivnik uvijek odvozi istu vožnju, a položaj između odluka ipak teče glatko.

const TICK := 1.0 / 60.0

var sim: SkierSim
var state: SkierState
## Poziv oblika (SkierState, float dt, SkiInput out). Callable ne drži vlasnika, pa nema kružnih referenci.
var _drive: Callable
var _input := SkiInput.new()
var _left := 0.0


func _init(skier: SkierSim, drive: Callable) -> void:
	sim = skier
	state = skier.state
	_drive = drive


func update(dt: float) -> void:
	var rest := minf(dt, 0.25)
	while rest > 1e-9:
		if _left <= 1e-9:
			_left = TICK
			if state.mode == SkierState.Mode.FALLEN:
				sim.recover()
			_drive.call(state, TICK, _input)
		var step := minf(rest, _left)
		sim.update(step, _input)
		_left -= step
		rest -= step
