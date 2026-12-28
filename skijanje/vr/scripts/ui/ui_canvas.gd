class_name UiCanvas
extends Control
## Površina na kojoj se sučelje crta u jednom potezu. Jedna jedinica je jedan milimetar u prostoru, pa se veličine
## slova i meta čitaju izravno: na 1,8 m stupanj vida iznosi 31 mm.
##
## Crta se samo na zahtjev (`refresh`), pa miran izbornik ne troši ništa. Svaki natpis i meta bilježe svoj pravokutnik;
## provjere iz njih otkrivaju prelijevanje i preklapanje.

const SNOW := Color("#ffffff")
const PAPER := Color("#f2f6f9")
const ICE := Color("#d8e5ee")
const ICE_HOVER := Color("#bdd3e2")
const RULE := Color("#c2d2df")
const INK := Color("#0e1f3d")
const INK_LIFT := Color("#24395f")
const INK_LIFT_HOVER := Color("#35507f")
const INK_SOFT := Color("#44587a")
## Sporedni tekst na tamnoj podlozi.
const INK_PALE := Color("#a9bdd0")
const SIGNAL := Color("#ff5a1f")
const SIGNAL_HOVER := Color("#ff7440")
const GOLD := Color("#efb52b")
const SILVER := Color("#aebccb")
const BRONZE := Color("#c4783c")
const PISTE := { "green": Color("#148a4a"), "blue": Color("#1763c6"), "red": Color("#cf1f2e"), "black": Color("#14181f") }

## Tijelo teksta 1,34° (42 mm na 1,8 m), najmanji natpis 1,15°.
const BODY := 42
const SMALL := 36
const SLANT := 18.0

enum Align { LEFT, CENTER, RIGHT }


class Target:
	extends RefCounted
	var id := ""
	var rect := Rect2()
	## Klizač: raspon i korak; gumb ima `slider` false.
	var slider := false
	var value := 0.0
	var span := Vector2(0.0, 1.0)


static var display: Font
static var body: Font
static var strong: Font
static var _icons := {}

var texts: Texts
var targets: Array[Target] = []
var hovered := ""
var pressed := ""
var focused := ""
## Popunjava se samo dok je `audit` uključen.
var audit := false
var labels: Array[Dictionary] = []
var problems: Array[String] = []

var _quad := PackedVector2Array([Vector2.ZERO, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO])


static func _fonts() -> void:
	if display != null:
		return
	# Brojke stalne širine: vrijeme i brzina ne smiju poskakivati.
	var figures := { TextServerManager.get_primary_interface().name_to_tag("tnum"): 1 }
	display = _variation("res://ui/sofia-uska.ttf", figures)
	body = _variation("res://ui/sofia-tekst.ttf", figures)
	strong = _variation("res://ui/sofia-tekst-jaka.ttf", figures)


static func _variation(path: String, features: Dictionary) -> Font:
	var font := FontVariation.new()
	font.base_font = load(path)
	font.opentype_features = features
	return font


func _init(strings: Texts, area: Vector2) -> void:
	_fonts()
	texts = strings
	size = area
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func refresh() -> void:
	queue_redraw()


func _draw() -> void:
	targets.clear()
	labels.clear()
	problems.clear()
	_paint()


## Nasljednik ovdje crta sadržaj.
func _paint() -> void:
	pass


func find(id: String) -> Target:
	for target in targets:
		if target.id == id:
			return target
	return null


## Meta pod točkom; `margin` proširuje mete jer ruka u prostoru podrhtava.
func hit(at: Vector2, margin := 8.0) -> Target:
	for target in targets:
		if target.rect.has_point(at):
			return target
	for target in targets:
		if target.rect.grow(margin).has_point(at):
			return target
	return null


func add_target(id: String, rect: Rect2) -> Target:
	var target := Target.new()
	target.id = id
	target.rect = rect
	targets.append(target)
	if audit and (rect.size.x < 48.0 or rect.size.y < 48.0):
		problems.append("premala meta " + id)
	return target


# ---------------------------------------------------------------- oblici

func box(rect: Rect2, color: Color) -> void:
	draw_rect(rect, color)


## Ploha s kosim desnim rubom; `left` kosi i lijevi.
func slab(rect: Rect2, color: Color, slant := SLANT, left := 0.0) -> void:
	_quad[0] = rect.position + Vector2(left, 0.0)
	_quad[1] = Vector2(rect.end.x, rect.position.y)
	_quad[2] = Vector2(rect.end.x - slant, rect.end.y)
	_quad[3] = Vector2(rect.position.x, rect.end.y)
	draw_colored_polygon(_quad, color)


func quad(a: Vector2, b: Vector2, c: Vector2, d: Vector2, color: Color) -> void:
	_quad[0] = a
	_quad[1] = b
	_quad[2] = c
	_quad[3] = d
	draw_colored_polygon(_quad, color)


func outline(rect: Rect2, color := SIGNAL, width := 7.0) -> void:
	draw_rect(rect.grow(width * 0.5 + 4.0), color, false, width)


func icon(icon_name: String, center: Vector2, extent: float, color: Color) -> void:
	if not _icons.has(icon_name):
		_icons[icon_name] = load("res://ui/ikone/%s.svg" % icon_name)
	var texture: Texture2D = _icons[icon_name]
	draw_texture_rect(texture, Rect2(center - Vector2.ONE * extent * 0.5, Vector2.ONE * extent), false, color)


func disc(center: Vector2, radius: float, color: Color) -> void:
	draw_circle(center, radius, color, true, -1.0, true)


func badge(number: int, center: Vector2, radius: float, color: Color) -> void:
	disc(center, radius, color)
	draw_string(display, center + Vector2(-radius, radius * 0.43), str(number), HORIZONTAL_ALIGNMENT_CENTER, radius * 2.0, int(radius * 1.25), SNOW)


func medal(center: Vector2, radius: float, kind: String) -> void:
	var color := medal_color(kind)
	disc(center, radius, color.darkened(0.22))
	disc(center, radius * 0.74, color)


static func medal_color(kind: String) -> Color:
	return GOLD if kind == "gold" else SILVER if kind == "silver" else BRONZE


# ---------------------------------------------------------------- slova

func width_of(text: String, font: Font, points: int) -> float:
	return font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1.0, points).x


## Jedan red, okomito centriran oko `y`. Predug tekst se smanji do 80 %, a preko toga bilježi kao pogreška.
func label(text: String, x: float, y: float, points: int, color: Color, font: Font = body, max_width := 0.0, align := Align.LEFT) -> float:
	var wide := width_of(text, font, points)
	var fitted := points
	if max_width > 0.0 and wide > max_width:
		fitted = maxi(int(points * max_width / wide), int(points * 0.8))
		wide = width_of(text, font, fitted)
		if audit and wide > max_width + 1.0:
			problems.append("predugo %d > %d: %s" % [wide, max_width, text])
	var left := x - (wide * 0.5 if align == Align.CENTER else wide if align == Align.RIGHT else 0.0)
	draw_string(font, Vector2(left, y + fitted * 0.35), text, HORIZONTAL_ALIGNMENT_LEFT, -1.0, fitted, color)
	if audit:
		var area := Rect2(left, y - fitted * 0.42, wide, fitted * 0.84)
		labels.append({ "text": text, "rect": area, "points": fitted })
		if not Rect2(Vector2.ZERO, size).encloses(area):
			problems.append("izvan ruba: " + text)
	return wide


## Više redova; vraća y ispod zadnjeg. `y` je sredina prvog reda.
func paragraph(text: String, x: float, y: float, points: int, color: Color, wrap: float, max_lines := 4, font: Font = body, align := Align.LEFT) -> float:
	var line := ""
	var at := y
	var count := 0
	for word in text.split(" "):
		var longer := word if line.is_empty() else line + " " + word
		if line.is_empty() or width_of(longer, font, points) <= wrap:
			line = longer
			continue
		label(line, x, at, points, color, font, wrap, align)
		at += points * 1.26
		count += 1
		line = word
	label(line, x, at, points, color, font, wrap, align)
	count += 1
	if audit and count > max_lines:
		problems.append("previše redova (%d): %s" % [count, text])
	return at + points * 1.26


# ---------------------------------------------------------------- dijelovi

func state_of(id: String) -> int:
	return 2 if pressed == id else 1 if hovered == id or focused == id else 0


## Gumb s kosim rezom. `kind`: primary, plain, dark.
func button(id: String, rect: Rect2, text: String, kind := "plain", icon_name := "", points := 48) -> void:
	add_target(id, rect)
	var active := state_of(id)
	var fill := SIGNAL if kind == "primary" else INK_LIFT if kind == "dark" else ICE
	if active > 0:
		fill = SIGNAL_HOVER if kind == "primary" else INK_LIFT_HOVER if kind == "dark" else ICE_HOVER
	var area := rect if active < 2 else rect.grow(-3.0)
	slab(area, fill)
	var ink := SNOW if kind == "dark" else INK
	var middle := rect.get_center().y
	if text.is_empty():
		icon(icon_name, rect.get_center() - Vector2(SLANT * 0.35, 0.0), rect.size.y * 0.52, ink)
	else:
		var left := rect.position.x + 30.0
		var room := rect.size.x - 60.0 - SLANT * 0.6
		if not icon_name.is_empty():
			icon(icon_name, Vector2(left + 24.0, middle), 50.0, ink)
			left += 66.0
			room -= 66.0
			label(text, left, middle, points, ink, display, room)
		else:
			label(text, left + room * 0.5, middle, points, ink, display, room, Align.CENTER)
	if focused == id:
		outline(rect, INK if kind == "primary" else SIGNAL)


## Red međusobno isključivih izbora; mete su `id:vrijednost`.
func segments(id: String, rect: Rect2, values: Array, names: Array[String], current: Variant, icons: Array[String] = [], points := 38) -> void:
	box(rect, ICE)
	var inner := rect.grow(-5.0)
	var step := inner.size.x / values.size()
	for i in values.size():
		var key := "%s:%s" % [id, values[i]]
		var cell := Rect2(inner.position + Vector2(step * i, 0.0), Vector2(step, inner.size.y))
		add_target(key, cell)
		var on := str(values[i]) == str(current)
		var active := state_of(key)
		if on:
			box(cell, INK if active == 0 else INK_LIFT)
		elif active > 0:
			box(cell, ICE_HOVER)
		var ink := SNOW if on else INK
		if icons.is_empty():
			label(names[i], cell.get_center().x, cell.get_center().y, points, ink, strong, cell.size.x - 20.0, Align.CENTER)
		else:
			var wide := minf(width_of(names[i], strong, points), cell.size.x - 78.0)
			var left := cell.get_center().x - (wide + 54.0) * 0.5
			icon(icons[i], Vector2(left + 21.0, cell.get_center().y), 44.0, ink)
			label(names[i], left + 54.0, cell.get_center().y, points, ink, strong, cell.size.x - 78.0)
		if focused == key:
			outline(cell)


func toggle(id: String, rect: Rect2, on: bool) -> void:
	add_target(id, rect)
	var track := Rect2(rect.get_center() - Vector2(62.0, 32.0), Vector2(124.0, 64.0))
	slab(track, INK if on else (ICE_HOVER if state_of(id) > 0 else RULE), 14.0, 14.0)
	var knob := Rect2(track.position + Vector2(66.0 if on else 8.0, 8.0), Vector2(50.0, 48.0))
	slab(knob, SIGNAL if on else SNOW, 11.0, 11.0)
	if focused == id:
		outline(rect)


func slider(id: String, rect: Rect2, value: float, span: Vector2, caption: String) -> void:
	var track := Rect2(rect.position, Vector2(rect.size.x - 150.0, rect.size.y))
	var target := add_target(id, track)
	target.slider = true
	target.value = value
	target.span = span
	var part := clampf(inverse_lerp(span.x, span.y, value), 0.0, 1.0)
	var middle := rect.get_center().y
	var left := track.position.x + 22.0
	var run := track.size.x - 44.0
	box(Rect2(left, middle - 7.0, run, 14.0), RULE)
	box(Rect2(left, middle - 7.0, run * part, 14.0), INK)
	var grip := 44.0 if state_of(id) == 0 else 52.0
	slab(Rect2(left + run * part - grip * 0.5, middle - grip * 0.75, grip, grip * 1.5), SIGNAL, 12.0, 12.0)
	label(caption, rect.end.x, middle, BODY, INK, strong, 140.0, Align.RIGHT)
	if focused == id:
		outline(track)


## Klizač: vrijednost za točku na plohi.
static func slider_value(target: Target, at: Vector2) -> float:
	var part := clampf((at.x - target.rect.position.x - 22.0) / (target.rect.size.x - 44.0), 0.0, 1.0)
	return lerpf(target.span.x, target.span.y, part)


func figure(caption: String, value: String, x: float, y: float, room: float, ink := INK, soft := INK_SOFT) -> void:
	label(caption, x, y, SMALL, soft, body, room)
	label(value, x, y + 50.0, 54, ink, display, room)
