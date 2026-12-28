class_name PoseLibrary
extends RefCounted
## Sintetičke, ali tjelesno uvjerljive snimke pokreta. Prve dvije sekunde svake snimke igrač mirno stoji.

const RATE := 72.0
const NAMES: Array[String] = [
	"zavoji", "zavoji_brzi", "zavoji_dugi", "zavoji_sjedeci", "zavoji_visok", "zavoji_nizak", "zavoji_ruke",
	"odguravanje", "odguravanje_jednom", "spust", "spust_sjedeci", "plug_ruke", "plug_drske", "bocno", "skok",
	"dugi_zavoj", "mirno", "ljuljanje", "razgledavanje", "naginjanje_glave", "razgovor", "namjestanje", "korak", "hod_na_mjestu", "polagano_ustajanje",
	"pogled_dolje", "palica", "palica_jednom_rukom", "lose_umjeravanje", "gubitak_rucice", "gubitak_glave",
]


static func build(clip_name: String, seconds := 14.0) -> PoseClip:
	var body := BodyModel.new(clip_name.hash())
	var clip := PoseClip.new()
	clip.clip_name = clip_name
	clip.reserve(seconds, RATE)
	for i in ceili(seconds * RATE):
		var t := i / RATE
		body.relax()
		_pose(clip_name, t, body)
		body.solve(t)
		clip.record(t, body.head_pose, body.left_pose, body.right_pose, body.buttons,
			clip_name != "gubitak_glave" or t < 6.0 or t > 7.0, body.left_valid, body.right_valid)
	return clip


## Naizmjenični zavoji od t = 2 s: prvo udesno, `period` po paru zavoja.
static func wave(t: float, period: float) -> float:
	return sin(TAU * (t - 2.0) / period) if t > 2.0 else 0.0


static func _turn(b: BodyModel, w: float, amount: float) -> void:
	b.side = amount * w
	b.roll = 0.10 * w
	# Unutarnja ruka se prirodno spusti, a skijaš gleda u zavoj.
	b.right.y -= 0.03 * w
	b.left.y += 0.03 * w
	b.yaw = -0.35 * w
	b.crouch = 0.04 + 0.02 * absf(w)


static func _pose(clip_name: String, t: float, b: BodyModel) -> void:
	match clip_name:
		"zavoji":
			_turn(b, wave(t, 6.0), 0.11)
		"zavoji_brzi":
			_turn(b, wave(t, 3.0), 0.16)
		"zavoji_dugi":
			_turn(b, wave(t, 10.0), 0.12)
		"zavoji_sjedeci":
			b.eye = 1.18
			_turn(b, wave(t, 6.0), 0.075)
			b.crouch = 0.0
		"zavoji_visok":
			b.eye = 1.93
			_turn(b, wave(t, 6.0), 0.12)
		"zavoji_nizak":
			b.eye = 1.36
			_turn(b, wave(t, 6.0), 0.10)
		"zavoji_ruke":
			var w := wave(t, 6.0)
			_turn(b, w, 0.075)
			b.right.y -= 0.12 * w
			b.left.y += 0.12 * w
		"odguravanje":
			if t > 2.0:
				_stroke(b, fposmod(t - 2.0, 1.1), true)
		"odguravanje_jednom":
			if t > 2.0:
				_stroke(b, fposmod(t - 2.0, 1.2), false)
		"spust":
			var k := BodyModel.pulse(t, 3.0, 0.8, 6.0, 0.9)
			b.crouch = 0.45 * k
			b.ahead = 0.12 * k
			b.pitch = 0.1 * k
			b.left = b.left.lerp(Vector3(0.07, -0.18, 0.38), k)
			b.right = b.right.lerp(Vector3(0.07, -0.18, 0.38), k)
		"spust_sjedeci":
			b.eye = 1.18
			var k := BodyModel.pulse(t, 3.0, 0.7, 6.0, 0.8)
			b.ahead = 0.22 * k
			b.crouch = 0.07 * k
			b.left = b.left.lerp(Vector3(0.09, -0.3, 0.32), k)
			b.right = b.right.lerp(Vector3(0.09, -0.3, 0.32), k)
		"plug_ruke":
			var k := BodyModel.pulse(t, 3.0, 0.5, 6.0, 0.6)
			b.left = b.left.lerp(Vector3(0.62, -0.55, -0.05), k)
			b.right = b.right.lerp(Vector3(0.62, -0.55, -0.05), k)
		"plug_drske":
			var k := BodyModel.pulse(t, 3.0, 0.25, 6.0, 0.25)
			b.buttons.left_grip = k
			b.buttons.right_grip = k
		"bocno":
			b.buttons.left_grip = BodyModel.pulse(t, 4.9, 0.1, 3.0, 0.2)
			b.buttons.right_grip = b.buttons.left_grip
			var k := BodyModel.pulse(t, 5.0, 0.32, 2.0, 0.5)
			b.side = 0.16 * k
			b.roll = 0.12 * k
		"skok":
			# Čučanj, odraz i doskok u stvarnom prostoru.
			b.crouch = 0.24 * BodyModel.move(t, 4.0, 0.45) - 0.40 * BodyModel.move(t, 4.6, 0.36) \
				+ 0.24 * BodyModel.move(t, 5.0, 0.30) - 0.08 * BodyModel.move(t, 5.4, 0.4)
		"pogled_dolje":
			_turn(b, wave(t, 6.0), 0.11)
			b.pitch = -0.95 * BodyModel.move(t, 1.0, 1.0)
		"dugi_zavoj":
			# Glava ostaje uspravna, pa ovo sliči pomaku stopala; nova sredina ipak ne smije pokvariti povratak.
			b.side = 0.12 * BodyModel.pulse(t, 3.0, 0.4, 4.6, 0.4)
			b.roll = 0.03 * BodyModel.pulse(t, 3.0, 0.4, 4.6, 0.4)
		"mirno":
			pass
		"ljuljanje":
			# Pokretna slika u naočalama pojačava ljuljanje tijela.
			b.side = 0.02 * sin(TAU * 0.27 * t)
			b.ahead = 0.02 * sin(TAU * 0.2 * t)
		"razgledavanje":
			b.yaw = 1.25 * sin(TAU * 0.21 * t) * BodyModel.move(t, 2.0, 1.0)
			b.pitch = 0.45 * sin(TAU * 0.13 * t)
			b.roll = 0.09 * sin(TAU * 0.17 * t)
		"naginjanje_glave":
			b.roll = 0.35 * sin(TAU * 0.3 * t) * BodyModel.move(t, 2.0, 1.0)
		"razgovor":
			b.pitch = 0.12 * sin(TAU * 1.1 * t)
			b.yaw = 0.3 * sin(TAU * 0.4 * t)
			b.ahead = 0.02 * sin(TAU * 0.5 * t)
			b.right += Vector3(0.15 * sin(TAU * 0.9 * t), 0.18 * sin(TAU * 1.3 * t), 0.09 * sin(TAU * 1.0 * t))
			b.left += Vector3(0.10 * sin(TAU * 0.7 * t), 0.14 * sin(TAU * 1.1 * t + 1.0), 0.08 * sin(TAU * 0.8 * t))
		"namjestanje":
			var k := BodyModel.pulse(t, 4.0, 0.45, 3.0, 0.5)
			b.right = b.right.lerp(Vector3(0.11, 0.12, 0.17), k)
			b.slip = Vector3(0.012 * sin(TAU * 1.7 * t), 0.014 * sin(TAU * 1.3 * t), 0.0) * k
			b.roll = 0.08 * sin(TAU * 1.1 * t) * k
			b.pitch = -0.15 * k
		"korak":
			b.side = 0.45 * BodyModel.move(t, 5.0, 0.7)
			b.crouch = 0.02 * BodyModel.pulse(t, 5.0, 0.3, 0.0, 0.4)
		"hod_na_mjestu":
			if t > 2.0:
				var s := sin(TAU * 0.9 * t)
				b.side = 0.02 * s
				b.crouch = 0.015 * absf(s)
				b.left = Vector3(0.24, -0.72, 0.04 + 0.21 * s)
				b.right = Vector3(0.24, -0.72, 0.04 - 0.21 * s)
			else:
				b.left = Vector3(0.24, -0.75, 0.04)
				b.right = Vector3(0.24, -0.75, 0.04)
		"polagano_ustajanje":
			b.crouch = 0.35 * BodyModel.pulse(t, 3.0, 0.8, 2.0, 0.65)
		"palica":
			b.buttons.left_stick = Vector2(0.9 * wave(t, 6.0), 0.0)
			b.buttons.right_trigger = BodyModel.pulse(t, 12.0, 0.2, 1.5, 0.2)
		"palica_jednom_rukom":
			b.left_valid = false
			b.buttons.right_stick = Vector2(0.9 * wave(t, 6.0), 0.0)
			b.buttons.b = t > 2.0 and t < 2.4
		"lose_umjeravanje":
			var k := 1.0 - BodyModel.move(t, 1.2, 0.6)
			b.crouch = 0.17 * k
			b.side = 0.06 * k
			b.yaw = 0.25 * k
		"gubitak_rucice":
			_turn(b, wave(t, 6.0), 0.11)
			if t > 4.0 and t < 7.0:
				b.right_valid = false
				b.right = Vector3(3.0, -1.5, -2.0)
		"gubitak_glave":
			_turn(b, wave(t, 6.0), 0.11)


## Jedan zamah: ruke se vrate naprijed, ubodu i odguraju unatrag za trećinu sekunde.
static func _stroke(b: BodyModel, u: float, both: bool) -> void:
	var push := BodyModel.move(u, 0.45, 0.42)
	var back := 1.0 - BodyModel.move(u, 0.0, 0.42)
	var k := push + back if u < 0.45 else push
	var front := Vector3(0.25, -0.33, 0.45)
	var rear := Vector3(0.30, -0.60, -0.22)
	b.right = front.lerp(rear, k)
	if both:
		b.left = b.right
		b.crouch = 0.07 * k
		b.ahead = 0.08 * k
