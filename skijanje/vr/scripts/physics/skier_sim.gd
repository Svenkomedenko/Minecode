class_name SkierSim
extends RefCounted
## Model skijaša, prijenos `web/src/physics/skier.ts`. Nazivi i redoslijed računa isti su kao ondje da se izmjene
## mogu prenijeti usporedbom datoteka; razlike postoje samo zbog brzine GDScripta i navedene su uz kod.
##
## Predznaci: + je udesno (rubnik, nagib, skretanje, kut proklizavanja), dok je `heading` yaw (+ ulijevo).
## Okvir skije na padini: n normala, f smjer skija u tangentnoj ravnini, r = f x n (udesno).

## Stalni korak integracije.
const STEP := 1.0 / 120.0
const H := STEP
## Prepreke i mreže u blizini osvježavaju se rjeđe; za 12 koraka skijaš prijeđe najviše 4,2 m.
const NEAR_STEPS := 12
const NEAR_RADIUS := 6.0
const MAX_FRAME := 0.25

const SKI := SkierState.Mode.SKI
const AIR := SkierState.Mode.AIR
const FALLEN := SkierState.Mode.FALLEN
const LIFT := SkierState.Mode.LIFT

var state := SkierState.new()

# Konstante iz fizika.json. Naziv člana bez `c_` je ključ u datoteci, pa ih `_read_constants` popunjava sam;
# rječnik bi u svakom koraku stajao višestruko više od člana s tipom.
var c_gravity := 0.0
var c_mass := 0.0
var c_air_density := 0.0
var c_cda_upright := 0.0
var c_cda_tuck := 0.0
var c_cda_crouch := 0.0
var c_max_speed := 0.0
var c_mu_groomed := 0.0
var c_mu_ice := 0.0
var c_mu_powder := 0.0
var c_mu_rock := 0.0
var c_mu_speed_groomed := 0.0
var c_mu_speed_ice := 0.0
var c_mu_speed_powder := 0.0
var c_mu_carve := 0.0
var c_mu_static := 0.0
var c_mu_backward := 0.0
var c_mu_wedge := 0.0
var c_mu_wedge_speed := 0.0
var c_sidecut_radius := 0.0
var c_min_carve_radius := 0.0
var c_powder_radius_scale := 0.0
var c_carve_efficiency := 0.0
var c_skid_efficiency := 0.0
var c_skid_efficiency_speed := 0.0
var c_carve_overdrive := 0.0
var c_ice_overdrive := 0.0
var c_carve_slip_limit := 0.0
var c_carve_speed_low := 0.0
var c_carve_speed_high := 0.0
var c_edge_skid := 0.0
var c_edge_carve := 0.0
var c_edge_brake := 0.0
var c_edge_max := 0.0
var c_edge_engage_low := 0.0
var c_edge_engage_high := 0.0
var c_edge_traverse := 0.0
var c_edge_rate_slow := 0.0
var c_edge_rate_fast := 0.0
var c_edge_rate_speed := 0.0
var c_edge_response := 0.0
var c_powder_edge_slow := 0.0
var c_angulation := 0.0
var c_lean_max := 0.0
var c_lean_time := 0.0
var c_grip_bias := 0.0
var c_grip_min := 0.0
var c_grip_groomed := 0.0
var c_grip_ice := 0.0
var c_grip_powder := 0.0
var c_grip_rock := 0.0
var c_grip_kinetic := 0.0
var c_grip_kinetic_slip := 0.0
var c_grip_wedge := 0.0
var c_grip_time := 0.0
var c_slip_angle_slow := 0.0
var c_slip_angle_fast := 0.0
var c_slip_angle_speed := 0.0
var c_slip_angle_brake := 0.0
var c_slip_time := 0.0
var c_turn_rate_skid := 0.0
var c_min_skid_radius := 0.0
var c_turn_rate_align := 0.0
var c_turn_rate_brake := 0.0
var c_step_turn_rate := 0.0
var c_step_turn_speed := 0.0
var c_wedge_radius := 0.0
var c_wedge_turn_accel := 0.0
var c_wedge_angle := 0.0
var c_steer_time := 0.0
var c_edge_time := 0.0
var c_wedge_time := 0.0
var c_brake_time := 0.0
var c_tuck_time := 0.0
var c_tuck_turn_loss := 0.0
var c_pole_period := 0.0
var c_pole_accel := 0.0
var c_pole_max_speed := 0.0
var c_load_time := 0.0
var c_load_absorb := 0.0
var c_takeoff_load := 0.0
var c_takeoff_gap := 0.0
var c_wall_rise := 0.0
var c_jump_speed_min := 0.0
var c_jump_speed_max := 0.0
var c_crouch_time := 0.0
var c_coyote_time := 0.0
var c_air_turn_rate := 0.0
var c_air_steer_accel := 0.0
var c_landing_soft := 0.0
var c_landing_fall := 0.0
var c_landing_loss := 0.0
var c_edge_catch_speed := 0.0
var c_body_radius := 0.0
var c_bump_speed := 0.0
var c_bump_restitution := 0.0
var c_net_radius := 0.0
var c_net_height := 0.0
var c_net_fall_speed := 0.0
var c_fall_friction := 0.0
var c_fall_friction_growth := 0.0
var c_stand_up_delay := 0.0
var c_hold_speed := 0.0
var c_stance_width := 0.0
var c_ski_length := 0.0
var c_powder_sink := 0.0

var _m: Mountain
var _limit := 0.0

# Prigušenja, izračunata jednom.
var _k_steer := 0.0
var _k_edge := 0.0
var _k_wedge := 0.0
var _k_brake := 0.0
var _k_tuck := 0.0
var _k_crouch := 0.0
var _k_grip := 0.0
var _k_load := 0.0
var _k_lean := 0.0

# Ulaz zadnjeg poziva `update`.
var _in_steer := 0.0
var _in_edge := 0.0
var _in_wedge := 0.0
var _in_brake := 0.0
var _in_tuck := 0.0
var _in_pole := 0.0
var _in_fore := 0.0
var _in_jump := false

# Stanje gibanja.
var _mode := SKI
var _px := 0.0
var _py := 0.0
var _pz := 0.0
var _vx := 0.0
var _vy := 0.0
var _vz := 0.0
var _psi := 0.0
var _nx := 0.0
var _ny := 1.0
var _nz := 0.0

# Zaglađene namjere i stanje skija.
var _steer := 0.0
var _edge_wish := 0.0
var _wedge := 0.0
var _brake := 0.0
var _tuck := 0.0
var _crouch := 0.0
var _fore := 0.0

# Rubljenje od skretanja i ukupno (s traverzom).
var _edge_steer := 0.0
var _edge_angle := 0.0
var _lean := 0.0
var _carve := 0.0
var _slip := 0.0
var _slip_speed := 0.0

# Okomito opterećenje (g) koje osjeća težište i ukupna sila podloge za prikaz.
var _load := 1.0
var _force := 1.0
var _turn_side := 1.0
var _brake_side := 0.0

# Nakon zavoja do zaustavljanja skijaš stoji dok igrač ne pusti skretanje.
var _stop_latch := false

# Prestupanje je dopušteno samo kad se kreće s mjesta; inače bi držani zavoj na kraju vrtio skijaša u krug.
var _stepping := false

var _pole_phase := 0.0
var _pole_strength := 0.0
var _jump_held := false
var _since_ground := 0.0
var _since_jump := 1.0
var _air_time := 0.0
var _spin := 0.0
var _landing := 0.0
var _fall_reason := SkierState.FallReason.NONE
var _fall_time := 0.0
var _stand_pending := false
var _distance := 0.0
var _acc := 0.0

# Podloga u trenutačnoj točki.
var _powder := 0.0
var _ice := 0.0
var _rock := 0.0

# Okvir skije.
var _fx := 0.0
var _fy := 0.0
var _fz := -1.0
var _rx := 1.0
var _ry := 0.0
var _rz := 0.0

# Bliske prepreke i odsječci mreža, prepisani iz planine.
var _near := PackedFloat32Array()
var _near_count := 0
var _near_timer := 0
var _near_nets := PackedFloat32Array()
var _near_net_count := 0


func _init(mountain: Mountain, cfg: Dictionary) -> void:
	_m = mountain
	_read_constants(cfg)
	_k_steer = _blend(c_steer_time)
	_k_edge = _blend(c_edge_time)
	_k_wedge = _blend(c_wedge_time)
	_k_brake = _blend(c_brake_time)
	_k_tuck = _blend(c_tuck_time)
	_k_crouch = _blend(c_crouch_time)
	_k_grip = _blend(c_grip_time)
	_k_load = _blend(c_load_time)
	_k_lean = _blend(c_lean_time)
	_limit = mountain.size * 0.5 - 12.0
	_near.resize(Mountain.MAX_NEAR * Mountain.OBSTACLE_STRIDE)
	_near_nets.resize(Mountain.MAX_NEAR * 4)


func _read_constants(cfg: Dictionary) -> void:
	for p: Dictionary in get_property_list():
		var member: String = p["name"]
		if not member.begins_with("c_"):
			continue
		var key := member.trim_prefix("c_").to_camel_case()
		# Nedostajući ključ mora se vidjeti odmah, a ne kao pogrešna vožnja.
		if not cfg.has(key):
			push_error("fizika.json: nedostaje ključ \"%s\"" % key)
			continue
		set(member, float(cfg[key]))


## Udio kojim se veličina u jednom koraku približi cilju uz vremensku konstantu tau.
static func _blend(tau: float) -> float:
	return 1.0 - exp(-H / tau)


## Kut sveden na (-π, π].
static func wrap_angle(a: float) -> float:
	if a <= PI and a > -PI:
		return a
	var r := fmod(a, TAU)
	if r > PI:
		r -= TAU
	elif r <= -PI:
		r += TAU
	return r


## Neispravne vrijednosti (NaN) postaju 0 da nikad ne dođu u jednadžbe.
static func _clean(v: float, lo: float, hi: float) -> float:
	return clampf(v, lo, hi) if is_finite(v) else 0.0


# ---------------------------------------------------------------- javno sučelje


func reset(x: float, z: float, heading: float, speed := 0.0) -> void:
	_px = clampf(x, -_limit, _limit)
	_pz = clampf(z, -_limit, _limit)
	_psi = wrap_angle(heading)
	_clear_motion()
	_distance = 0.0
	_place_on_snow()
	_set_forward_speed(speed)
	_publish(0.0)


## Pomiče simulaciju za dt; iznutra koristi stalan korak 1/120 s.
func update(dt: float, input: SkiInput) -> void:
	_in_steer = _clean(input.steer, -1.0, 1.0)
	_in_edge = _clean(input.edge, 0.0, 1.0)
	_in_wedge = _clean(input.wedge, 0.0, 1.0)
	_in_brake = _clean(input.brake, 0.0, 1.0)
	_in_tuck = _clean(input.tuck, 0.0, 1.0)
	_in_pole = _clean(input.pole, 0.0, 1.0)
	_in_fore = _clean(input.fore_aft, -1.0, 1.0)
	_in_jump = input.jump
	_landing = 0.0
	if _mode == LIFT:
		_publish(0.0)
		return
	_acc += _clean(dt, 0.0, MAX_FRAME)
	# Mala tolerancija: 0,1 s mora dati 12 koraka i kad se zbraja u komadima koji nisu točni u binarnom zapisu.
	while _acc >= H - 1e-9:
		_acc -= H
		_step()
	if _acc < 0.0:
		_acc = 0.0
	_publish(_acc)


## Ustajanje nakon pada; prerani zahtjev pričeka `standUpDelay`.
func recover() -> void:
	if _mode == FALLEN:
		if _fall_time >= c_stand_up_delay:
			_stand_up()
		else:
			_stand_pending = true
	elif _mode == SKI and _speed() < 1.5:
		_stand_up()


## Lift preuzima položaj; fizika miruje do `release`.
func attach(pos: Vector3, heading: float) -> void:
	if _mode != LIFT:
		_clear_motion()
		_mode = LIFT
	_px = pos.x
	_py = pos.y
	_pz = pos.z
	_psi = wrap_angle(heading)
	_nx = 0.0
	_ny = 1.0
	_nz = 0.0
	_publish(0.0)


func release(speed: float) -> void:
	_clear_motion()
	_place_on_snow()
	_set_forward_speed(speed)
	_publish(0.0)


# ---------------------------------------------------------------- korak


func _step() -> void:
	var ox := _px
	var oy := _py
	var oz := _pz
	_controls()
	if _mode == SKI:
		_step_ground()
	elif _mode == AIR:
		_step_air()
	else:
		_step_fallen()
	_collide()
	_since_jump += H
	if is_finite(_px + _py + _pz + _vx + _vy + _vz + _psi):
		var dx := _px - ox
		var dy := _py - oy
		var dz := _pz - oz
		_distance += sqrt(dx * dx + dy * dy + dz * dz)
	else:
		# Zadnja obrana: neispravan broj nikad ne smije ostati u stanju.
		_px = ox
		_pz = oz
		if not is_finite(_psi):
			_psi = 0.0
		_clear_motion()
		_place_on_snow()


## Prigušuje namjere igrača; tijelo ne može trenutačno promijeniti stav.
func _controls() -> void:
	_steer += (_in_steer - _steer) * _k_steer
	_edge_wish += (_in_edge - _edge_wish) * _k_edge
	_wedge += (_in_wedge * (1.0 - _in_brake) - _wedge) * _k_wedge
	_brake += (_in_brake - _brake) * _k_brake
	_tuck += (_in_tuck * (1.0 - _in_brake) * (1.0 - _in_wedge) - _tuck) * _k_tuck
	_fore += (_in_fore - _fore) * _k_edge
	if _in_steer > 0.15:
		_turn_side = 1.0
	elif _in_steer < -0.15:
		_turn_side = -1.0

	# Skok: čučanj dok se drži, odraz pri otpuštanju. Kratko nakon ruba skakaonice odraz još vrijedi.
	if _jump_held and not _in_jump and _since_jump > 0.3 and (_mode == SKI or (_mode == AIR and _since_ground < c_coyote_time)):
		_jump()
	_jump_held = _in_jump
	var want := 0.0
	if _mode != FALLEN:
		want = 1.0 if _in_jump else clampf(0.35 * (_load - 1.15), 0.0, 0.7)
	_crouch += (want - _crouch) * _k_crouch

	# Zamah štapovima: jedan ciklus traje polePeriod, a držana tipka započinje novi tek kad stari završi.
	if _pole_phase > 0.0:
		_pole_phase += H / c_pole_period
		if _pole_phase >= 1.0:
			_pole_phase = 0.0
	if _in_pole > 0.05 and _pole_phase == 0.0 and _mode == SKI and _speed() < c_pole_max_speed \
			and _in_wedge < 0.3 and _in_brake < 0.3:
		_pole_phase = H / c_pole_period
		_pole_strength = _in_pole


func _jump() -> void:
	var v := lerpf(c_jump_speed_min, c_jump_speed_max, _crouch)
	# Odraz je na pola puta između okomice na snijeg i svjetske okomice.
	_vx += 0.5 * _nx * v
	_vy += 0.5 * (_ny + 1.0) * v
	_vz += 0.5 * _nz * v
	_since_jump = 0.0
	if _mode == SKI:
		_take_off()


func _take_off() -> void:
	_mode = AIR
	_air_time = 0.0
	_since_ground = 0.0
	_load = 0.0
	_force = 0.0


## f = smjer skije spušten okomito na tangentnu ravninu (tako yaw od f ostaje točno ψ), r = f x n.
func _frame() -> void:
	var hx := -sin(_psi)
	var hz := -cos(_psi)
	var hy := -(hx * _nx + hz * _nz) / _ny
	var l := 1.0 / sqrt(1.0 + hy * hy)
	_fx = hx * l
	_fy = hy * l
	_fz = hz * l
	_rx = _fy * _nz - _fz * _ny
	_ry = _fz * _nx - _fx * _nz
	_rz = _fx * _ny - _fy * _nx


func _step_ground() -> void:
	# Trenje, brzinski dio trenja i najveći bočni hvat za mješavinu podloga.
	var snow := _m.snow(_px, _pz)
	_powder = snow.x
	_ice = snow.y
	_rock = snow.z
	var mu := lerpf(lerpf(lerpf(c_mu_groomed, c_mu_powder, _powder), c_mu_ice, _ice), c_mu_rock, _rock)
	var mu_v := lerpf(lerpf(c_mu_speed_groomed, c_mu_speed_powder, _powder), c_mu_speed_ice, _ice)
	var grip_cap := lerpf(lerpf(lerpf(c_grip_groomed, c_grip_powder, _powder), c_grip_ice, _ice), c_grip_rock, _rock)
	_frame()
	var vf0 := _vx * _fx + _vy * _fy + _vz * _fz
	var vs0 := _vx * _rx + _vy * _ry + _vz * _rz
	var v0 := sqrt(vf0 * vf0 + vs0 * vs0)
	# Sastavnice teže duž skije i bočno.
	var gf := -c_gravity * _fy
	var gs := -c_gravity * _ry
	var normal := c_gravity * clampf(_load, 0.1, 2.4)

	_update_edge(v0)
	if _hold(v0, gf, gs, normal, grip_cap):
		return

	var theta := _edge_angle

	# Najveće bočno ubrzanje ruba. Rub drži dok rezultanta sile ostaje unutar platforme koju je urezao: a/N <= tan θ
	# (uz pričuvu od angulacije), a ukupno najviše koliko izdrži snijeg.
	# Pričuva nastaje tek kad je rub postavljen; ravna skija jedva drži pa je mali otklon palice blag zavoj.
	var angle := clampf(c_grip_bias * smoothstep(0.0, 0.2, absf(theta)) + (-theta if vs0 > 0.0 else theta), 0.0, 1.4)
	var grip := maxf(clampf(tan(angle), c_grip_min, grip_cap), minf(grip_cap, c_grip_wedge * _wedge))
	# Pokrenut (proklizan) snijeg pruža manji otpor od ureza.
	grip *= lerpf(1.0, c_grip_kinetic, clampf(absf(vs0) / c_grip_kinetic_slip, 0.0, 1.0) * (1.0 - _carve)) * normal

	# --- bočno: rub pretvara bočnu brzinu u smjer skije, najviše do granice hvata (kulonski)
	var vs1 := vs0 + gs * H
	var wish := vs1 * _k_grip
	var d_max := grip * H
	var dv := clampf(wish, -d_max, d_max)
	var vs2 := vs1 - dv
	# Rezani zavoj: sila je okomita na brzinu pa ne troši energiju. Proklizavanje: sila je okomita na skiju i koči.
	var hooked := 0.0
	if _brake <= 0.05:
		hooked = 1.0 - _carve + _carve * (d_max / absf(wish) if absf(wish) > d_max else 1.0)
	var kept := lerpf(c_skid_efficiency * maxf(0.0, 1.0 - v0 / c_skid_efficiency_speed), c_carve_efficiency, _carve) * hooked * maxf(0.0, vs1 * vs1 - vs2 * vs2)
	var vf1 := vf0 + gf * H
	vf1 = sqrt(vf1 * vf1 + kept) if vf1 >= 0.0 else -sqrt(vf1 * vf1 + kept)

	# --- odguravanje štapovima ili klizačkim korakom
	if _pole_phase > 0.0:
		vf1 += _pole_accel(vf1) * H

	# --- uzdužni otpori: trenje mu·F i otpor zraka ½ρC_dA v²/m
	var lat := dv / H
	var press := sqrt(normal * normal + lat * lat)
	mu += mu_v * v0 + c_mu_carve * _carve * absf(theta) + _wedge * (c_mu_wedge + c_mu_wedge_speed * v0)
	if vf1 < -0.05:
		mu += c_mu_backward
	var v1 := sqrt(vf1 * vf1 + vs2 * vs2)
	var slow := mu * press + _air_drag(v1) * v1
	var keep := maxf(0.0, 1.0 - slow * H / v1) if v1 > 1e-6 else 0.0
	var vf2 := vf1 * keep
	var vs3 := vs2 * keep

	# --- zakretanje skija
	var path_rate := (vf0 * (vs3 - vs0) - vs0 * (vf2 - vf0)) / (v0 * v0 * H) if v0 > 0.5 else 0.0
	var rate := _turn_rate(v0, vf0, vs0, path_rate, grip, gs)
	_spin = rate

	_vx = vf2 * _fx + vs3 * _rx
	_vy = vf2 * _fy + vs3 * _ry
	_vz = vf2 * _fz + vs3 * _rz
	var v2 := sqrt(_vx * _vx + _vy * _vy + _vz * _vz)
	if v2 > c_max_speed:
		var k := c_max_speed / v2
		_vx *= k
		_vy *= k
		_vz *= k
	_rotate(rate)

	_slip_speed = absf(vs3)
	_slip = atan2(-vs3, absf(vf2)) if v2 > 0.5 else 0.0
	# Tijelo se naginje prema rezultanti centripetalnog ubrzanja i teže: tan φ = v·ω/g.
	_lean += (clampf(atan(v0 * path_rate / c_gravity), -c_lean_max, c_lean_max) - _lean) * _k_lean
	_advance(minf(v2, c_max_speed), lat)


## Kut rubljenja: ciljni iz skretanja, ograničen ravnotežom, plus traverzni dio koji drži uzbrdne rubove.
func _update_edge(v: float) -> void:
	# Bez dovoljno centrifugalne sile tijelo bi palo u zavoj: θ <= φ + angulacija.
	var balance := atan(v * v / (c_sidecut_radius * c_gravity)) + c_angulation
	var top := minf(lerpf(c_edge_skid, c_edge_carve, _edge_wish), balance)
	var want := _steer * top * (1.0 - 0.6 * _wedge) * (1.0 - 0.25 * _tuck)
	want = lerpf(want, _brake_side * c_edge_brake, _brake * smoothstep(0.5, 2.0, v))
	var traverse := c_edge_traverse * asin(clampf(_ry, -1.0, 1.0))
	# Spor skijaš ne smije skretanjem pustiti uzbrdne rubove, jer bi otklizao bočno niz padinu.
	if want * traverse < 0.0:
		want *= smoothstep(1.5, 5.0, v)
	# Prijelaz s ruba na rub traje 0,25 do 0,6 s i ide kroz ravnu skiju; brže pri većoj brzini, sporije u pršiću.
	var rate := lerpf(c_edge_rate_slow, c_edge_rate_fast, clampf(v / c_edge_rate_speed, 0.0, 1.0)) * (1.0 - c_powder_edge_slow * _powder)
	_edge_steer += clampf((want - _edge_steer) * c_edge_response, -rate, rate) * H
	_edge_angle = clampf(_edge_steer + traverse, -c_edge_max, c_edge_max)

	_carve = _edge_wish * smoothstep(c_edge_engage_low, c_edge_engage_high, absf(_edge_steer)) \
			* smoothstep(c_carve_speed_low, c_carve_speed_high, v) * (1.0 - 0.45 * _powder) \
			* (1.0 - 0.8 * _ice) * (1.0 - _wedge) * (1.0 - _brake) * smoothstep(0.03, 0.2, absf(_steer))


## Stojeći skijaš: miruje dok je sila niz skije manja od statičkog trenja, a bočnu drže rubovi.
func _hold(v: float, gf: float, gs: float, normal: float, grip_cap: float) -> bool:
	if absf(_in_steer) < 0.15:
		_stop_latch = false
	if v > c_step_turn_speed:
		_stepping = false
	# Tko pusti pa ponovno pritisne skretanje dok sporo klizi, smije prestupati; inače ne bi imao nadzor nad smjerom.
	elif absf(_in_steer) < 0.15:
		_stepping = true
	if v > c_hold_speed or _pole_phase > 0.0:
		return false
	var along := (c_mu_static + _wedge * c_mu_wedge + _brake) * normal
	var side := minf(grip_cap, tan(c_grip_bias + absf(_edge_angle))) * normal
	# Skije okrenute uzbrdo drži položaj „riblje kosti“, pa skijaš ne klizi unatrag.
	if gf > along or absf(gs) > side:
		return false
	if v > 0.0 and absf(_in_steer) > 0.2 and _brake < 0.3:
		_stop_latch = true
	_vx = 0.0
	_vy = 0.0
	_vz = 0.0
	_carve = 0.0
	_slip = 0.0
	_slip_speed = 0.0
	_lean -= _lean * _k_lean
	_load += (_ny - _load) * _k_load
	_force = _load
	_stepping = not _stop_latch
	_spin = 0.0 if _stop_latch else _steer * c_step_turn_rate * (1.0 - _brake)
	_rotate(_spin)
	_py = _m.height(_px, _pz)
	return true


## Brzina zakretanja skija (rad/s, + udesno).
func _turn_rate(v: float, vf: float, vs: float, path_rate: float, grip: float, gs: float) -> float:
	# β > 0: skija gleda desno od smjera gibanja.
	var beta := atan2(-vs, vf) if v > 0.3 else 0.0

	# Rezani zavoj: R = R_sc·cos θ, a ω = v/R; platforma ne može dati više od granice hvata pa skija tada malo ispire.
	var side := 1.0 if _edge_steer >= 0.0 else -1.0
	var radius := maxf(c_min_carve_radius, c_sidecut_radius * cos(_edge_angle)
			* (1.0 + c_powder_radius_scale * _powder) * (1.0 - 0.1 * _fore))
	var room := maxf(0.5, grip * (c_carve_overdrive + c_ice_overdrive * _ice) + side * gs)
	var carve_rate := side * minf(v / radius, room / maxf(v, 1.0))
	var excess := beta - clampf(beta, -c_carve_slip_limit, c_carve_slip_limit)

	# Proklizani zavoj: skije se zakreću ispred smjera gibanja za kut β*, a trenje polako okreće putanju za njima.
	var slip_wish := _steer * lerpf(c_slip_angle_slow, c_slip_angle_fast, clampf(v / c_slip_angle_speed, 0.0, 1.0))
	var skid_rate := path_rate + (slip_wish - beta) / c_slip_time

	var rate := lerpf(skid_rate, carve_rate - excess / c_slip_time, _carve)
	var cap := c_turn_rate_align if absf(beta) > 0.6 else minf(c_turn_rate_skid, 0.25 + v / c_min_skid_radius)

	# Uz padinu spori zavoj zamire: držano skretanje završava zaustavljanjem, a ne novim krugom.
	if _fy > 0.03:
		cap *= smoothstep(2.5, 9.0, v)

	if _wedge > 0.01:
		var wedge_rate := _steer * minf(v / c_wedge_radius, c_wedge_turn_accel / maxf(v, 1.0))
		var slack := beta - clampf(beta, -0.12, 0.12)
		rate = lerpf(rate, wedge_rate - slack / c_slip_time, minf(1.0, _wedge * 2.0))

	if _brake > 0.05:
		if _brake_side == 0.0:
			_brake_side = _choose_brake_side(beta)
		elif _in_brake < 0.65 and absf(_in_steer) > 0.3:
			# Dozirano kočenje u zavoju prati skretanje; puno zaustavljanje zadržava stranu na kojoj je počelo.
			_brake_side = 1.0 if _in_steer > 0.0 else -1.0
		var brake_rate := path_rate + (_brake_side * c_slip_angle_brake * _brake - beta) / c_slip_time
		rate = lerpf(rate, brake_rate, minf(1.0, _brake * 2.0))
		cap = lerpf(cap, c_turn_rate_brake, _brake)
	else:
		_brake_side = 0.0
	rate = clampf(rate, -cap, cap) * smoothstep(0.3, 1.8, v)
	# Pri hodu se skije prestupaju u smjeru skretanja.
	if _stepping:
		rate += _steer * c_step_turn_rate * (1.0 - smoothstep(0.4, c_step_turn_speed, v)) * (1.0 - _brake)
	return rate


func _choose_brake_side(beta: float) -> float:
	if absf(_in_steer) > 0.15:
		return 1.0 if _in_steer > 0.0 else -1.0
	if absf(beta) > 0.1:
		return 1.0 if beta > 0.0 else -1.0
	# Bez skretanja se zaustavlja prema strani na koju su skije već okrenute, inače kao u zadnjem zavoju.
	if absf(_ry) > 0.05:
		return 1.0 if _ry > 0.0 else -1.0
	return _turn_side


func _pole_accel(vf: float) -> float:
	var t := (_pole_phase - 0.12) / 0.48
	if t <= 0.0 or t >= 1.0:
		return 0.0
	var s := sin(PI * t)
	return _pole_strength * c_pole_accel * s * s * clampf(1.0 - vf / c_pole_max_speed, 0.0, 1.0)


## ½ρC_dA/m; množi se s v². Zavoj otvara stav, pa je čučanj u zavoju manje djelotvoran.
func _air_drag(v: float) -> float:
	var t := _tuck * (1.0 - c_tuck_turn_loss * smoothstep(0.15, 0.6, absf(_edge_steer)))
	var cda := minf(lerpf(c_cda_upright, c_cda_tuck, t), lerpf(c_cda_upright, c_cda_crouch, _crouch))
	return 0.5 * c_air_density * cda / c_mass * v


## Zakret oko normale; račun u tangentnoj ravnini čuva točan polumjer i na strmini.
func _rotate(rate: float) -> void:
	var a := rate * H
	_psi = atan2(-(_fx + a * _rx), -(_fz + a * _rz))


## Pomak po snijegu, opterećenje iz zakrivljenosti i odluka o odvajanju od podloge.
func _advance(v: float, lat: float) -> void:
	var nx0 := _nx
	var ny0 := _ny
	var nz0 := _nz
	var x := clampf(_px + _vx * H, -_limit, _limit)
	var z := clampf(_pz + _vz * H, -_limit, _limit)
	var free := _py + _vy * H
	# Visina i nagib u jednom pozivu: dva čitanja istih 16 kontrolnih točaka bila bi dvostruko skuplja.
	var p := _m.probe(x, z)
	var h: float = p.y
	if h - free > c_wall_rise:
		_hit_wall(v)
		return
	_px = x
	_pz = z
	if free - h > c_takeoff_gap:
		# Rub skakaonice: podloga je naglo nestala.
		_py = free
		_take_off()
		return
	var gx: float = p.x
	var gz: float = p.z
	var l := 1.0 / sqrt(gx * gx + 1.0 + gz * gz)
	if l * (ny0 - gx * nx0 - gz * nz0) > 0.75:
		_nx = -gx * l
		_ny = l
		_nz = -gz * l
	# Inače uzorak normale prelazi preko ruba skakaonice; do odvajanja vrijedi stara.

	# N/m = g·n_y - v·dn/dt: udolina pritišće, prijelom padine rasterećuje. Noge upijaju dio kratkih neravnina.
	var bend := -(_vx * (_nx - nx0) + _vy * (_ny - ny0) + _vz * (_nz - nz0)) / H
	_load += (clampf(ny0 + bend / c_gravity * (1.0 - c_load_absorb), -2.0, 4.0) - _load) * _k_load
	var g := maxf(0.0, _load)
	var q := lat / c_gravity
	_force = sqrt(g * g + q * q)
	if _load < c_takeoff_load and v > 3.0:
		_py = maxf(h, free)
		_take_off()
		return
	_py = h
	_since_ground = 0.0

	# Vraća brzinu u novu tangentnu ravninu; glatka zakrivljenost mijenja smjer, a ne iznos brzine.
	var d := _vx * _nx + _vy * _ny + _vz * _nz
	var tx := _vx - d * _nx
	var ty := _vy - d * _ny
	var tz := _vz - d * _nz
	l = sqrt(tx * tx + ty * ty + tz * tz)
	var k := v / l if l > 1e-9 else 0.0
	_vx = tx * k
	_vy = ty * k
	_vz = tz * k


## Okomita prepreka u visinskom polju (bok skakaonice).
func _hit_wall(v: float) -> void:
	if v > c_bump_speed:
		_fall(SkierState.FallReason.PROP)
		_vx *= -0.1
		_vz *= -0.1
		_vy = 0.0
		return
	_vx = 0.0
	_vy = 0.0
	_vz = 0.0
	# Skije se okrenu niz padinu da skijaš ne ostane zarobljen licem uza zid.
	_psi += clampf(wrap_angle(atan2(-_nx, -_nz) - _psi), -1.5 * H, 1.5 * H)


func _step_air() -> void:
	_air_time += H
	_since_ground += H
	var speed := _speed()
	# Slobodan let: teža i otpor zraka, uz malu kontrolu smjera.
	var keep := maxf(0.0, 1.0 - _air_drag(speed) * H) if speed > 1e-6 else 1.0
	var hx := -sin(_psi)
	var hz := -cos(_psi)
	_vx = _vx * keep - hz * _steer * c_air_steer_accel * H
	_vz = _vz * keep + hx * _steer * c_air_steer_accel * H
	_vy = _vy * keep - c_gravity * H
	_spin += (_steer * c_air_turn_rate - _spin) * _k_lean * 0.5
	_psi = wrap_angle(_psi - _spin * H)
	_edge_steer -= _edge_steer * _k_lean
	_edge_angle = _edge_steer
	_lean += (_steer * 0.15 - _lean) * _k_lean
	_carve = 0.0
	_slip = 0.0
	_slip_speed = 0.0
	_px = clampf(_px + _vx * H, -_limit, _limit)
	_pz = clampf(_pz + _vz * H, -_limit, _limit)
	_py += _vy * H
	var h := _m.height(_px, _pz)
	if _py <= h:
		_land(h)


func _land(h: float) -> void:
	_py = h
	_read_snow()
	_read_normal()
	if _ny < 0.4:
		_nx = 0.0
		_ny = 1.0
		_nz = 0.0
	var vn := -(_vx * _nx + _vy * _ny + _vz * _nz)
	var impact := maxf(0.0, vn)
	_vx += vn * _nx
	_vy += vn * _ny
	_vz += vn * _nz
	_landing = maxf(_landing, impact)
	if impact > c_landing_fall:
		_fall(SkierState.FallReason.LANDING)
		return
	var keep := 1.0 - clampf((impact - c_landing_soft) * c_landing_loss, 0.0, 0.4)
	_vx *= keep
	_vy *= keep
	_vz *= keep
	_mode = SKI
	_load = minf(3.0, 1.0 + 0.35 * impact)
	_force = _load
	_frame()
	var vs := _vx * _rx + _vy * _ry + _vz * _rz
	# Rub se hvata samo pri doskoku gotovo poprijeko na tvrdom i pri velikoj brzini.
	if absf(vs) > c_edge_catch_speed and _powder < 0.3 and _brake < 0.3:
		_fall(SkierState.FallReason.EDGE)


func _step_fallen() -> void:
	_fall_time += H
	_air_time = 0.0
	_vy -= c_gravity * H
	_px = clampf(_px + _vx * H, -_limit, _limit)
	_pz = clampf(_pz + _vz * H, -_limit, _limit)
	_py += _vy * H
	_spin -= _spin * _k_load * 0.15
	_psi = wrap_angle(_psi - _spin * H)
	_lean -= _lean * _k_lean
	_edge_steer = 0.0
	_edge_angle = 0.0
	_carve = 0.0
	_slip = 0.0
	_slip_speed = 0.0
	var h := _m.height(_px, _pz)
	if _py <= h:
		_py = h
		_read_snow()
		_read_normal()
		var vn := _vx * _nx + _vy * _ny + _vz * _nz
		if vn < 0.0:
			_vx -= vn * _nx
			_vy -= vn * _ny
			_vz -= vn * _nz
		# Trenje tijela raste jer se skijaš ukopava, pa se zaustavi i na strmini.
		var v := _speed()
		var mu := c_fall_friction + c_fall_friction_growth * _fall_time + 0.25 * _powder
		var keep := maxf(0.0, 1.0 - mu * c_gravity * _ny * H / v) if v > 1e-6 else 0.0
		_vx *= keep
		_vy *= keep
		_vz *= keep
		_load = 1.0
		_force = 1.0
	if _stand_pending and _fall_time >= c_stand_up_delay:
		_stand_up()


func _fall(reason: SkierState.FallReason) -> void:
	_mode = FALLEN
	_fall_reason = reason
	_fall_time = 0.0
	_stand_pending = false
	_pole_phase = 0.0
	_air_time = 0.0
	_spin = clampf(_spin + _turn_side * 0.03 * _speed(), -2.0, 2.0)
	_vx *= 0.85
	_vy *= 0.85
	_vz *= 0.85


## Ustajanje poprijeko na padinu na najbližem slobodnom mjestu.
func _stand_up() -> void:
	var ox := _px
	var oz := _pz
	var found := _clear_spot(ox, oz)
	var spot := 0
	while spot < 120 and not found:
		var a := (spot % 12) * PI / 6.0
		var r := (floorf(spot / 12.0) + 1.0) * 1.2
		var x := ox + sin(a) * r
		var z := oz + cos(a) * r
		if _clear_spot(x, z):
			_px = x
			_pz = z
			found = true
		spot += 1
	var heading := _psi
	_clear_motion()
	_place_on_snow()
	if _nx * _nx + _nz * _nz > 1e-4:
		# Od dva smjera poprijeko na padinu bira se onaj bliži dosadašnjem.
		var down := atan2(-_nx, -_nz)
		_psi = wrap_angle(down + (1.0 if wrap_angle(heading - down) >= 0.0 else -1.0) * PI / 2.0)
	_publish(0.0)


func _clear_spot(x: float, z: float) -> bool:
	if absf(x) > _limit or absf(z) > _limit:
		return false
	if _m.normal(x, z).y < 0.72:
		return false
	# Upiti prepisuju popise bliskih prepreka, pa ih sljedeći korak mora ponovno pročitati.
	_near_timer = 0
	return _m.obstacles(x, z, 0.9, _near) == 0 and _m.nets_near(x, z, 0.9, _near_nets) == 0


# ---------------------------------------------------------------- sudari


func _collide() -> void:
	if _near_timer <= 0:
		_near_timer = NEAR_STEPS
		_near_count = _m.obstacles(_px, _pz, NEAR_RADIUS, _near)
		_near_net_count = _m.nets_near(_px, _pz, NEAR_RADIUS, _near_nets)
	_near_timer -= 1
	for i in _near_count:
		_hit_obstacle(i * Mountain.OBSTACLE_STRIDE)
	for i in _near_net_count:
		_hit_net(i * 4)


func _hit_obstacle(o: int) -> void:
	var ox := _near[o]
	var oz := _near[o + 2]
	var dx := _px - ox
	var dz := _pz - oz
	var r := _near[o + 3] + c_body_radius
	var d2 := dx * dx + dz * dz
	if d2 >= r * r or _py > _near[o + 1] + _near[o + 4]:
		return
	var d := sqrt(d2)
	# Točno u sredini nema smjera; tada ga daje suprotnost gibanja.
	var ux := dx / d if d > 1e-4 else 1.0
	var uz := dz / d if d > 1e-4 else 0.0
	_push(ox + ux * r, oz + uz * r)
	_turn_aside(ux, uz)
	var into := -(_vx * ux + _vz * uz)
	if into <= 0.0:
		return
	_deflect(ux, uz, into, c_bump_restitution, 0.6 if into > c_bump_speed else (0.9 if into > 0.6 else 1.0))
	if into > c_bump_speed and _mode != FALLEN:
		match int(_near[o + 5]):
			Mountain.ObstacleKind.TREE:
				_fall(SkierState.FallReason.TREE)
			Mountain.ObstacleKind.ROCK:
				_fall(SkierState.FallReason.ROCK)
			_:
				_fall(SkierState.FallReason.PROP)


## Mreža meko zaustavlja: poništava brzinu prema njoj, a pri većoj brzini skijaš padne u nju.
func _hit_net(i: int) -> void:
	var ax := _near_nets[i]
	var az := _near_nets[i + 1]
	var ex := _near_nets[i + 2] - ax
	var ez := _near_nets[i + 3] - az
	var t := clampf(((_px - ax) * ex + (_pz - az) * ez) / maxf(1e-6, ex * ex + ez * ez), 0.0, 1.0)
	var dx := _px - ax - t * ex
	var dz := _pz - az - t * ez
	var d2 := dx * dx + dz * dz
	# Udaljenost se provjerava prije visine jer je visina terena mnogo skuplja; ishod je isti.
	if d2 >= c_net_radius * c_net_radius or _py - _m.terrain_height(_px, _pz) > c_net_height:
		return
	var d := sqrt(d2)
	var ux := dx / d if d > 1e-4 else -ez
	var uz := dz / d if d > 1e-4 else ex
	var l := 1.0 / maxf(1e-6, sqrt(ux * ux + uz * uz))
	_push(ax + t * ex + ux * l * c_net_radius, az + t * ez + uz * l * c_net_radius)
	_turn_aside(ux, uz)
	var into := -(_vx * ux + _vz * uz) * l
	if into <= 0.0:
		return
	_deflect(ux * l, uz * l, into, 0.0, 0.9 if into > 0.6 else 1.0)
	if into > c_net_fall_speed and _mode != FALLEN:
		_fall(SkierState.FallReason.NET)


## Skijaš naslonjen na prepreku polako zakreće skije uz nju, da ne ostane zarobljen licem prema stablu.
func _turn_aside(ux: float, uz: float) -> void:
	if _mode != SKI or _speed() > 1.5 or absf(_in_steer) > 0.3:
		return
	var off := wrap_angle(_psi - atan2(ux, uz))
	if absf(off) < 1.3:
		_psi = wrap_angle(_psi + (2.2 if off >= 0.0 else -2.2) * H)


## Istiskuje skijaša iz prepreke natrag na snijeg.
func _push(x: float, z: float) -> void:
	_px = clampf(x, -_limit, _limit)
	_pz = clampf(z, -_limit, _limit)
	var h := _m.height(_px, _pz)
	if _mode == SKI or _py < h:
		_py = h


## Poništava brzinu prema prepreci (uz odboj e); klizanje uz nju prigušuje samo pravi udarac,
## jer naslonjen skijaš dodiruje prepreku u svakom koraku.
func _deflect(ux: float, uz: float, into: float, e: float, slide: float) -> void:
	_vx = (_vx + into * ux) * slide + ux * into * e
	_vz = (_vz + into * uz) * slide + uz * into * e
	_vy *= slide
	if _mode != SKI:
		return
	_read_normal()
	var d := _vx * _nx + _vy * _ny + _vz * _nz
	_vx -= d * _nx
	_vy -= d * _ny
	_vz -= d * _nz


# ---------------------------------------------------------------- pomoćno


func _speed() -> float:
	return sqrt(_vx * _vx + _vy * _vy + _vz * _vz)


func _read_normal() -> void:
	var n := _m.normal(_px, _pz)
	_nx = n.x
	_ny = n.y
	_nz = n.z


func _read_snow() -> void:
	var s := _m.snow(_px, _pz)
	_powder = s.x
	_ice = s.y
	_rock = s.z


func _clear_motion() -> void:
	_mode = SKI
	_vx = 0.0
	_vy = 0.0
	_vz = 0.0
	_steer = 0.0
	_edge_wish = 0.0
	_wedge = 0.0
	_brake = 0.0
	_tuck = 0.0
	_crouch = 0.0
	_fore = 0.0
	_edge_steer = 0.0
	_edge_angle = 0.0
	_lean = 0.0
	_carve = 0.0
	_slip = 0.0
	_slip_speed = 0.0
	_load = 1.0
	_force = 1.0
	_turn_side = 1.0
	_brake_side = 0.0
	_stop_latch = false
	_stepping = false
	_pole_phase = 0.0
	_pole_strength = 0.0
	_jump_held = false
	_since_ground = 0.0
	_since_jump = 1.0
	_air_time = 0.0
	_spin = 0.0
	_landing = 0.0
	_fall_reason = SkierState.FallReason.NONE
	_fall_time = 0.0
	_stand_pending = false
	_near_timer = 0
	_acc = 0.0


func _place_on_snow() -> void:
	_py = _m.height(_px, _pz)
	_read_normal()
	_read_snow()


func _set_forward_speed(speed: float) -> void:
	var v := _clean(speed, 0.0, c_max_speed)
	_frame()
	_vx = _fx * v
	_vy = _fy * v
	_vz = _fz * v


## Prepisuje stanje za prikaz. `ahead` je ostatak vremena manji od koraka: položaj se za toliko produži po brzini
## da slika teče glatko i kad osvježavanje zaslona nije višekratnik od 120 Hz.
func _publish(ahead: float) -> void:
	var s := state
	var on_snow := _mode == SKI
	s.mode = _mode
	var x := _px + _vx * ahead
	var y := _py + _vy * ahead
	var z := _pz + _vz * ahead
	if ahead > 0.0:
		var h := _m.height(x, z)
		if y < h or (on_snow and y - h < c_takeoff_gap):
			y = h
	s.pos = Vector3(x, y, z)
	s.vel = Vector3(_vx, _vy, _vz)
	var speed := _speed()
	s.speed = speed
	var heading := wrap_angle(_psi - _spin * ahead)
	s.heading = heading
	s.lean = _lean
	s.normal = Vector3(_nx, _ny, _nz)
	# Na snijegu nagib skija slijedi teren, a u zraku se vrhovi polako spuštaju prema smjeru leta.
	if _mode == AIR:
		s.pitch += (clampf(atan2(_vy, maxf(sqrt(_vx * _vx + _vz * _vz), 2.0)), -0.6, 0.35) - s.pitch) * 0.12
		s.roll *= 0.92
	else:
		_frame()
		s.pitch = asin(clampf(_fy, -1.0, 1.0))
		s.roll = -asin(clampf(_ry, -1.0, 1.0))
	s.tuck = _tuck
	s.wedge = _wedge
	s.crouch = _crouch
	s.slip = absf(_slip)
	s.skid = smoothstep(0.35, 3.2, _slip_speed) if on_snow else 0.0
	s.carve = _carve * smoothstep(0.1, 0.5, absf(_edge_angle)) if on_snow else 0.0
	s.load = _force
	_m.surface(_px, _pz, s.surface)
	s.air_time = _air_time
	s.landing = _landing
	s.fall_reason = _fall_reason
	s.fall_time = _fall_time
	s.pole_phase = _pole_phase
	s.distance = _distance

	# Vrijednosti zajedničke objema skijama računaju se jednom.
	var powder := s.surface.powder
	var hx := -sin(heading)
	var hz := -cos(heading)
	var half := c_stance_width * 0.5 * (1.0 + 1.4 * _wedge)
	# Unutarnja skija zavoja ide malo naprijed; bez toga stav izgleda ukočeno.
	var lead := 0.1 * sin(_edge_angle)
	var sink := c_powder_sink * powder * smoothstep(0.1, 1.0, _load) * (1.0 - 0.6 * smoothstep(4.0, 16.0, speed))
	# Vanjska skija nosi većinu tereta; u pršiću su opterećene jednako.
	var shift := clampf(_lean * 0.55 + _steer * 0.22 * _wedge, -0.3, 0.3) * (1.0 - 0.7 * powder)
	var ox := -hz * half + hx * lead
	var oz := hx * half + hz * lead
	var ski := s.left
	ski.pos = Vector3(x - ox, _m.height(x - ox, z - oz) - sink if on_snow else y, z - oz)
	# U plugu su vrhovi skupljeni: lijeva skija gleda udesno, desna ulijevo.
	ski.heading = wrap_angle(heading - c_wedge_angle * _wedge)
	ski.edge = _edge_angle + 0.45 * _wedge
	ski.load = clampf(0.5 + shift, 0.0, 1.0)
	ski = s.right
	ski.pos = Vector3(x + ox, _m.height(x + ox, z + oz) - sink if on_snow else y, z + oz)
	ski.heading = wrap_angle(heading + c_wedge_angle * _wedge)
	ski.edge = _edge_angle - 0.45 * _wedge
	ski.load = clampf(0.5 - shift, 0.0, 1.0)
