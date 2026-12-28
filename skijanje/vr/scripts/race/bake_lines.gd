extends SceneTree
## Priprema trkaćih putanja svih protivnika u podaci/putanje.bin; poziva ga tools/vr_podaci.py.


func _initialize() -> void:
	if FileAccess.file_exists(RaceLine.BAKED):
		DirAccess.remove_absolute(RaceLine.BAKED)
	var m := Mountain.load_from()
	var cfg := Mountain.read_json("res://podaci/fizika.json")
	for race: Dictionary in m.data["races"]:
		for level: int in RaceSession.Difficulty.values():
			RaceSession.build_field(m, race, level, cfg)
	RaceLine.save_baked()
	print("trkaćih putanja: ", RaceLine.baked_count())
	quit()
