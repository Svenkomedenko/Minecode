extends SceneTree
## Provjere i mjerenja jezgre bez prikaza:
##   tools/godot.sh --path vr --script res://tests/core/run_core_tests.gd [-- planina fizika liftovi utrke mjerenja]

var _report := CoreReport.new()


func _initialize() -> void:
	var areas := OS.get_cmdline_user_args()
	var m := Mountain.load_from()
	if m == null:
		_report.check("planina", "učitavanje", false)
		_finish()
		return
	var cfg := Mountain.read_json("res://podaci/fizika.json")
	if _wanted(areas, "planina"):
		MountainChecks.run(m, _report)
	if _wanted(areas, "fizika"):
		SkierChecks.run(m, cfg, _report)
	if _wanted(areas, "liftovi"):
		LiftChecks.run(m, _report)
		LiftSystemChecks.run(m, root, _report)
	if _wanted(areas, "utrke"):
		RaceChecks.run(m, cfg, _report)
	if _wanted(areas, "mjerenja"):
		CoreBenchmark.run(m, cfg, _report)
	_finish()


func _wanted(areas: PackedStringArray, name: String) -> bool:
	return areas.is_empty() or name in areas


func _finish() -> void:
	_report.print_table()
	quit(0 if _report.failed == 0 else 1)


## Referentne datoteke ostaju u shared/ jer ne pripadaju igri na uređaju.
static func shared(name: String) -> String:
	return ProjectSettings.globalize_path("res://").path_join("../shared").simplify_path().path_join(name)
