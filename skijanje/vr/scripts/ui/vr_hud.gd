class_name VrHud
extends Node3D
## Podaci u vožnji. Ništa nije zalijepljeno za lice: brzina je na lijevom zapešću i vidi se kad igrač okrene nadlanicu
## prema sebi, a traka utrke i kartica stoje u prostoru, uvijek uspravno, i mirno prate smjer pogleda.

const WATCH_WIDTH := 0.085
const STRIP_AHEAD := 2.5
const STRIP_DROP := 0.98
const CARD_AHEAD := 2.4
const CARD_DROP := 0.56
## Traka se pomakne tek kad pogled ode dovoljno u stranu, pa pogled prema vratima ne vuče brojke za sobom.
const YAW_SLACK := 0.38
const YAW_REST := 0.04
const TOAST_TIME := 2.8
const SKIP_HOLD := 0.6
const BIG_AIR := 0.9
const STICK_KEYS := { "lift": "vr.x.lift" }
const BODY_KEYS := {
	"pole": "vr.pole", "glide": "vr.x.glide", "wedge": "vr.wedge", "wedgeTurn": "vr.turn", "parallel": "vr.turn", "carve": "vr.x.carve",
	"tuck": "vr.tuck", "hockey": "vr.hockey", "jump": "vr.jump", "lift": "vr.x.lift",
}

var watch: HudPages.Watch
var strip: HudPages.Strip
var card: HudPages.Card
var watch_panel: UiPanel
var strip_panel: UiPanel
var card_panel: UiPanel

var _texts: Texts
var _rig: XrRig
var _yaw := 0.0
var _turning := false
var _eye := 1.65
var _placed := false
var _toast_left := 0.0
var _go_left := 0.0
var _last_phase := -1
var _air := 0.0
var _hit := Mountain.PisteHit.new()
var _piste_index := -2
var _piste_wait := 0.0
var _watch_state := Vector4i.MIN
var _strip_state := Vector4i.MIN
var _strip_delta := NAN
var _card_state := Vector4i.MIN
var _frame := -1
var _down := false
var _edge := false
var _skip_asked := false
var _skip_armed := false
var _skip_time := 0.0


func _init(texts: Texts, rig: XrRig) -> void:
	name = "VrHud"
	_texts = texts
	_rig = rig
	watch = HudPages.Watch.new(texts)
	strip = HudPages.Strip.new(texts)
	card = HudPages.Card.new(texts)
	watch_panel = UiPanel.new(watch, WATCH_WIDTH, 1.25, 62)
	strip_panel = UiPanel.new(strip, 1.1, 1.0, 61)
	card_panel = UiPanel.new(card, 1.3, 1.0, 61)
	for panel: UiPanel in [watch_panel, strip_panel, card_panel]:
		panel.top_level = true
		panel.visible = false
		add_child(panel)


## Nakon promjene jezika.
func refresh() -> void:
	_watch_state = Vector4i.MIN
	_strip_state = Vector4i.MIN
	_card_state = Vector4i.MIN
	_piste_index = -2


## Kratka poruka; `key` je ključ iz tekstovi.json.
func toast(key: String, vars := {}) -> void:
	card.toast = _texts.t(key, vars)
	_toast_left = TOAST_TIME
	_card_state = Vector4i.MIN


## Istina u okviru u kojem je pritisnut desni okidač ili A; svi upiti u istom okviru dobivaju isti odgovor.
func confirm_pressed(buttons: XrButtons) -> bool:
	_sample(buttons)
	return _edge


## Istina kad igrač tijekom vožnje liftom drži desni okidač ili A dulje od `SKIP_HOLD`. Pritisak kojim se ukrcao ne vrijedi.
func skip_pressed(buttons: XrButtons) -> bool:
	_sample(buttons)
	_skip_asked = true
	if not _skip_armed or _skip_time < SKIP_HOLD:
		return false
	_skip_armed = false
	return true


func _sample(buttons: XrButtons) -> void:
	var frame := Engine.get_process_frames()
	if frame == _frame:
		return
	_frame = frame
	var down := buttons.a or buttons.right_trigger > (0.35 if _down else 0.6)
	_edge = down and not _down
	_down = down


func update(dt: float, game: Game) -> void:
	_sample(_rig.buttons)
	var shown := game.play != Game.Play.MENU and not game.paused and game.sim != null and not game.menu.is_open
	if not shown:
		watch_panel.visible = false
		strip_panel.visible = false
		card_panel.visible = false
		_placed = false
		_last_phase = -1
		return
	_hold(dt)
	_follow(dt)
	var s := game.sim.state
	_track_air(s)
	_update_watch(dt, game, s)
	_update_strip(game)
	_update_card(dt, game, s)


func _hold(dt: float) -> void:
	if not _skip_asked:
		_skip_armed = false
		_skip_time = 0.0
	elif not _down:
		_skip_armed = true
		_skip_time = 0.0
	elif _skip_armed:
		_skip_time += dt
	_skip_asked = false


func _track_air(s: SkierState) -> void:
	if s.mode == SkierState.Mode.AIR:
		_air = s.air_time
	else:
		if _air > BIG_AIR and s.mode == SkierState.Mode.SKI:
			toast("toast.bigAir", { "s": _texts.num(_air, 1) })
		_air = 0.0


# ---------------------------------------------------------------- položaj

func _follow(dt: float) -> void:
	var head := _rig.camera.global_transform
	var ahead := -head.basis.z
	var flat := Vector2(ahead.x, ahead.z)
	# Pogled ravno gore ili dolje nema smjer; tada vrijedi zadnji.
	var wanted := atan2(-flat.x, -flat.y) if flat.length() > 0.2 else _yaw
	var height := _rig.camera.position.y
	if not _placed:
		_placed = true
		_yaw = wanted
		_eye = height
	var off := wrapf(wanted - _yaw, -PI, PI)
	if absf(off) > YAW_SLACK:
		_turning = true
	elif absf(off) < YAW_REST:
		_turning = false
	if _turning:
		_yaw = wrapf(_yaw + off * (1.0 - exp(-dt / 0.28)), -PI, PI)
	_eye = lerpf(_eye, height, 1.0 - exp(-dt / 0.35))
	var level := head.origin + Vector3.UP * (_eye - height)
	_stand(strip_panel, level, STRIP_AHEAD, STRIP_DROP)
	_stand(card_panel, level, CARD_AHEAD, CARD_DROP)
	_place_watch(head)


func _stand(panel: UiPanel, eye: Vector3, ahead: float, drop: float) -> void:
	var tilt := atan2(drop, ahead)
	panel.global_transform = Transform3D(Basis(Vector3.UP, _yaw) * Basis(Vector3.RIGHT, -tilt), eye + Vector3(-sin(_yaw) * ahead, -drop, -cos(_yaw) * ahead))


## Prikaz lebdi nad nadlanicom i okrenut je očima, pa je čitljiv bez obzira na to kako ručica leži u ruci.
func _place_watch(head: Transform3D) -> void:
	var hand := _rig.left_hand.global_transform
	# U OpenXR-u os x hvata lijeve ruke izlazi iz dlana, pa je nadlanica na −x.
	var at := hand * Vector3(-0.055, 0.015, 0.05)
	var to_eye := head.origin - at
	var facing := -hand.basis.x.normalized().dot(to_eye.normalized())
	var near := to_eye.length() < 0.85
	var fade := smoothstep(0.3, 0.5, facing) if near and _rig.left_valid else 0.0
	watch_panel.visible = fade > 0.01
	if not watch_panel.visible:
		return
	watch_panel.fade = fade
	watch_panel.global_transform = Transform3D(Basis.looking_at(-to_eye, Vector3.UP), at)


# ---------------------------------------------------------------- sadržaj

func _update_watch(dt: float, game: Game, s: SkierState) -> void:
	_piste_wait -= dt
	if not watch_panel.visible:
		return
	if _piste_wait <= 0.0:
		_piste_wait = 0.4
		game.mountain.nearest_piste(s.pos.x, s.pos.z, _hit)
		var index := _hit.index if s.surface.sdf > 0.0 else -1
		if index != _piste_index:
			_piste_index = index
			watch.piste = game.mountain.piste(index) if index >= 0 else {}
			_watch_state = Vector4i.MIN
	var units: String = game.storage.settings["units"]
	var clock := int(game.race.snapshot.elapsed * 10.0) if game.race != null else -1
	var state := Vector4i(_texts.speed(s.speed, units), int(s.pos.y / 5.0) * 5, clock, 0)
	if state == _watch_state:
		return
	_watch_state = state
	watch.speed = state.x
	watch.unit = _texts.unit(units)
	watch.altitude = state.y
	watch.time = _texts.time(clock / 10.0, 1) if clock >= 0 else ""
	watch_panel.redraw()


func _update_strip(game: Game) -> void:
	var race := game.race
	strip_panel.visible = race != null
	if race == null:
		return
	var snap := race.snapshot
	var me := snap.player
	var same_delta := snap.split_delta == _strip_delta or (is_nan(snap.split_delta) and is_nan(_strip_delta))
	var state := Vector4i(int((me.time if is_finite(me.time) else snap.elapsed) * 10.0), me.next_gate, me.missed, snap.rank)
	if state == _strip_state and same_delta:
		return
	_strip_state = state
	_strip_delta = snap.split_delta
	strip.time = _texts.time(state.x / 10.0, 1)
	strip.gate = me.next_gate
	strip.gates = (snap.race["gates"] as Array).size()
	strip.missed = me.missed
	strip.rank = snap.rank
	strip.racers = snap.opponents.size() + 1
	strip.delta = snap.split_delta
	strip_panel.redraw()


func _update_card(dt: float, game: Game, s: SkierState) -> void:
	if _toast_left > 0.0:
		_toast_left -= dt
		if _toast_left <= 0.0:
			card.toast = ""
			_card_state = Vector4i.MIN
	_go_left -= dt
	var state := _card_for(game, s)
	card_panel.visible = state.x != HudPages.Card.Kind.NONE or not card.toast.is_empty()
	if state == _card_state:
		return
	_card_state = state
	_fill_card(state, game)
	card_panel.redraw()


## Što kartica pokazuje: vrsta i brojke o kojima ovisi crtež. Tekst se slaže tek kad se one promijene.
func _card_for(game: Game, s: SkierState) -> Vector4i:
	if game.race != null:
		var snap := game.race.snapshot
		if snap.phase != _last_phase:
			if _last_phase == RaceSession.Phase.COUNTDOWN and snap.phase == RaceSession.Phase.RUNNING:
				_go_left = 1.0
			_last_phase = snap.phase
		if snap.phase == RaceSession.Phase.COUNTDOWN:
			return Vector4i(HudPages.Card.Kind.COUNT, mini(3, ceili(snap.countdown)), 0, 0)
		if _go_left > 0.0:
			return Vector4i(HudPages.Card.Kind.COUNT, 0, 0, 0)
	else:
		_last_phase = -1
	if s.mode == SkierState.Mode.FALLEN:
		return Vector4i(HudPages.Card.Kind.FALLEN, s.fall_reason, int(s.fall_time > 1.0), 0)
	if game.lifts != null:
		var ride := game.lifts.ride
		if ride.phase != LiftKinematics.Phase.NONE:
			return Vector4i(HudPages.Card.Kind.RIDE, ride.phase, ceili(ride.remaining), int(_skip_time / SKIP_HOLD * 20.0) if _skip_armed else 0)
		if game.play != Game.Play.RACE and s.mode == SkierState.Mode.SKI and game.lifts.prompt(s.pos, s.speed) != null:
			return Vector4i(HudPages.Card.Kind.PROMPT, 0, 0, 0)
	if game.tutorial != null:
		return Vector4i(HudPages.Card.Kind.LESSON, game.tutorial.index, int(game.tutorial.progress * 50.0), int(game.rig.comfort.settings["control"] == "body"))
	return Vector4i.ZERO


func _fill_card(state: Vector4i, game: Game) -> void:
	card.kind = state.x as HudPages.Card.Kind
	card.progress = -1.0
	card.hold = 0.0
	match card.kind:
		HudPages.Card.Kind.COUNT:
			card.title = str(state.y) if state.y > 0 else _texts.t("race.go")
		HudPages.Card.Kind.PROMPT:
			var s := game.sim.state
			card.title = _texts.local(game.lifts.prompt(s.pos, s.speed).lift["name"])
			card.action = _texts.t("vr.x.boardKey")
		HudPages.Card.Kind.FALLEN:
			var reasons: Array[String] = ["hud.fallen", "fall.landing", "fall.tree", "fall.rock", "fall.edge", "fall.net", "fall.prop"]
			card.title = _texts.t(reasons[state.y])
			card.action = _texts.t("vr.x.recoverKey")
		HudPages.Card.Kind.RIDE:
			var ride := game.lifts.ride
			card.title = _texts.local(ride.lift["name"])
			card.progress = ride.progress
			card.hold = state.w / 20.0
			card.action = _texts.t("vr.x.skipKey")
			match ride.phase:
				LiftKinematics.Phase.RIDING: card.text = _texts.t("lift.riding", { "time": _texts.time(state.z, 0) })
				LiftKinematics.Phase.UNLOADING: card.text = _texts.t("lift.unloading")
				_: card.text = _texts.t("lift.boarding")
		HudPages.Card.Kind.LESSON:
			var step: String = game.tutorial.key.trim_prefix("tutorial.")
			card.title = _texts.t(game.tutorial.key + ".title")
			card.aside = _texts.t("hud.step", { "n": state.y + 1, "total": Tutorial.KEYS.size() })
			card.text = _texts.t(game.tutorial.key)
			card.action = _texts.t(BODY_KEYS[step] if state.w == 1 else STICK_KEYS.get(step, "vr.stick." + step))
			card.progress = state.z / 50.0
