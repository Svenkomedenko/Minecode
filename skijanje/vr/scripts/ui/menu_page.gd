class_name MenuPage
extends UiCanvas
## Svi zasloni izbornika. Stanje mijenja `VrMenu`; ovdje se samo crta i prijavljuju mete.

const AREA := Vector2(1600.0, 1000.0)
const SCREENS: Array[String] = ["main", "free", "races", "settings", "credits", "pause", "results", "calibrate"]
const TABS: Array[String] = ["control", "comfort", "sound", "game"]
const CONDITIONS: Array[String] = ["day", "sunset", "night", "snow"]
const DIFFICULTIES: Array[String] = ["easy", "medium", "hard"]
const MEDALS: Array[String] = ["gold", "silver", "bronze"]
const M := 56.0

var screen := "main"
var tab := "control"
var spawn := ""
var race := ""
var difficulty := "medium"
var ghost := true
var confirm_clear := false
var settings := {}
var mountain := {}
var medals := {}
var records := {}
var result: RaceSession.Result
## Vožnja u tijeku je utrka; mijenja izbore na stanci.
var racing := false
var player := Vector3.INF
## Ključ poruke preko dna stranice.
var notice := ""

var _map := PisteMap.new()
var _backdrop: Texture2D = load("res://ui/planina.jpg")
var _logos := { "hr": load("res://ui/natpis-hr.png"), "en": load("res://ui/natpis-en.png") }
var _profiles := {}
var _profile := PackedVector2Array()


func _init(strings: Texts) -> void:
	super(strings, AREA)


func setup(data: Dictionary, times: Dictionary) -> void:
	mountain = data
	medals = times
	_map.setup(data)
	spawn = data["spawns"][0]["id"]
	race = data["races"][0]["id"]
	_profiles.clear()
	for r: Dictionary in data["races"]:
		_profiles[r["id"]] = _measure(r)


## Duljina i visinski profil utrke: x je put od starta, y visina.
static func _measure(r: Dictionary) -> PackedVector2Array:
	var out := PackedVector2Array()
	var points: Array = [r["start"]]
	points.append_array(r["gates"])
	points.append(r["finish"])
	var run := 0.0
	var last := Vector3.ZERO
	for i in points.size():
		var p := Vector3(points[i]["x"], points[i]["y"], points[i]["z"])
		run += p.distance_to(last) if i > 0 else 0.0
		last = p
		out.append(Vector2(run, p.y))
	return out


func by_id(list: String, id: String) -> Dictionary:
	for item: Dictionary in mountain[list]:
		if item["id"] == id:
			return item
	return {}


func medal_times(id: String) -> Dictionary:
	return medals.get(id, by_id("races", id).get("medals", {}))


func _paint() -> void:
	match screen:
		"main": _main()
		"free": _free()
		"races": _races()
		"settings": _settings()
		"credits": _credits()
		"pause": _pause()
		"results": _results()
		"calibrate": _calibrate()
	if not notice.is_empty():
		slab(Rect2(400, 440, 800, 120), SIGNAL)
		label(texts.t(notice), 795, 500, 56, INK, display, 720, Align.CENTER)


func _header(title: String) -> void:
	box(Rect2(Vector2.ZERO, AREA), PAPER)
	button("back", Rect2(M, 40, 104, 92), "", "plain", "back")
	label(title, M + 136, 86, 88, INK, display, 1100)


## Kosi rez kroz stranicu: narančasti rub i uska sjena leda uz njega.
func _cut(top: float, bottom: float, fill: Color) -> void:
	quad(Vector2(0, 0), Vector2(top, 0), Vector2(bottom, AREA.y), Vector2(0, AREA.y), fill)
	quad(Vector2(top, 0), Vector2(top + 8, 0), Vector2(bottom + 8, AREA.y), Vector2(bottom, AREA.y), ICE)
	quad(Vector2(top + 8, 0), Vector2(top + 27, 0), Vector2(bottom + 27, AREA.y), Vector2(bottom + 8, AREA.y), SIGNAL)


# ---------------------------------------------------------------- početni zaslon

func _main() -> void:
	draw_texture_rect(_backdrop, Rect2(Vector2.ZERO, AREA), false)
	_cut(700, 930, SNOW)
	var logo: Texture2D = _logos[texts.lang]
	draw_texture_rect(logo, Rect2(M, 54, 560, 560.0 * logo.get_height() / logo.get_width()), false)
	label(texts.t("app.tagline"), M, 206, BODY, INK_SOFT, body, 620)
	var y := 276.0
	for item: String in ["free", "races", "tutorial"]:
		_entry("open:" + item if item != "tutorial" else "tutorial", y, texts.t("menu." + item), texts.t("menu.%sHint" % item))
		y += 164.0
	button("open:settings", Rect2(M, 832, 330, 104), texts.t("menu.settings"), "plain", "settings")
	button("open:credits", Rect2(M + 354, 832, 270, 104), texts.t("menu.credits"), "plain", "info")
	segments("set:lang", Rect2(1332, 44, 220, 88), ["hr", "en"], ["HR", "EN"], texts.lang)


func _entry(id: String, y: float, title: String, hint: String) -> void:
	var rect := Rect2(M - 20, y, 700, 148)
	add_target(id, rect)
	var active := state_of(id) > 0
	if active:
		quad(Vector2(M - 20, y + 8), Vector2(M, y + 8), Vector2(M + 28, y + 136), Vector2(M + 8, y + 136), SIGNAL)
	var x := M + (44.0 if active else 0.0)
	label(title, x, y + 50, 92, INK, display, 620)
	label(hint, x + (8.0 if active else 0.0), y + 114, 40, INK_SOFT, body, 620)


# ---------------------------------------------------------------- slobodna vožnja

func _free() -> void:
	_header(texts.t("free.title"))
	var y := 160.0
	for s: Dictionary in mountain["spawns"]:
		var id: String = "spawn:" + s["id"]
		var piste := by_id("pistes", s["pisteId"])
		var rect := Rect2(M, y, 590, 90)
		add_target(id, rect)
		var on: bool = s["id"] == spawn
		box(Rect2(rect.position, Vector2(590, 88)), INK if on else (ICE_HOVER if state_of(id) > 0 else SNOW))
		badge(piste["number"], Vector2(M + 52, y + 44), 28.0, PISTE[piste["color"]])
		if on and piste["color"] == "black":
			draw_arc(Vector2(M + 52, y + 44), 28.0, 0.0, TAU, 40, SNOW, 3.0, true)
		label(texts.local(s["name"]), M + 100, y + 44, 46, SNOW if on else INK, display, 470)
		if focused == id:
			outline(rect)
		y += 92.0
	var start := by_id("spawns", spawn)
	var piste := by_id("pistes", start["pisteId"])
	var map := Rect2(678, 160, 446, 642)
	_map.paint(self, map, mountain, piste["id"], Vector2(start["x"], start["z"]))
	_piste_card(Rect2(1124, 160, 420, 642), piste, start)

	var icons: Array[String] = CONDITIONS
	var names: Array[String] = []
	for c in CONDITIONS:
		names.append(texts.t("conditions." + c))
	segments("set:conditions", Rect2(M, 838, 1068, 106), CONDITIONS, names, settings.get("conditions", "day"), icons)
	button("start_free", Rect2(1156, 832, 388, 118), texts.t("free.start"), "primary", "", 66)


func _piste_card(rect: Rect2, piste: Dictionary, start: Dictionary) -> void:
	box(rect, SNOW)
	var x := rect.position.x + 34.0
	var room := rect.size.x - 60.0
	var color: String = piste["color"]
	box(Rect2(rect.position, Vector2(rect.size.x, 12)), PISTE[color])
	label(texts.local(piste["name"]), x, 222, 58, INK, display, room)
	label(texts.t("piste." + color), x, 276, SMALL + 2, INK_SOFT, body, room)
	figure(texts.t("free.length"), texts.num(piste["length"]) + " m", x, 350, room)
	figure(texts.t("free.drop"), texts.num(piste["drop"]) + " m", x, 474, room)
	figure(texts.t("free.slope"), "%s° / %s°" % [texts.num(roundf(piste["avgSlope"])), texts.num(roundf(piste["maxSlope"]))], x, 598, room)
	box(Rect2(x, 682, room, 3), RULE)
	label(texts.t("free.altitude", { "m": texts.num(roundf(start["y"])) }), x, 716, SMALL, INK, body, room)
	if piste["floodlit"]:
		icon("night", Vector2(x + 18, 768), 38, INK)
		label(texts.t("free.floodlit"), x + 48, 768, SMALL, INK, body, room - 48)


# ---------------------------------------------------------------- utrke

func _races() -> void:
	_header(texts.t("races.title"))
	var x := M
	for r: Dictionary in mountain["races"]:
		_race_card(Rect2(x, 160, 480, 642), r)
		x += 504.0
	var names: Array[String] = []
	for d in DIFFICULTIES:
		names.append(texts.t("races." + d))
	segments("difficulty", Rect2(M, 838, 560, 106), DIFFICULTIES, names, difficulty)
	var has_ghost := records.has(race)
	var middle := 891.0
	if has_ghost:
		toggle("ghost", Rect2(644, 838, 144, 106), ghost)
		paragraph(texts.t("races.ghost"), 804, middle - 22, SMALL, INK, 330, 2)
	else:
		paragraph(texts.t("races.ghostNone"), 656, middle - 22, SMALL, INK_SOFT, 480, 2)
	button("start_race", Rect2(1156, 832, 388, 118), texts.t("races.start"), "primary", "", 66)


func _race_card(rect: Rect2, r: Dictionary) -> void:
	var id: String = r["id"]
	var key := "race:" + id
	add_target(key, rect)
	var on := id == race
	box(rect, SNOW)
	var x := rect.position.x + 28.0
	var room := rect.size.x - 56.0
	label(texts.t("races." + str(r["kind"])), x, 208, 68, INK, display, room)
	label(texts.local(r["name"]), x, 266, SMALL, INK_SOFT, body, room)
	var line: PackedVector2Array = _profiles[id]
	_profile_of(Rect2(rect.position.x, 316, rect.size.x, 254), r, line, on)
	var y := 602.0
	var column := room / 3.0
	var facts: Array = [["races.gates", str((r["gates"] as Array).size())], ["races.length", texts.num(line[-1].x) + " m"], ["races.drop", texts.num(line[0].y - line[-1].y) + " m"]]
	# Naziv „Visinska razlika“ ne stane u trećinu kartice, pa brojke stoje uz ikonu i jedinicu.
	label("%s %s" % [facts[0][1], texts.t("races.gates").to_lower()], x, y, SMALL, INK, strong, column)
	label(facts[1][1], x + column * 1.55, y, SMALL, INK, strong, column, Align.CENTER)
	label("↓ " + str(facts[2][1]) if display.has_char(0x2193) else "−" + str(facts[2][1]), rect.end.x - 28.0, y, SMALL, INK, strong, column, Align.RIGHT)
	box(Rect2(x, 634, room, 3), RULE)
	if records.has(id):
		var record: Dictionary = records[id]
		label(texts.t("races.best"), x, 676, SMALL, INK_SOFT, body, 230)
		label(texts.time(record["time"]), rect.end.x - (84.0 if record.get("medal") else 28.0), 676, 50, INK, display, 190, Align.RIGHT)
		if record.get("medal"):
			medal(Vector2(rect.end.x - 50, 676), 22, record["medal"])
	else:
		label(texts.t("races.noBest"), x, 676, SMALL, INK_SOFT, body, room)
	var times := medal_times(id)
	for i in 3:
		var left := x + i * (room / 3.0 + 4.0)
		medal(Vector2(left + 17, 752), 17, MEDALS[i])
		label(texts.time(times[MEDALS[i]], 1), left + 42, 752, SMALL, INK, strong, 100)
	if on:
		draw_rect(rect.grow(-4), INK, false, 8.0)
	if state_of(key) > 0:
		outline(rect, SIGNAL, 7.0)


func _profile_of(rect: Rect2, r: Dictionary, line: PackedVector2Array, on: bool) -> void:
	var top := line[0].y
	var drop := top - line[-1].y
	_profile.resize(line.size() + 2)
	for i in line.size():
		_profile[i] = Vector2(rect.position.x + rect.size.x * line[i].x / line[-1].x, rect.position.y + 56 + (rect.size.y - 70) * (top - line[i].y) / drop)
	_profile[line.size()] = rect.end
	_profile[line.size() + 1] = Vector2(rect.position.x, rect.end.y)
	draw_colored_polygon(_profile, ICE)
	var gates: Array = r["gates"]
	var skip := maxi(1, gates.size() / 24)
	for i in range(0, gates.size(), skip):
		var p := _profile[i + 1]
		var color: Color = PISTE["red"] if gates[i]["color"] == "red" else PISTE["blue"]
		draw_line(p, p - Vector2(0, 44), color, 2.5, true)
		box(Rect2(p - Vector2(0, 46), Vector2(12, 18)), color)
	for i in line.size() - 1:
		draw_line(_profile[i], _profile[i + 1], SIGNAL if on else INK, 5.0, true)


# ---------------------------------------------------------------- postavke

func _settings() -> void:
	_header(texts.t("settings.title"))
	var titles := { "control": texts.t("vr.x.controlTab"), "comfort": texts.t("vr.comfort"), "sound": texts.t("settings.sound"), "game": texts.t("settings.game") }
	var y := 172.0
	for t in TABS:
		var id := "tab:" + t
		var rect := Rect2(M, y, 330, 104)
		add_target(id, rect)
		var on := t == tab
		slab(rect, INK if on else (ICE_HOVER if state_of(id) > 0 else ICE))
		label(titles[t], M + 32, y + 52, 52, SNOW if on else INK, display, 260)
		if focused == id:
			outline(rect)
		y += 118.0
	box(Rect2(420, 172, 1124, 772), SNOW)
	match tab:
		"control": _tab_control()
		"comfort": _tab_comfort()
		"sound": _tab_sound()
		"game": _tab_game()


func _row(index: float, title: String, hint := "") -> Rect2:
	var y := 196.0 + index * 122.0
	if hint.is_empty():
		label(title, 456, y + 50, BODY, INK, strong, 350)
	else:
		label(title, 456, y + 26, BODY, INK, strong, 350)
	return Rect2(820, y, 690, 100)


func _choice(index: float, title: String, key: String, values: Array, names: Array[String], current: Variant = null) -> void:
	segments("set:" + key, _row(index, title), values, names, settings.get(key) if current == null else current)


func _tab_control() -> void:
	var by_body: bool = settings.get("control", "body") == "body"
	_choice(0, texts.t("vr.x.controlFull"), "control", ["body", "stick"], [texts.t("vr.controlBody"), texts.t("vr.controlSticks")])
	paragraph(texts.t("vr.controlBodyHint" if by_body else "vr.controlSticksHint"), 456, 344, SMALL, INK_SOFT, 1050, 1)
	_choice(1.6, texts.t("vr.x.posture"), "posture", ["auto", "standing", "seated"], [texts.t("vr.x.postureAuto"), texts.t("vr.x.standing"), texts.t("vr.x.seated")])
	var grade: float = settings.get("sensitivity", 1.0)
	slider("set:sensitivity", _row(2.7, texts.t("vr.x.sensitivity")), grade, Vector2(0.5, 2.0), "%d %%" % roundi(grade * 100.0))
	var shake: float = settings.get("haptics", 0.8)
	slider("set:haptics", _row(3.8, texts.t("vr.x.haptics")), shake, Vector2(0.0, 1.0), "%d %%" % roundi(shake * 100.0))
	button("open:calibrate", Rect2(456, 806, 510, 106), texts.t("vr.x.calibrate"))
	button("recenter", Rect2(1000, 806, 510, 106), texts.t("vr.recenter"))


func _tab_comfort() -> void:
	_choice(0, texts.t("vr.vignette"), "vignette", [0, 1, 2, 3], [texts.t("common.off"), texts.t("vr.vignetteLight"), texts.t("vr.x.vignetteMedium"), texts.t("vr.vignetteStrong")])
	var turning := "smooth" if settings.get("turn", "smooth") == "smooth" else str(settings.get("snap_angle", 30))
	_choice(1.25, texts.t("vr.snapTurn"), "turning", ["smooth", "30", "45"], [texts.t("vr.snapTurnSmooth"), texts.t("vr.x.turnStep", { "deg": 30 }), texts.t("vr.x.turnStep", { "deg": 45 })], turning)
	var units: String = settings.get("units", "kmh")
	var limits: Array[String] = [texts.t("common.off")]
	for limit: int in [30, 45]:
		limits.append("%d %s" % [texts.speed(limit / 3.6, units), texts.unit(units)])
	_choice(2.5, texts.t("vr.speedLimit"), "speed_limit", [0, 30, 45], limits)
	box(Rect2(456, 690, 1054, 3), RULE)
	paragraph(texts.t("vr.comfortHint"), 456, 740, SMALL, INK_SOFT, 1054, 4)


func _tab_sound() -> void:
	var master: float = settings.get("master", 0.8)
	slider("set:master", _row(0, texts.t("settings.master")), master, Vector2(0, 1), "%d %%" % roundi(master * 100.0))
	var effects: float = settings.get("effects", 0.8)
	slider("set:effects", _row(1.25, texts.t("settings.effects")), effects, Vector2(0, 1), "%d %%" % roundi(effects * 100.0))
	var row := _row(2.5, texts.t("settings.musicOn"))
	toggle("toggle:musicOn", Rect2(row.position, Vector2(160, 100)), settings.get("musicOn", true))
	var music: float = settings.get("music", 0.5)
	slider("set:music", _row(3.75, texts.t("settings.music")), music, Vector2(0, 1), "%d %%" % roundi(music * 100.0))


func _tab_game() -> void:
	_choice(0, texts.t("settings.lang"), "lang", ["hr", "en"], ["Hrvatski", "English"], texts.lang)
	_choice(1.1, texts.t("settings.units"), "units", ["kmh", "mph"], [texts.t("hud.kmh"), texts.t("hud.mph")])
	_choice(2.2, texts.t("settings.quality"), "quality", ["auto", "low", "medium", "high"], [texts.t("settings.auto"), texts.t("settings.low"), texts.t("settings.medium"), texts.t("settings.high")])
	var row := _row(3.3, texts.t("settings.assist"))
	toggle("toggle:assist", Rect2(row.position, Vector2(160, 100)), settings.get("assist", false))
	if confirm_clear:
		label(texts.t("settings.clearConfirm"), 456, 859, BODY, INK, strong, 520)
		button("clear_yes", Rect2(1000, 806, 246, 106), texts.t("settings.clearYes"), "primary")
		button("clear_no", Rect2(1264, 806, 246, 106), texts.t("common.cancel"))
	elif not records.is_empty():
		button("clear", Rect2(820, 806, 510, 106), texts.t("settings.clearRecords"))


# ---------------------------------------------------------------- ostalo

func _credits() -> void:
	draw_texture_rect(_backdrop, Rect2(Vector2.ZERO, AREA), false)
	_cut(1130, 1360, PAPER)
	button("back", Rect2(M, 40, 104, 92), "", "plain", "back")
	label(texts.t("credits.title"), M + 136, 86, 88, INK, display, 800)
	var y := paragraph(texts.t("credits.lead"), M, 186, BODY, INK, 1060, 3)
	y += 34.0
	for part: Array in [["credits.mountain", "credits.mountainText"], ["credits.fonts", "credits.fontsText"], ["credits.tech", "vr.x.tech"], ["credits.assets", "credits.assetsText"]]:
		label(texts.t(part[0]), M, y, 50, INK, display, 500)
		y = paragraph(texts.t(part[1]), M, y + 52, SMALL, INK_SOFT, 1080, 2) + 22.0


func _pause() -> void:
	box(Rect2(Vector2.ZERO, AREA), PAPER)
	_cut(860, 1040, INK)
	label(texts.t("pause.title"), M, 104, 116, SNOW, display, 700)
	var items: Array = [["resume", "pause.resume", "primary", "play"], ["restart", "pause.restart", "dark", "restart"]]
	items.append(["open:races", "results.races", "dark", "gate"] if racing else ["open:free", "vr.menuPlaces", "dark", "mountain"])
	items.append_array([["recenter", "vr.recenter", "dark", "check"], ["open:settings", "pause.settings", "dark", "settings"], ["to_menu", "pause.menu", "dark", "home"]])
	var y := 196.0
	for item: Array in items:
		var tall := 134.0 if item[2] == "primary" else 110.0
		button(item[0], Rect2(M, y, 720, tall), texts.t(item[1]), item[2], item[3], 64 if item[2] == "primary" else 52)
		y += tall + 16.0
	_map.paint(self, Rect2(1082, 164, 462, 664), mountain, "", Vector2.INF, player)
	label(texts.t("free.map"), 1082, 104, 56, INK, display, 462)
	if player.is_finite():
		disc(Vector2(1100, 880), 15, SIGNAL)
		label(texts.t("map.you"), 1130, 880, SMALL, INK, body, 410)


static func medal_name(value: RaceSession.Medal) -> String:
	return ["", "bronze", "silver", "gold"][value]


func _results() -> void:
	box(Rect2(Vector2.ZERO, AREA), PAPER)
	_cut(850, 1080, INK)
	if result == null:
		return
	var r := by_id("races", result.race_id)
	label("%s · %s" % [texts.t("races." + str(r["kind"])), texts.local(r["name"])], M, 84, BODY, INK_PALE, display, 780)
	label(texts.time(result.time), M, 196, 190, SNOW, display, 790)
	var won := medal_name(result.medal)
	var x := M
	if not won.is_empty():
		medal(Vector2(M + 48, 354), 48, won)
		x = M + 124
	label(texts.t("medal." + (won if not won.is_empty() else "none")), x, 332, 64, SNOW, display, 640)
	label(texts.t("results.place", { "n": result.rank }), x, 386, SMALL + 2, INK_PALE, body, 640)
	var y := 470.0
	if result.record:
		slab(Rect2(M, y - 38, 520, 78), GOLD)
		label(texts.t("results.record"), M + 28, y, 50, INK, display, 450)
		y += 86.0
	if is_finite(result.previous_best):
		label("%s: %s" % [texts.t("results.vsBest"), texts.delta(result.time - result.previous_best)], M, y, BODY, SNOW, body, 860)
		y += 56.0
	if result.missed > 0:
		label("%s: %d" % [texts.t("results.missed"), result.missed], M, y, BODY, SNOW, body, 860)
		y += 56.0
	if result.medal < RaceSession.Medal.GOLD:
		var next := medal_name((result.medal + 1) as RaceSession.Medal)
		var short: float = result.time - float(medal_times(result.race_id)[next])
		if short > 0.0:
			label(texts.t("results.next", { "medal": texts.t("medal." + next).to_lower(), "time": texts.num(short, 2) }), M, y, BODY - 2, SNOW, body, 890)
	button("restart", Rect2(M, 730, 560, 118), texts.t("results.retry"), "primary", "restart", 60)
	button("open:races", Rect2(M, 866, 440, 100), texts.t("results.races"), "dark")
	button("to_menu", Rect2(M + 460, 866, 440, 100), texts.t("pause.menu"), "dark")
	_tables()


func _tables() -> void:
	var left := 1128.0
	var room := 428.0
	label(texts.t("results.standings"), left, 74, 56, INK, display, room)
	box(Rect2(left, 112, room, 6), INK)
	var y := 156.0
	for i in mini(result.standings.size(), 6):
		var row := result.standings[i]
		if row.player:
			box(Rect2(left - 12, y - 36, room + 24, 72), ICE)
			box(Rect2(left - 12, y - 36, 9, 72), SIGNAL)
		label(str(i + 1), left + 8, y, SMALL, INK, strong, 40)
		label(texts.t("results.you") if row.player else row.name, left + 48, y, SMALL, INK, strong if row.player else body, 232)
		label(texts.time(row.time) if i == 0 else "+" + texts.num(row.time - result.standings[0].time, 2), left + room, y, SMALL, INK, strong, 150, Align.RIGHT)
		y += 74.0
	y = maxf(y + 34.0, 600.0)
	left += 30.0
	room -= 30.0
	label(texts.t("results.splits"), left, y, 56, INK, display, room)
	box(Rect2(left, y + 38, room, 6), INK)
	y += 82.0
	for i in mini(result.splits.size(), 4):
		label(texts.t("race.split", { "n": i + 1 }), left + 8, y, SMALL, INK, body, 230)
		label(texts.time(result.splits[i]), left + room, y, SMALL, INK, strong, 160, Align.RIGHT)
		y += 66.0


func _calibrate() -> void:
	box(Rect2(Vector2.ZERO, AREA), PAPER)
	_cut(980, 1190, INK)
	label(texts.t("vr.height"), M, 110, 92, SNOW, display, 850)
	var y := paragraph(texts.t("vr.heightHint"), M, 280, 74, SNOW, 860, 3, display)
	paragraph(texts.t("vr.x.calibrateSeated"), M, y + 50, BODY, INK_PALE, 880, 3)
	button("calibrate", Rect2(M, 800, 470, 134), texts.t("vr.x.calibrate"), "primary", "", 60)
	# Skijaš u uspravnom stavu i mjera visine uz njega.
	var x := 1360.0
	disc(Vector2(x, 250), 58, INK)
	quad(Vector2(x - 26, 246), Vector2(x + 58, 238), Vector2(x + 58, 262), Vector2(x - 26, 268), SIGNAL)
	quad(Vector2(x - 74, 324), Vector2(x + 74, 324), Vector2(x + 54, 590), Vector2(x - 54, 590), INK)
	quad(Vector2(x - 54, 600), Vector2(x - 6, 600), Vector2(x - 12, 822), Vector2(x - 50, 822), INK_SOFT)
	quad(Vector2(x + 6, 600), Vector2(x + 54, 600), Vector2(x + 50, 822), Vector2(x + 12, 822), INK_SOFT)
	quad(Vector2(x - 58, 830), Vector2(x - 8, 830), Vector2(x - 8, 866), Vector2(x - 58, 866), INK)
	quad(Vector2(x + 8, 830), Vector2(x + 58, 830), Vector2(x + 58, 866), Vector2(x + 8, 866), INK)
	box(Rect2(x - 130, 874, 260, 12), SIGNAL)
	box(Rect2(x + 160, 192, 6, 694), RULE)
	for i in 9:
		box(Rect2(x + 142, 192 + i * 85.8, 42, 5), INK_SOFT)
