class_name OneEuro
extends RefCounted
## Filtar „1 €“: miran signal čisti jako, a brz pokret propušta gotovo bez kašnjenja.

var value := 0.0
## Zaglađena brzina promjene, u jedinicama signala po sekundi.
var rate := 0.0

var _min_cutoff: float
var _beta: float
var _rate_cutoff: float
var _previous := 0.0
var _ready := false


func _init(min_cutoff: float, beta: float, rate_cutoff := 6.0) -> void:
	_min_cutoff = min_cutoff
	_beta = beta
	_rate_cutoff = rate_cutoff


func reset(to: float) -> void:
	value = to
	_previous = to
	rate = 0.0
	_ready = true


## Sljedeći uzorak postaje početno stanje.
func forget() -> void:
	value = 0.0
	rate = 0.0
	_ready = false


## Pomiče stanje bez traga u brzini; koristi se kad se pomakne ishodište mjerenja.
func shift(by: float) -> void:
	value += by
	_previous += by


func update(sample: float, dt: float) -> float:
	if not _ready:
		reset(sample)
		return value
	if dt <= 0.0:
		return value
	rate += ((sample - _previous) / dt - rate) * _alpha(_rate_cutoff, dt)
	_previous = sample
	value += (sample - value) * _alpha(_min_cutoff + _beta * absf(rate), dt)
	return value


static func _alpha(cutoff: float, dt: float) -> float:
	var r := TAU * cutoff * dt
	return r / (r + 1.0)
