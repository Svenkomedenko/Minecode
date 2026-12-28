class_name CoreReport
extends RefCounted
## Skuplja ishode provjera jezgre i ispisuje tablicu; svaki redak nosi izmjereni broj, ne samo ishod.

var failed := 0
var _rows: Array[String] = []


func check(area: String, name: String, ok: bool, detail := "") -> void:
	if not ok:
		failed += 1
	_rows.append("%s  %-9s %-44s %s" % ["PASS" if ok else "FAIL", area, name, detail])


## Mjerenje bez granice: ovisi o stroju, pa ne smije rušiti provjeru.
func note(area: String, name: String, detail: String) -> void:
	_rows.append("      %-9s %-44s %s" % [area, name, detail])


func print_table() -> void:
	for row in _rows:
		print(row)
	print("\nUKUPNO: ", "sve prolazi" if failed == 0 else "%d neuspjelih" % failed)
