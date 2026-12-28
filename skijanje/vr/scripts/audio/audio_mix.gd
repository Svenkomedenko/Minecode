class_name AudioMix
extends RefCounted
## Preslikavanje stanja vožnje u jačine i brzine petlji. Doslovan prijenos `web/src/audio/mix.ts`; jednakost provjerava
## `tests/sucelje/test_zvuk.gd` prema vrijednostima koje je izračunao izvornik.

enum Loop { GLIDE, CARVE, SKID, ICE, POWDER, WEDGE, WIND_SOFT, WIND_STRONG, RUSH, STORM, STATION, GONDOLA, VILLAGE }

const LOOPS: Array[String] = [
	"klizanje", "rezanje", "struganje", "struganje-led", "prsic", "plug",
	"vjetar-blag", "vjetar-jak", "brzina", "oluja", "postaja", "gondola", "selo",
]
const VILLAGE_TOP := 1300.0
const VILLAGE_FLOOR := 1215.0
const STATION_RANGE := 48.0
## Slobodna vožnja traje najdulje pa se skladbe izmjenjuju da se ista ne vrti pola sata.
const PLAYLISTS := {
	"menu": ["glazba-izbornik"],
	"free": ["glazba-voznja", "glazba-izbornik", "glazba-voznja", "glazba-noc"],
	"race": ["glazba-utrka"],
	"night": ["glazba-noc", "glazba-izbornik"],
}

# ulaz
var speed := 0.0
var groomed := 1.0
var powder := 0.0
var ice := 0.0
var rock := 0.0
var skid := 0.0
var carve := 0.0
var wedge := 0.0
var tuck := 0.0
var load := 1.0
var mode := SkierState.Mode.SKI
var air_time := 0.0
var altitude := 2000.0
var snowing := false
var night := false
var lift_phase := LiftKinematics.Phase.NONE
## „chair“, „gondola“, „tbar“ ili prazno.
var lift_kind := ""
var lift_distance := 1e6
var paused := true
var menu := true

# izlaz
var gain := PackedFloat32Array()
var rate := PackedFloat32Array()
var snow_cutoff := 8000.0
var air_cutoff := 12000.0


func _init() -> void:
	gain.resize(LOOPS.size())
	rate.resize(LOOPS.size())
	rate.fill(1.0)


static func _smooth(x: float, lo: float, hi: float) -> float:
	var t := clampf((x - lo) / (hi - lo), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)


func compute() -> void:
	gain.fill(0.0)
	var v := speed
	var pace := clampf(v / 28.0, 0.0, 1.0)
	rate[Loop.GLIDE] = 0.8 + 0.5 * pace
	rate[Loop.CARVE] = 0.84 + 0.3 * pace + 0.08 * clampf(load - 1.0, 0.0, 1.0)
	rate[Loop.SKID] = 0.8 + 0.4 * pace
	rate[Loop.ICE] = 0.86 + 0.28 * pace - 0.18 * clampf(rock, 0.0, 1.0)
	rate[Loop.POWDER] = 0.8 + 0.4 * pace
	rate[Loop.WEDGE] = 0.82 + 0.35 * pace
	rate[Loop.WIND_STRONG] = 0.85 + 0.35 * pace
	rate[Loop.RUSH] = 0.82 + 0.45 * pace
	rate[Loop.STATION] = 1.04 if lift_phase == LiftKinematics.Phase.RIDING else 1.0
	# Spora skija zvuči tupo, brza oštro; bez filtra bi tiho klizanje bilo samo stišana verzija brzog.
	snow_cutoff = 2200.0 + 14000.0 * _smooth(v, 1.0, 20.0)
	air_cutoff = 14000.0

	if menu:
		gain[Loop.WIND_SOFT] = 0.45
		gain[Loop.VILLAGE] = 0.5
		if snowing:
			gain[Loop.STORM] = 0.15
		return
	if paused:
		return

	var riding := lift_phase == LiftKinematics.Phase.RIDING or lift_phase == LiftKinematics.Phase.UNLOADING
	var cabin := riding and lift_kind == "gondola"
	var on_lift := mode == SkierState.Mode.LIFT
	var towed := on_lift and riding and lift_kind == "tbar"
	if mode == SkierState.Mode.SKI or mode == SkierState.Mode.FALLEN or towed:
		_snow(v, towed)
	_air(v, on_lift, cabin)

	# žičara i selo
	var near := clampf(1.0 - lift_distance / STATION_RANGE, 0.0, 1.0)
	var station := near * near
	# U vožnji je najbliži izvor obično stup, a ne pogon postaje.
	if lift_phase == LiftKinematics.Phase.RIDING:
		station *= 0.35
	elif on_lift:
		station = maxf(station, 0.7)
	gain[Loop.STATION] = station * (0.5 if cabin else 1.0)
	gain[Loop.GONDOLA] = 1.0 if cabin else 0.0


func _snow(v: float, towed: bool) -> void:
	var contact := sqrt(clampf(load / 1.4, 0.0, 1.0)) * 1.12
	var soft := clampf(powder, 0.0, 1.0)
	var hard := clampf(ice, 0.0, 1.0) * (1.0 - soft)
	var firm := 1.0 - soft - hard
	if mode == SkierState.Mode.FALLEN:
		# Tijelo klizi po snijegu: mek šum bez rubnika.
		var slide := _smooth(v, 0.5, 9.0)
		gain[Loop.SKID] = 0.45 * slide * (firm + hard)
		gain[Loop.POWDER] = 0.7 * slide
		return
	if v <= 0.15 and not towed:
		return
	var move := 0.35 if towed else (1.0 - exp(-v / 6.0)) * _smooth(v, 0.15, 1.2)
	var slip := 0.0 if towed else clampf(skid, 0.0, 1.0) * _smooth(v, 1.0, 9.0)
	var cut := 0.0 if towed else clampf(carve, 0.0, 1.0) * _smooth(v, 3.0, 13.0)
	var plough := clampf(wedge, 0.0, 1.0) * _smooth(v, 0.5, 6.0)
	var press := lerpf(0.75, 1.2, clampf((load - 0.6) / 1.6, 0.0, 1.0))
	gain[Loop.GLIDE] = contact * move * (firm + 0.6 * hard + 0.12 * soft) * (1.0 - 0.45 * maxf(slip, cut))
	gain[Loop.CARVE] = contact * press * cut * (firm + 0.45 * hard + 0.15 * soft) * (1.0 - 0.6 * slip)
	gain[Loop.SKID] = contact * press * slip * (firm + 0.25 * hard + 0.2 * soft)
	gain[Loop.ICE] = contact * press * maxf(hard * maxf(slip, maxf(0.4 * cut, 0.6 * plough)), clampf(rock, 0.0, 1.0) * move)
	gain[Loop.POWDER] = contact * soft * move * (0.6 + 0.5 * maxf(slip, cut))
	gain[Loop.WEDGE] = contact * plough * (1.0 - 0.8 * soft) * (1.0 - 0.6 * slip)


## Glasnoća zraka raste s kvadratom brzine, kao i sam otpor.
func _air(v: float, on_lift: bool, cabin: bool) -> void:
	var storm := 1.0 if snowing else 0.0
	var calm := 0.3 if night else 0.4
	var lifted := _smooth(air_time, 0.08, 0.7) if mode == SkierState.Mode.AIR else 0.0
	var shelter := 0.18 if cabin else 1.0
	var flow := 0.0 if on_lift else clampf((v / 31.0) * (v / 31.0), 0.0, 1.0)
	gain[Loop.WIND_SOFT] = shelter * (1.0 - 0.5 * storm) * (calm + (0.2 if on_lift else 0.45 * _smooth(v, 2.0, 12.0))) * (1.0 - 0.55 * flow)
	gain[Loop.WIND_STRONG] = shelter * clampf(0.95 * flow + 0.3 * lifted + 0.12 * storm, 0.0, 1.0)
	gain[Loop.RUSH] = 0.0 if on_lift else clampf(pow(_smooth(v, 9.0, 33.0), 1.3) * (0.85 + 0.15 * clampf(tuck, 0.0, 1.0)) + 0.12 * lifted, 0.0, 1.0)
	gain[Loop.STORM] = shelter * storm * 0.75
	if cabin:
		air_cutoff = 750.0
	gain[Loop.VILLAGE] = (1.0 - _smooth(altitude, VILLAGE_FLOOR, VILLAGE_TOP)) * (1.0 - 0.7 * storm) * (1.0 - 0.8 * flow) * (0.3 if cabin else 1.0)


## Vremenska konstanta prijelaza (s): snijeg prati skije, zrak i okolina teku sporo.
static func loop_tau(loop: int, rising: bool) -> float:
	if loop <= Loop.WEDGE:
		return 0.045 if rising else 0.09
	if loop <= Loop.RUSH:
		return 0.18 if rising else 0.3
	return 0.5


## Žičara i noć imaju mirniju glazbu; utrka i izbornik uvijek zadržavaju svoju. Prazno je tišina.
static func playlist(context: String, at_night: bool, lift_seconds: float) -> String:
	if context == "none":
		return ""
	if context != "free":
		return context
	return "night" if at_night or lift_seconds > 4.0 else "free"


## Klizač 0..1 u jačinu; blago zakrivljeno jer uho glasnoću čuje logaritamski.
static func volume_curve(x: float) -> float:
	return pow(clampf(x, 0.0, 1.0), 1.5)
