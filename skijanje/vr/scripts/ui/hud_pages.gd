class_name HudPages
extends RefCounted
## Tri crteža HUD-a: zapešće, traka utrke i kartica s porukama. Vrijednosti upisuje `VrHud`.


class Watch:
	extends UiCanvas
	var speed := 0
	var unit := ""
	var piste := {}
	var altitude := 0
	var time := ""

	func _init(strings: Texts) -> void:
		super(strings, Vector2(320, 260))

	func _paint() -> void:
		box(Rect2(Vector2.ZERO, size), INK)
		quad(Vector2(298, 0), Vector2(312, 0), Vector2(290, 260), Vector2(276, 260), SIGNAL)
		if piste.is_empty():
			label(texts.t("piste.off"), 18, 36, 34, SNOW, strong, 250)
		else:
			badge(piste["number"], Vector2(38, 36), 22, PISTE[piste["color"]])
			draw_arc(Vector2(38, 36), 22, 0, TAU, 32, SNOW, 2.5, true)
			label(texts.local(piste["name"]), 72, 36, 36, SNOW, display, 208)
		label(str(speed), 178, 130, 150, SNOW, display, 170, Align.RIGHT)
		label(unit, 188, 164, 40, INK_PALE, display, 84)
		label(time if not time.is_empty() else texts.t("free.altitude", { "m": altitude }), 18, 226, 44 if not time.is_empty() else 34, SNOW, display if not time.is_empty() else body, 250)


class Strip:
	extends UiCanvas
	var rank := 1
	var racers := 5
	var time := ""
	var gate := 0
	var gates := 0
	var missed := 0
	var delta := NAN

	func _init(strings: Texts) -> void:
		super(strings, Vector2(1160, 160))

	func _paint() -> void:
		slab(Rect2(0, 20, 170, 120), SNOW, 0.0, 26.0)
		label(("%d." if texts.lang == "hr" else "%d") % rank, 78, 80, 84, INK, display, 100, Align.CENTER)
		label("/%d" % racers, 122, 90, 46, INK_SOFT, display, 60)
		slab(Rect2(170, 20, 380, 120), INK, 26.0)
		label(time, 200, 80, 104, SNOW, display, 310)
		quad(Vector2(556, 20), Vector2(572, 20), Vector2(546, 140), Vector2(530, 140), SIGNAL)
		slab(Rect2(552, 20, 250, 120), SNOW, 26.0, 26.0)
		icon("gate", Vector2(610, 80), 54, INK)
		label("%d/%d" % [gate, gates], 646, 80, 62, INK, display, 130)
		if missed > 0:
			slab(Rect2(782, 20, 368, 120), PISTE["red"], 26.0, 26.0)
			label(texts.t("race.missed", { "n": missed }), 958, 80, 54, SNOW, display, 290, Align.CENTER)
		elif is_finite(delta):
			slab(Rect2(782, 20, 240, 120), PISTE["green"] if delta < 0.0 else PISTE["red"], 26.0, 26.0)
			label(texts.delta(delta), 900, 80, 66, SNOW, display, 180, Align.CENTER)


class Card:
	extends UiCanvas
	enum Kind { NONE, COUNT, PROMPT, RIDE, FALLEN, LESSON }

	var kind := Kind.NONE
	var toast := ""
	var title := ""
	var aside := ""
	var text := ""
	var action := ""
	## 0..1; ispod nule se traka ne crta.
	var progress := -1.0
	## Koliko je tipka za preskakanje već držana, 0..1.
	var hold := 0.0

	func _init(strings: Texts) -> void:
		super(strings, Vector2(1200, 520))

	func _paint() -> void:
		if not toast.is_empty():
			var wide := minf(width_of(toast, display, 60) + 90.0, 1180.0)
			slab(Rect2(600 - wide * 0.5, 4, wide, 96), INK)
			quad(Vector2(600 + wide * 0.5 + 6, 4), Vector2(600 + wide * 0.5 + 20, 4), Vector2(600 + wide * 0.5 + 2, 100), Vector2(600 + wide * 0.5 - 12, 100), SIGNAL)
			label(toast, 592, 52, 60, SNOW, display, wide - 70.0, Align.CENTER)
		match kind:
			Kind.COUNT: _count()
			Kind.PROMPT: _small(120.0)
			Kind.FALLEN: _small(120.0)
			Kind.RIDE: _ride()
			Kind.LESSON: _lesson()

	func _count() -> void:
		var wide := maxf(width_of(title, display, 300) + 130.0, 330.0)
		slab(Rect2(600 - wide * 0.5, 140, wide, 340), INK, 60.0)
		quad(Vector2(600 + wide * 0.5 + 10, 140), Vector2(600 + wide * 0.5 + 38, 140), Vector2(600 + wide * 0.5 - 22, 480), Vector2(600 + wide * 0.5 - 50, 480), SIGNAL)
		label(title, 580, 310, 300, SNOW, display, 1000, Align.CENTER)

	func _small(top: float) -> void:
		slab(Rect2(190, top, 820, 220), SNOW, 34.0)
		label(title, 236, top + 62, 70, INK, display, 700)
		slab(Rect2(236, top + 116, 700, 80), SIGNAL)
		label(action, 266, top + 156, 54, INK, display, 620)

	func _ride() -> void:
		slab(Rect2(150, 120, 900, 260), SNOW, 38.0)
		label(title, 196, 172, 66, INK, display, 560)
		label(text, 990, 172, 48, INK_SOFT, body, 270, Align.RIGHT)
		_bar(Rect2(196, 226, 780, 16))
		slab(Rect2(196, 270, 780, 82), ICE)
		if hold > 0.0:
			slab(Rect2(196, 270, maxf(20.0, 780.0 * hold), 82), SIGNAL)
		icon("skip", Vector2(240, 311), 52, INK)
		label(action, 286, 311, 50, INK, display, 650)

	func _lesson() -> void:
		slab(Rect2(20, 116, 1160, 396), SNOW, 44.0)
		label(title, 66, 170, 74, INK, display, 720)
		label(aside, 1110, 170, 46, INK_SOFT, body, 360, Align.RIGHT)
		paragraph(text, 66, 242, 48, INK, 1040, 2)
		slab(Rect2(66, 346, 1050, 88), INK)
		label(action, 96, 390, 52, SNOW, display, 970)
		_bar(Rect2(66, 462, 1040, 18))

	func _bar(rect: Rect2) -> void:
		if progress < 0.0:
			return
		box(rect, ICE)
		box(Rect2(rect.position, Vector2(rect.size.x * clampf(progress, 0.0, 1.0), rect.size.y)), SIGNAL)
