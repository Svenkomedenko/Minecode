class_name VrMenu
extends Node3D
## Izbornik u prostoru: ploha 1,6 x 1,0 m na 1,8 m od očiju, malo ispod pogleda i uvijek uspravna.
## Bira se zrakom iz bilo koje ručice ili palicom. Igru ne poziva, nego joj javlja signalima.

signal start_free(spawn_id: String, conditions: String)
signal start_race(race_id: String, difficulty: String, use_ghost: bool)
signal start_tutorial
signal restart
signal resume
signal to_menu
signal recenter
## Trenutačni stav igrača postaje neutralan; nakon toga igra zove `calibrated()`.
signal calibrate_height
signal clear_records
## Ključevi su isti kao u `Comfort.DEFAULTS` i u `Settings` preglednika.
signal setting_changed(key: String, value: Variant)
## Ruka je `Haptics.Hand`; igra pušta titraj i zvuk „click“.
signal clicked(hand: int)
signal hover_changed(hand: int)
signal screen_changed(screen: String)

const DISTANCE := 1.8
const DROP := 0.14
const WIDTH := 1.6
const PRESS := 0.6
const RELEASE := 0.35
## Ruka pri stiskanju okidača trzne, pa klik vrijedi i ako zraka malo sklizne s mete.
const SLIP := 45.0

var page: MenuPage
var panel: UiPanel
var texts: Texts
var is_open := false

var _hand := 1
var _held := [false, false]
var _a_held := false
var _b_held := false
var _aim := Vector3.FORWARD
var _aim_ready := false
var _point := Vector3(-1, -1, INF)
var _drag := ""
var _drag_hand := -1
var _stick_time := 0.0
var _stick_used := false
var _history: Array[String] = []
var _beam: MeshInstance3D
var _dot: MeshInstance3D
var _dirty := false


func _init(strings: Texts) -> void:
	texts = strings
	page = MenuPage.new(strings)
	# 1,25 piksela po milimetru je oko 39 po stupnju, više od zaslona svih podržanih naočala.
	panel = UiPanel.new(page, WIDTH, 1.25)
	add_child(panel)
	_beam = _mark(_stick_mesh(), 0.55)
	var ball := SphereMesh.new()
	ball.radius = 0.0075
	ball.height = 0.015
	ball.radial_segments = 12
	ball.rings = 6
	_dot = _mark(ball, 1.0)
	visible = false
	texts.changed.connect(_mark_dirty)


func _stick_mesh() -> Mesh:
	var rod := CylinderMesh.new()
	rod.top_radius = 0.0012
	rod.bottom_radius = 0.0028
	rod.height = 1.0
	rod.radial_segments = 6
	rod.rings = 1
	rod.cap_top = false
	rod.cap_bottom = false
	return rod


func _mark(shape: Mesh, alpha: float) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = Color(UiCanvas.SIGNAL, alpha)
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.render_priority = 20
	material.disable_fog = true
	node.mesh = shape
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.top_level = true
	add_child(node)
	return node


## Podaci iz planina.json i medalje.json; poziva se jednom, prije prvog otvaranja.
func setup(mountain: Dictionary, medals: Dictionary) -> void:
	page.setup(mountain, medals)
	_mark_dirty()


func set_settings(settings: Dictionary) -> void:
	page.settings = settings.duplicate()
	if settings.has("lang"):
		texts.set_lang(settings["lang"])
	_mark_dirty()


## id utrke -> { time, medal, date }
func set_records(records: Dictionary) -> void:
	page.records = records
	_mark_dirty()


## `player` je položaj na karti (x, z, smjer) za stanku.
func set_ride(racing: bool, player := Vector3.INF) -> void:
	page.racing = racing
	page.player = player
	_mark_dirty()


## Otvara zaslon ispred igrača. `head` je položaj glave u svijetu.
func open(screen: String, head: Transform3D) -> void:
	place(head)
	_history.clear()
	show_screen(screen)
	visible = true
	is_open = true
	# Okidač stisnut prije otvaranja ne smije ništa odabrati.
	_held = [true, true]
	_a_held = true
	_b_held = true
	_aim_ready = false


func close() -> void:
	visible = false
	is_open = false
	_drag = ""


## Ploha stoji uspravno: naginje se samo prema očima, nikad postrance.
func place(head: Transform3D) -> void:
	var ahead := -head.basis.z
	ahead.y = 0.0
	if ahead.length_squared() < 0.01:
		ahead = head.basis.y
		ahead.y = 0.0
	ahead = ahead.normalized()
	global_position = head.origin + ahead * DISTANCE + Vector3.DOWN * DROP
	look_at(head.origin, Vector3.UP, true)


func show_screen(screen: String) -> void:
	page.screen = screen
	page.confirm_clear = false
	page.hovered = ""
	page.pressed = ""
	page.focused = ""
	page.notice = ""
	_drag = ""
	_mark_dirty()
	screen_changed.emit(screen)


func show_result(result: RaceSession.Result, head: Transform3D) -> void:
	page.result = result
	page.race = result.race_id
	open("results", head)


func calibrated() -> void:
	if page.screen == "calibrate":
		_back()


func _mark_dirty() -> void:
	_dirty = true


# ---------------------------------------------------------------- ulaz

## Jednom u okviru dok je izbornik otvoren. Zrake su položaji `aim` obiju ručica u svijetu.
func update(dt: float, left_aim: Transform3D, right_aim: Transform3D, buttons: XrButtons, left_valid := true, right_valid := true) -> void:
	if not is_open:
		return
	_pick_hand(buttons, left_valid, right_valid)
	var aim := left_aim if _hand == 0 else right_aim
	var valid := left_valid if _hand == 0 else right_valid
	_pointer(dt, aim, valid)
	_trigger(buttons)
	_buttons(dt, buttons)
	if _dirty:
		_dirty = false
		panel.redraw()


func _pick_hand(buttons: XrButtons, left_valid: bool, right_valid: bool) -> void:
	if not _drag.is_empty():
		return
	var next := _hand
	if _hand == 0 and (buttons.right_trigger > PRESS or not left_valid) and right_valid:
		next = 1
	elif _hand == 1 and (buttons.left_trigger > PRESS or not right_valid) and left_valid:
		next = 0
	if next != _hand:
		_hand = next
		_aim_ready = false


func _pointer(dt: float, aim: Transform3D, valid: bool) -> void:
	_beam.visible = valid
	_dot.visible = false
	_point = Vector3(-1, -1, INF)
	if not valid:
		_hover("")
		return
	var ahead := -aim.basis.z.normalized()
	# Kratko zaglađivanje miri podrhtavanje, a za namjeran pokret kasni manje od dva okvira.
	var blend := 1.0 - exp(-dt / lerpf(0.05, 0.008, smoothstep(0.004, 0.05, _aim.distance_to(ahead))))
	_aim = _aim.slerp(ahead, blend).normalized() if _aim_ready else ahead
	_aim_ready = true
	_point = panel.intersect(aim.origin, _aim)
	var at := Vector2(_point.x, _point.y)
	var inside := Rect2(Vector2.ZERO, page.size).grow(30.0).has_point(at)
	var reach := _point.z if inside else 0.6
	if inside:
		_dot.visible = true
		_dot.global_position = aim.origin + _aim * (reach - 0.004)
	var turn := Basis.looking_at(_aim, Vector3.UP if absf(_aim.y) < 0.99 else Vector3.RIGHT) * Basis(Vector3.RIGHT, -PI * 0.5)
	_beam.global_transform = Transform3D(turn.scaled_local(Vector3(1.0, reach, 1.0)), aim.origin + _aim * reach * 0.5)
	if not _drag.is_empty():
		_slide(at)
		return
	if page.pressed.is_empty():
		var target := page.hit(at) if inside else null
		_hover(target.id if target != null else "")


func _hover(id: String) -> void:
	if id == page.hovered:
		return
	page.hovered = id
	if not id.is_empty():
		page.focused = ""
		hover_changed.emit(_hand)
	_mark_dirty()


func _trigger(buttons: XrButtons) -> void:
	for hand in 2:
		var pull := buttons.left_trigger if hand == 0 else buttons.right_trigger
		if not _held[hand] and pull > PRESS:
			_held[hand] = true
			if hand == _hand:
				_press()
		elif _held[hand] and pull < RELEASE:
			_held[hand] = false
			if hand == _hand:
				_release()


func _press() -> void:
	# Umjeravanje traži uspravan stav, a ne ciljanje: vrijedi okidač bilo gdje.
	if page.screen == "calibrate" and page.hovered.is_empty():
		clicked.emit(_hand)
		activate("calibrate")
		return
	var target := page.find(page.hovered)
	if target == null:
		return
	page.pressed = target.id
	if target.slider:
		_drag = target.id
		clicked.emit(_hand)
		_slide(Vector2(_point.x, _point.y))
	_mark_dirty()


func _release() -> void:
	var id := page.pressed
	page.pressed = ""
	_drag = ""
	_mark_dirty()
	var target := page.find(id)
	if target == null or target.slider:
		return
	if target.rect.grow(SLIP).has_point(Vector2(_point.x, _point.y)):
		clicked.emit(_hand)
		activate(id)


func _slide(at: Vector2) -> void:
	var target := page.find(_drag)
	if target != null:
		_set_slider(target, UiCanvas.slider_value(target, at))


func _set_slider(target: UiCanvas.Target, value: float) -> void:
	var next := clampf(snappedf(value, 0.05), target.span.x, target.span.y)
	if is_equal_approx(next, target.value):
		return
	target.value = next
	_change(target.id.trim_prefix("set:"), next)


func _buttons(dt: float, buttons: XrButtons) -> void:
	var a := buttons.a or buttons.x
	if a and not _a_held:
		var id := page.focused if not page.focused.is_empty() else page.hovered
		var target := page.find(id)
		if target != null and not target.slider:
			clicked.emit(_hand)
			activate(id)
	_a_held = a
	var b := buttons.b or buttons.y
	if b and not _b_held:
		if page.screen in ["free", "races", "settings", "credits", "calibrate"]:
			clicked.emit(_hand)
			_back()
		elif page.screen == "pause":
			clicked.emit(_hand)
			resume.emit()
	_b_held = b
	var stick := buttons.left_stick if buttons.left_stick.length() > buttons.right_stick.length() else buttons.right_stick
	if stick.length() < 0.45:
		_stick_used = false
		_stick_time = 0.0
		return
	if stick.length() < 0.65:
		return
	_stick_time -= dt
	if _stick_time > 0.0:
		return
	_stick_time = 0.16 if _stick_used else 0.42
	_stick_used = true
	if absf(stick.x) > absf(stick.y):
		navigate(Vector2(signf(stick.x), 0.0))
	else:
		navigate(Vector2(0.0, -signf(stick.y)))


## Pomiče odabir na najbližu metu u zadanom smjeru (y prema dolje); na klizaču lijevo i desno mijenja vrijednost.
func navigate(direction: Vector2) -> void:
	var from := page.find(page.focused)
	if from == null:
		from = page.find(page.hovered)
	if from == null:
		_focus(_first())
		return
	if from.slider and direction.x != 0.0 and page.focused == from.id:
		_set_slider(from, from.value + direction.x * 0.05)
		return
	var best: UiCanvas.Target = null
	var least := INF
	var start := from.rect.get_center()
	for target in page.targets:
		if target.id == from.id:
			continue
		var gap := target.rect.get_center() - start
		var along := gap.dot(direction)
		if along < 12.0:
			continue
		var across := absf(gap.dot(Vector2(direction.y, direction.x)))
		# Razmak se mjeri od ruba do ruba da široki gumb ne izgubi od uskog.
		var half := absf((from.rect.size + target.rect.size).dot(Vector2(direction.y, direction.x))) * 0.5
		var cost := along + 2.5 * maxf(0.0, across - half) + 0.15 * across
		if cost < least:
			least = cost
			best = target
	if best != null:
		_focus(best.id)


func _first() -> String:
	for id: String in ["resume", "start_free", "start_race", "restart", "calibrate"]:
		if page.find(id) != null:
			return id
	return page.targets[0].id if not page.targets.is_empty() else ""


func _focus(id: String) -> void:
	page.focused = id
	page.hovered = ""
	hover_changed.emit(_hand)
	_mark_dirty()


# ---------------------------------------------------------------- radnje

## Ista radnja za zraku, palicu i provjere.
func activate(id: String) -> void:
	var parts := id.split(":", true, 2)
	_mark_dirty()
	match parts[0]:
		"open": _open_screen(parts[1])
		"back": _back()
		"tutorial": start_tutorial.emit()
		"spawn": page.spawn = parts[1]
		"race": page.race = parts[1]
		"difficulty": page.difficulty = parts[1]
		"ghost": page.ghost = not page.ghost
		"tab":
			page.tab = parts[1]
			page.confirm_clear = false
		"start_free": start_free.emit(page.spawn, str(page.settings.get("conditions", "day")))
		"start_race": start_race.emit(page.race, page.difficulty, page.ghost and page.records.has(page.race))
		"resume": resume.emit()
		"restart": restart.emit()
		"to_menu": to_menu.emit()
		"recenter": recenter.emit()
		"calibrate": calibrate_height.emit()
		"clear": page.confirm_clear = true
		"clear_no": page.confirm_clear = false
		"clear_yes":
			page.confirm_clear = false
			page.records = {}
			clear_records.emit()
		"toggle": _change(parts[1], not bool(page.settings.get(parts[1], parts[1] == "musicOn")))
		"set": _choose(parts[1], parts[2])
	# Igra zatvara izbornik čim krene; ostane li otvoren, planina se još učitava pa odabir čeka.
	if is_open and parts[0] in ["start_free", "start_race", "tutorial"]:
		page.notice = "loading.wait"


func _choose(key: String, value: String) -> void:
	if key == "turning":
		_change("turn", "smooth" if value == "smooth" else "snap")
		if value != "smooth":
			_change("snap_angle", int(value))
	else:
		_change(key, int(value) if value.is_valid_int() else value)


func _change(key: String, value: Variant) -> void:
	page.settings[key] = value
	if key == "lang":
		texts.set_lang(value)
	_mark_dirty()
	setting_changed.emit(key, value)


func _open_screen(screen: String) -> void:
	_history.append(page.screen)
	show_screen(screen)


func _back() -> void:
	var last := "main" if _history.is_empty() else _history[-1]
	if not _history.is_empty():
		_history.remove_at(_history.size() - 1)
	show_screen(last)
