class_name SkierState
extends RefCounted
## Stanje skijaša za prikaz, zvuk i utrke. Popunjava ga `SkierSim`; ostali ga samo čitaju.
## Vektori su 32-bitni i služe potrošačima; model računa u vlastitim 64-bitnim brojevima.

enum Mode { SKI, AIR, FALLEN, LIFT }
enum FallReason { NONE, LANDING, TREE, ROCK, EDGE, NET, PROP }


class SkiPose:
	extends RefCounted
	var pos := Vector3.ZERO
	var heading := 0.0
	## Kut rubljenja, + desno.
	var edge := 0.0
	## 0..1 udio opterećenja.
	var load := 0.5


class Surface:
	extends RefCounted
	## Udio uređene podloge 0..1 (mekan prijelaz na rubu staze).
	var groomed := 1.0
	## 0..1 dubok snijeg izvan staza.
	var powder := 0.0
	var ice := 0.0
	var rock := 0.0
	## Metri do ruba staze, pozitivno na stazi (ograničeno na ±32).
	var sdf := 32.0
	## Bočni pomak od osi staze u metrima.
	var lateral := 0.0


var mode: Mode = Mode.SKI
## Točka na snijegu između skija.
var pos := Vector3.ZERO
var vel := Vector3.ZERO
## Iznos brzine u m/s.
var speed := 0.0
## Smjer skija (yaw) i nagib cijelog tijela u zavoju (+ desno).
var heading := 0.0
var lean := 0.0
## Nagib skija: + je vrh gore, odnosno desni bok dolje.
var pitch := 0.0
var roll := 0.0
var normal := Vector3.UP
## 0..1 stvarno stanje za animaciju.
var tuck := 0.0
var wedge := 0.0
var crouch := 0.0
## Kut između skija i smjera gibanja, rad.
var slip := 0.0
## Bočno proklizavanje i carving, 0..1.
var skid := 0.0
var carve := 0.0
## Okomito opterećenje u g (1 = mirno).
var load := 1.0
var surface := Surface.new()
var air_time := 0.0
## Brzina udarca zadnjeg doskoka (m/s), 0 ako ga u ovom pozivu nije bilo.
var landing := 0.0
var fall_reason: FallReason = FallReason.NONE
var fall_time := 0.0
## Faza zamaha štapovima 0..1, 0 kad ga nema.
var pole_phase := 0.0
var left := SkiPose.new()
var right := SkiPose.new()
var distance := 0.0
