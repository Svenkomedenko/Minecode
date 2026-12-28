class_name XrButtons
extends RefCounted
## Stanje tipki i palica obiju ručica u jednom okviru, neovisno o tome dolazi li iz naočala ili iz snimke.

var left_stick := Vector2.ZERO
var right_stick := Vector2.ZERO
var left_trigger := 0.0
var right_trigger := 0.0
var left_grip := 0.0
var right_grip := 0.0
var a := false
var b := false
var x := false
var y := false
var menu := false


func clear() -> void:
	left_stick = Vector2.ZERO
	right_stick = Vector2.ZERO
	left_trigger = 0.0
	right_trigger = 0.0
	left_grip = 0.0
	right_grip = 0.0
	a = false
	b = false
	x = false
	y = false
	menu = false
