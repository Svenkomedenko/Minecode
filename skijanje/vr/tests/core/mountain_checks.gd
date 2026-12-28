class_name MountainChecks
extends RefCounted
## Planina prema točkama koje je zapisala izvedba u TypeScriptu.

const Runner := preload("res://tests/core/run_core_tests.gd")


static func run(m: Mountain, r: CoreReport) -> void:
	var points: Array = JSON.parse_string(FileAccess.get_file_as_string(Runner.shared("planina/provjera.json")))
	var dh := 0.0
	var dn := 0.0
	var ds := 0.0
	var di := 0.0
	for p: Dictionary in points:
		var x: float = p["x"]
		var z: float = p["z"]
		dh = maxf(dh, absf(m.height(x, z) - float(p["h"])))
		dh = maxf(dh, absf(m.probe(x, z).y - float(p["h"])))
		dn = maxf(dn, (m.normal(x, z) - Vector3(p["nx"], p["ny"], p["nz"])).length())
		var s := m.snow(x, z)
		ds = maxf(ds, absf(s.w - float(p["sdf"])))
		di = maxf(di, absf(s.y - float(p["ice"])))
	r.check("planina", "visina, %d točaka" % points.size(), points.size() == 200 and dh < 0.002, "najveća razlika %.5f m" % dh)
	r.check("planina", "normala", dn < 1e-3, "najveća razlika %.6f" % dn)
	r.check("planina", "sdf i led", ds < 1e-3 and di < 1e-3, "sdf %.6f m, led %.6f" % [ds, di])
	_obstacles(m, r)
	_pistes(m, r)


## Tablica s ćelijama mora dati isto što i pregled svih prepreka redom.
static func _obstacles(m: Mountain, r: CoreReport) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 5
	var out := PackedFloat32Array()
	out.resize(Mountain.MAX_NEAR * Mountain.OBSTACLE_STRIDE)
	var all := m.obstacle_table()
	var wrong := 0
	var most := 0
	for i in 60:
		var pick := rng.randi_range(0, all.size() / Mountain.OBSTACLE_STRIDE - 1) * Mountain.OBSTACLE_STRIDE
		var x := all[pick] + rng.randf_range(-5.0, 5.0)
		var z := all[pick + 2] + rng.randf_range(-5.0, 5.0)
		var want := 0
		for p in range(0, all.size(), Mountain.OBSTACLE_STRIDE):
			var d := Vector2(all[p] - x, all[p + 2] - z).length()
			if d <= SkierSim.NEAR_RADIUS + all[p + 3]:
				want += 1
		var got := m.obstacles(x, z, SkierSim.NEAR_RADIUS, out)
		most = maxi(most, got)
		if got != want:
			wrong += 1
	r.check("planina", "prepreke = pregled svih (60 mjesta)", wrong == 0 and most > 2, "pogrešnih %d, najviše %d u 6 m" % [wrong, most])

	var worst := 1e9
	var nets := PackedFloat32Array()
	nets.resize(Mountain.MAX_NEAR * 4)
	for net: Dictionary in m.data["nets"]:
		for q: Array in net["points"]:
			worst = minf(worst, m.nets_near(float(q[0]) + 3.0, float(q[2]) + 3.0, 4.5, nets))
	r.check("planina", "mreže se nalaze uz svaku točku", worst >= 1.0, "najmanje odsječaka %d" % worst)


static func _pistes(m: Mountain, r: CoreReport) -> void:
	var hit := Mountain.PisteHit.new()
	var wrong := 0
	var worst := 0.0
	var pistes: Array = m.data["pistes"]
	for k in pistes.size():
		var line: Array = pistes[k]["line"]
		for i in range(1, line.size() - 1):
			m.nearest_piste(line[i][0], line[i][1], hit)
			# Na raskrižjima je os jedne staze unutar druge, pa indeks smije biti drukčiji, ali udaljenost mora biti 0.
			worst = maxf(worst, hit.distance)
			if hit.index != k:
				wrong += 1
	r.check("planina", "najbliža staza na osima staza", worst == 0.0 and wrong < 60, "udaljenost %.3f m, druga staza na križanjima %d točaka" % [worst, wrong])
