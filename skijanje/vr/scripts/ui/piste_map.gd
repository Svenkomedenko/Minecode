class_name PisteMap
extends RefCounted
## Mala karta skijališta: podloga sa slojnicama je slika, a staze, liftovi i oznake crtaju se iz planina.json.

## Isječak u metrima, jednak onome u `tests/sucelje/izrada.py`.
const AREA := Rect2(-1115.0, -1250.0, 1600.0, 2300.0)

var _ground: Texture2D = load("res://ui/karta.jpg")
var _lines := {}
var _runs := PackedVector2Array()


func setup(mountain: Dictionary) -> void:
	_lines.clear()
	for piste: Dictionary in mountain["pistes"]:
		var line: Array = piste["line"]
		var points := PackedVector2Array()
		var step := maxi(1, line.size() / 70)
		for i in range(0, line.size(), step):
			var p: Array = line[i]
			points.append(Vector2(p[0], p[1]))
		var last: Array = line[-1]
		points.append(Vector2(last[0], last[1]))
		_lines[piste["id"]] = points


static func place(rect: Rect2, x: float, z: float) -> Vector2:
	return rect.position + (Vector2(x, z) - AREA.position) / AREA.size * rect.size


## `chosen` je id staze; ostale su prigušene. `me`: x, z, smjer; bez igrača je `INF`.
func paint(canvas: UiCanvas, rect: Rect2, mountain: Dictionary, chosen: String, pin := Vector2.INF, me := Vector3.INF) -> void:
	canvas.draw_texture_rect(_ground, rect, false)
	for lift: Dictionary in mountain["lifts"]:
		var low: Dictionary = lift["bottomStation"]
		var high: Dictionary = lift["topStation"]
		var a := place(rect, low["x"], low["z"])
		var b := place(rect, high["x"], high["z"])
		canvas.draw_line(a, b, UiCanvas.INK, 3.0, true)
		canvas.box(Rect2(a - Vector2(7, 7), Vector2(14, 14)), UiCanvas.INK)
		canvas.box(Rect2(b - Vector2(7, 7), Vector2(14, 14)), UiCanvas.INK)
	for piste: Dictionary in mountain["pistes"]:
		var id: String = piste["id"]
		var line: PackedVector2Array = _lines[id]
		_runs.resize(line.size())
		for i in line.size():
			_runs[i] = place(rect, line[i].x, line[i].y)
		var on := chosen.is_empty() or id == chosen
		var color: Color = UiCanvas.PISTE[piste["color"]]
		canvas.draw_polyline(_runs, UiCanvas.SNOW, 16.0 if on else 10.0, true)
		canvas.draw_polyline(_runs, color if on else color.lerp(UiCanvas.SNOW, 0.5), 10.0 if on else 6.0, true)
	for piste: Dictionary in mountain["pistes"]:
		var id: String = piste["id"]
		if not chosen.is_empty() and id != chosen:
			continue
		var line: PackedVector2Array = _lines[id]
		var number: int = piste["number"]
		var middle := line[int(line.size() * (0.42 + (number % 3) * 0.09))]
		canvas.badge(number, place(rect, middle.x, middle.y), 23.0, UiCanvas.PISTE[piste["color"]])
	if pin.is_finite():
		var at := place(rect, pin.x, pin.y)
		canvas.draw_colored_polygon(PackedVector2Array([at, at + Vector2(-20, -32), at + Vector2(20, -32)]), UiCanvas.SIGNAL)
		canvas.disc(at + Vector2(0, -44), 26.0, UiCanvas.SIGNAL)
		canvas.disc(at + Vector2(0, -44), 10.0, UiCanvas.SNOW)
	if me.is_finite():
		var at := place(rect, me.x, me.y)
		# Sjever karte je −z, a smjer 0 gleda prema −z i raste ulijevo.
		var ahead := Vector2(-sin(me.z), -cos(me.z))
		var side := Vector2(-ahead.y, ahead.x)
		canvas.disc(at, 32.0, UiCanvas.SNOW)
		canvas.disc(at, 28.0, UiCanvas.SIGNAL)
		canvas.draw_colored_polygon(PackedVector2Array([at + ahead * 20.0, at - ahead * 13.0 + side * 13.0, at - ahead * 6.0, at - ahead * 13.0 - side * 13.0]), UiCanvas.SNOW)
