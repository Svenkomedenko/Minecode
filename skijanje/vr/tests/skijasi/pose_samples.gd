class_name PoseSamples
extends RefCounted
## Stanja skijaša za provjere i galeriju.

const STATES := {
	"mirno": {},
	"spust": { "speed": 14.0 },
	"plug": { "speed": 5.0, "wedge": 1.0 },
	"zavoj": { "speed": 16.0, "lean": 0.7 },
	"cucanj": { "speed": 25.0, "tuck": 1.0 },
	"skok": { "speed": 15.0, "mode": SkierState.Mode.AIR, "air_time": 1.0 },
	"udar": { "speed": 12.0, "load": 3.0, "crouch": 1.0 },
	"odguraj": { "speed": 2.0, "pole_phase": 0.4 },
	"pad": { "mode": SkierState.Mode.FALLEN },
	"kotrljanje": { "speed": 12.0, "mode": SkierState.Mode.FALLEN },
}


static func state(changes: Dictionary, at := Vector3.ZERO) -> SkierState:
	var s := SkierState.new()
	for key: String in changes:
		s.set(key, changes[key])
	s.pos = at
	s.vel = Vector3(0.0, 0.0, -s.speed)
	for i in 2:
		var k := -1.0 if i == 0 else 1.0
		var ski := s.left if i == 0 else s.right
		ski.pos = at + Vector3((0.13 + 0.12 * s.wedge) * k, 0.0, 0.0)
		ski.heading = s.wedge * 0.4 * k
		ski.edge = s.lean - s.wedge * 0.25 * k
	return s
