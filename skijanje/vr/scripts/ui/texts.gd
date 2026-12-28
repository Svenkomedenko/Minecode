class_name Texts
extends RefCounted
## Natpisi na hrvatskom i engleskom iz `podaci/tekstovi.json`, s istim zamjenama kao u pregledniku.

signal changed

const PATH := "res://podaci/tekstovi.json"

var lang := "hr"
## Ključevi kojih nema ni u jednom popisu; čitaju ih provjere.
var missing: Array[String] = []

var _table := {}


func _init(initial := "") -> void:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(PATH))
	if parsed is Dictionary:
		_table = parsed
	_table.merge(TextsExtra.TABLE)
	lang = initial if initial in ["hr", "en"] else system_language()


static func system_language() -> String:
	return "hr" if OS.get_locale_language() in ["hr", "bs", "sr"] else "en"


func set_lang(next: String) -> void:
	if next == lang or not next in ["hr", "en"]:
		return
	lang = next
	changed.emit()


func has(key: String) -> bool:
	return _table.has(key)


func t(key: String, vars := {}) -> String:
	if not _table.has(key):
		if not key in missing:
			missing.append(key)
		return key
	var entry: Dictionary = _table[key]
	var text: String = entry[lang]
	return text if vars.is_empty() else text.format(vars)


## Naziv staze, lifta ili utrke iz podataka o planini.
func local(value: Dictionary) -> String:
	return value.get(lang, value.get("hr", ""))


func num(value: float, decimals := 0) -> String:
	var text := String.num(value, decimals)
	if decimals > 0:
		text = text.pad_decimals(decimals)
	return text.replace(".", ",") if lang == "hr" else text


## 62,31 -> „1:02,31“. Zaokružuje se prije rastavljanja da 59,999 ne postane „0:60,00“.
func time(seconds: float, decimals := 2) -> String:
	var factor := pow(10.0, decimals)
	var total := roundi(maxf(0.0, seconds) * factor)
	var minute := int(60.0 * factor)
	var rest := num((total % minute) / factor, decimals)
	return "%d:%s%s" % [total / minute, "0" if (total % minute) < 10.0 * factor else "", rest]


func delta(seconds: float) -> String:
	return ("−" if seconds < 0.0 else "+") + num(absf(seconds), 2)


func speed(metres_per_second: float, units: String) -> int:
	return roundi(metres_per_second * (2.236936 if units == "mph" else 3.6))


func unit(units: String) -> String:
	return t("hud.mph" if units == "mph" else "hud.kmh")
