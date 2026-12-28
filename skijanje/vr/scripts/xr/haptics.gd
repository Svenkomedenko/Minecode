class_name Haptics
extends RefCounted
## Titranje ručica: stalna podloga pod skijama i kratki događaji. Najviše 30 poziva u sekundi za obje ruke zajedno.

enum Hand { LEFT, RIGHT }

const SLOT := 1.0 / 26.0
const PULSE := 0.09
const BUDGET_RATE := 30.0

## 0..1
var intensity := 0.8
var calls := 0

var _slot := 0.0
var _next := Hand.LEFT
var _budget := 4.0
var _mode := SkierState.Mode.SKI
var _quiet: Array[float] = [0.0, 0.0]
var _random := RandomNumberGenerator.new()


## Poziva se jednom u okviru; doskok i pad prepoznaje sam.
func update(dt: float, state: SkierState) -> void:
	_budget = minf(_budget + dt * BUDGET_RATE, 4.0)
	_quiet[0] = maxf(0.0, _quiet[0] - dt)
	_quiet[1] = maxf(0.0, _quiet[1] - dt)
	if state.mode == SkierState.Mode.FALLEN and _mode != SkierState.Mode.FALLEN:
		both(70.0, 0.9, 0.3)
	elif state.landing > 1.2:
		both(80.0, clampf(state.landing / 8.0, 0.2, 0.9), 0.1)
	_mode = state.mode
	_slot += dt
	if _slot < SLOT or _budget < 2.0:
		return
	_slot = minf(_slot - SLOT, SLOT)
	var hand := _next
	_next = Hand.RIGHT if hand == Hand.LEFT else Hand.LEFT
	if _quiet[hand] > 0.0:
		return
	var amplitude := texture(state, hand)
	if amplitude > 0.012:
		_pulse(hand, _frequency(state), amplitude, PULSE)


## Jačina stalnog titranja za ruku, prije množenja postavkom.
func texture(state: SkierState, hand: Hand) -> float:
	if state.mode != SkierState.Mode.SKI or state.speed < 0.6:
		return 0.0
	var s := state.surface
	var pace := smoothstep(0.5, 16.0, state.speed)
	# Led zvecka nepravilno, brazde zuje jednolično, pršić se jedva osjeti.
	var base := 0.07 * s.groomed + 0.03 * s.powder + (0.04 + 0.16 * _random.randf()) * s.ice + 0.5 * s.rock
	# U desnom zavoju vanjska je lijeva ruka.
	var turn := state.left.edge + state.right.edge
	var outer := smoothstep(0.0, 0.5, turn if hand == Hand.LEFT else -turn)
	var work := (0.26 * state.carve + 0.18 * state.skid) * lerpf(0.2, 1.0, outer)
	return clampf((base + work) * pace + 0.12 * state.wedge * pace, 0.0, 0.7)


static func _frequency(state: SkierState) -> float:
	var s := state.surface
	return clampf(lerpf(lerpf(160.0, 60.0, s.powder), 230.0, s.ice) + 60.0 * state.carve, 50.0, 300.0)


func pole_plant(hand: Hand, strength := 0.6) -> void:
	event(hand, 210.0, 0.25 + 0.5 * strength, 0.03)


func gate_hit(hand: Hand) -> void:
	event(hand, 130.0, 0.8, 0.07)


func click(hand: Hand) -> void:
	event(hand, 250.0, 0.35, 0.015)


func both(frequency: float, amplitude: float, seconds: float) -> void:
	event(Hand.LEFT, frequency, amplitude, seconds)
	event(Hand.RIGHT, frequency, amplitude, seconds)


## Događaj ima prednost: podloga za tu ruku utihne dok traje.
func event(hand: Hand, frequency: float, amplitude: float, seconds: float) -> void:
	if _budget < 1.0:
		return
	_quiet[hand] = seconds + 0.02
	_pulse(hand, frequency, amplitude, seconds)


func _pulse(hand: Hand, frequency: float, amplitude: float, seconds: float) -> void:
	if intensity <= 0.0:
		return
	_budget -= 1.0
	calls += 1
	_send(&"left_hand" if hand == Hand.LEFT else &"right_hand", frequency, clampf(amplitude * intensity, 0.0, 1.0), seconds)


## Odvojeno da testovi mogu brojiti pozive bez uređaja.
func _send(tracker: StringName, frequency: float, amplitude: float, seconds: float) -> void:
	if XRServer.primary_interface != null:
		XRServer.primary_interface.trigger_haptic_pulse("haptic", tracker, frequency, amplitude, seconds, 0.0)
