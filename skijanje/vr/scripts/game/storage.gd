class_name Storage
extends RefCounted
## Postavke igre, rekordi i duhovi u mapi `user://`. Zapis ide preko privremene datoteke, pa gašenje naočala usred
## spremanja ne može uništiti prijašnji zapis.

const DEFAULTS := {
	"lang": "hr", "quality": "auto", "master": 0.8, "music": 0.5, "effects": 0.9, "musicOn": true,
	"conditions": "day", "assist": true, "units": "kmh",
}

var settings := DEFAULTS.duplicate()
## id utrke -> { time, medal, date }
var records := {}
var tutorial_done := false
var _dir := "user://"


func _init(dir := "user://") -> void:
	_dir = dir if dir.ends_with("/") else dir + "/"
	DirAccess.make_dir_recursive_absolute(_dir)
	settings["lang"] = Texts.system_language()
	var saved := _read()
	for key: String in DEFAULTS:
		var value: Variant = (saved.get("settings", {}) as Dictionary).get(key)
		if typeof(value) == typeof(DEFAULTS[key]):
			settings[key] = value
	records = saved.get("records", {})
	tutorial_done = saved.get("tutorialDone", false)


func set_setting(key: String, value: Variant) -> void:
	settings[key] = value
	save()


func set_record(race_id: String, time: float, medal: String) -> void:
	records[race_id] = { "time": time, "medal": medal, "date": Time.get_date_string_from_system() }
	save()


func finish_tutorial() -> void:
	tutorial_done = true
	save()


func clear_records() -> void:
	for id: String in records:
		if FileAccess.file_exists(_ghost_path(id)):
			DirAccess.remove_absolute(_ghost_path(id))
	records = {}
	save()


func save_ghost(ghost: Ghost) -> void:
	var file := FileAccess.open(_ghost_path(ghost.race_id), FileAccess.WRITE)
	if file == null:
		return
	file.store_float(ghost.time)
	file.store_32(ghost.samples.size())
	file.store_buffer(ghost.samples.to_byte_array())


func ghost(race_id: String) -> Ghost:
	var file := FileAccess.open(_ghost_path(race_id), FileAccess.READ)
	if file == null or file.get_length() < 8:
		return null
	var g := Ghost.new()
	g.race_id = race_id
	g.time = file.get_float()
	var count := file.get_32()
	# Skraćena datoteka znači prekinut zapis; utrka tada ide bez duha.
	if count == 0 or count % Ghost.STRIDE != 0 or file.get_length() != 8 + count * 4:
		return null
	g.samples = file.get_buffer(count * 4).to_float32_array()
	return g


func save() -> void:
	var path := _dir + "spremljeno.json"
	var file := FileAccess.open(path + ".novo", FileAccess.WRITE)
	if file == null:
		push_warning("Spremanje nije uspjelo: %s" % error_string(FileAccess.get_open_error()))
		return
	file.store_string(JSON.stringify({ "settings": settings, "records": records, "tutorialDone": tutorial_done }))
	file.close()
	DirAccess.rename_absolute(path + ".novo", path)


func _read() -> Dictionary:
	var path := _dir + "spremljeno.json"
	if not FileAccess.file_exists(path):
		return {}
	var json := JSON.new()
	if json.parse(FileAccess.get_file_as_string(path)) != OK or not json.data is Dictionary:
		return {}
	return json.data


func _ghost_path(race_id: String) -> String:
	return "%sduh-%s.bin" % [_dir, race_id]
