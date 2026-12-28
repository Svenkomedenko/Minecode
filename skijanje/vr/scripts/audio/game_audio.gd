class_name GameAudio
extends Node3D
## Zvuk igre: petlje podloge i zraka, žičara, selo, kratki zvukovi i glazba. Prijenos `web/src/audio/index.ts`.
##
## Najviše 14 glasova istodobno: 7 petlji, 5 kratkih zvukova i 2 skladbe u pretapanju. Protivnici koriste iste
## mjesta za petlje. Tihe petlje stoje, jer i nečujni Ogg troši procesor.

const DIR := "res://podaci/zvuk/"
const LOOP_LIMIT := 7
const SHOT_VOICES := 5
const MOVERS := 2
## Petlje su snimljene na −22 LUFS da vrhovi prežive kodiranje; ovdje dolaze na mjeru kratkih zvukova i glazbe.
const LOOP_BOOST := 2.5
const MUSIC_BOOST := 1.6
## Isti zvuk ne smije se udvostručiti kad ga zatraže i igra i ovaj modul.
const MIN_GAP := 0.18
const POLE_PLANT := 0.12
const FADE := 2.4
const REPEATS := 3
const SILENT := 0.0015
const MOVER_RANGE := 45.0

const CUES := {
	&"click": ["klik"], &"beep": ["odbrojavanje"], &"beepFinal": ["start"], &"gate": ["vrata-1", "vrata-2", "vrata-3"],
	&"gateMiss": ["promasaj"], &"finish": ["zvona"], &"medal": ["medalja"], &"fall": ["pad"], &"pole": ["stap-1", "stap-2", "stap-3"],
	&"board": ["potvrda"], &"unboard": ["sipka"], &"cheer": ["navijanje"], &"jump": ["skok"], &"landSoft": ["doskok-mek"],
	&"landHard": ["doskok-tvrd"], &"spray": ["prskanje-1", "prskanje-2"], &"rollers": ["valjci-1", "valjci-2"], &"seat": ["sjedalo"],
	&"bar": ["sipka"], &"doors": ["vrata-gondole"],
}


class LoopVoice:
	extends RefCounted
	## Jedan od dva: obični svirač ili prostorni.
	var flat: AudioStreamPlayer
	var spatial: AudioStreamPlayer3D
	var level := 1.0
	var now := 0.0
	var pitch := 1.0
	var allowed := true

	func place(volume: float, playing: bool) -> void:
		if flat != null:
			flat.volume_linear = volume
			flat.pitch_scale = pitch
			if playing != flat.playing:
				_switch(flat, playing)
		else:
			spatial.volume_linear = volume
			spatial.pitch_scale = pitch
			if playing != spatial.playing:
				_switch(spatial, playing)

	func _switch(player: Node, playing: bool) -> void:
		if playing:
			# Slučajan početak: petlje iste duljine inače bi se uvijek spajale u istom trenutku.
			var stream: AudioStream = player.get(&"stream")
			player.call(&"play", randf() * stream.get_length() * 0.95)
		else:
			player.call(&"stop")


class Pending:
	extends RefCounted
	var cue := &""
	var volume := 0.0
	var left := -1.0


var mix := AudioMix.new()
var ready_to_play := false

var _levels := {}
var _streams := {}
var _loading: Array[String] = []
var _loops: Array[LoopVoice] = []
var _movers: Array[LoopVoice] = []
var _mover_goal: Array[float] = [0.0, 0.0]
var _shots: Array[AudioStreamPlayer] = []
var _pending: Array[Pending] = []
var _last_played := {}
var _music: Array[AudioStreamPlayer] = []
var _music_name: Array[String] = ["", ""]
var _music_level: Array[float] = [0.0, 0.0]
var _music_on := 0
var _music_time := 0.0
var _list := ""
var _index := 0

var _context := "menu"
var _clock := 0.0
var _lift_seconds := 0.0
var _duck_until := 0.0
var _duck := 1.0
var _was_air := false
var _was_boarded := false
var _last_pole := 0.0
var _last_skid := 0.0
var _last_lift_distance := 1e6
var _approaching := false
var _sounding := 0
var _village := Vector3.INF
var _lift_at := Vector3.INF
var _suspended := false

var _master_goal := 1.0
var _effects_goal := 1.0
var _music_goal := 0.5
var _bus := {}
var _snow_filter := AudioEffectLowPassFilter.new()
var _air_filter := AudioEffectLowPassFilter.new()
var _music_filter := AudioEffectLowPassFilter.new()


func _init() -> void:
	name = "GameAudio"
	process_mode = Node.PROCESS_MODE_ALWAYS


func _ready() -> void:
	_build_buses()
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(DIR + "zvukovi.json"))
	var list: Dictionary = parsed["zvukovi"]
	for sound: String in list:
		_levels[sound] = float(list[sound]["jacina"])
		_loading.append(sound)
		ResourceLoader.load_threaded_request(DIR + sound + ".ogg", "AudioStream")
	for i in AudioMix.LOOPS.size():
		var voice := LoopVoice.new()
		voice.level = _levels[AudioMix.LOOPS[i]] * LOOP_BOOST
		if i == AudioMix.Loop.STATION or i == AudioMix.Loop.VILLAGE:
			# Jačinu i ovdje određuje miks; prostorni svirač daje samo smjer.
			voice.spatial = _spatial(&"Okolina", AudioStreamPlayer3D.ATTENUATION_DISABLED)
		else:
			voice.flat = _flat(&"Snijeg" if i <= AudioMix.Loop.WEDGE else &"Zrak" if i <= AudioMix.Loop.STORM else &"Okolina")
		_loops.append(voice)
	for i in MOVERS:
		var voice := LoopVoice.new()
		voice.level = _levels["klizanje"] * LOOP_BOOST
		voice.spatial = _spatial(&"Okolina", AudioStreamPlayer3D.ATTENUATION_INVERSE_DISTANCE)
		voice.spatial.unit_size = 5.0
		voice.spatial.max_distance = MOVER_RANGE
		_movers.append(voice)
	for i in SHOT_VOICES:
		_shots.append(_flat(&"Efekti"))
	for i in 2:
		_music.append(_flat(&"Glazba"))
	for i in 4:
		_pending.append(Pending.new())


func _exit_tree() -> void:
	# Sabirnice su zajedničke cijeloj igri, pa ih ovaj čvor uklanja za sobom.
	for bus: StringName in _bus:
		var index := AudioServer.get_bus_index(bus)
		if index > 0:
			AudioServer.remove_bus(index)


func _flat(bus: StringName) -> AudioStreamPlayer:
	var player := AudioStreamPlayer.new()
	player.bus = bus
	add_child(player)
	return player


func _spatial(bus: StringName, model: AudioStreamPlayer3D.AttenuationModel) -> AudioStreamPlayer3D:
	var player := AudioStreamPlayer3D.new()
	player.bus = bus
	player.attenuation_model = model
	# Filtar po glasu nepotrebno troši procesor.
	player.attenuation_filter_cutoff_hz = 20500.0
	player.panning_strength = 0.8
	player.top_level = true
	add_child(player)
	return player


func _build_buses() -> void:
	_add_bus(&"Igra", &"Master")
	_add_bus(&"Efekti", &"Igra")
	_add_bus(&"Okolina", &"Efekti")
	_add_bus(&"Snijeg", &"Efekti", _snow_filter)
	_add_bus(&"Zrak", &"Efekti", _air_filter)
	_add_bus(&"Glazba", &"Igra", _music_filter)
	_snow_filter.cutoff_hz = 8000.0
	_air_filter.cutoff_hz = 14000.0
	_music_filter.cutoff_hz = 18000.0
	# Iste postavke kao kompresor preglednika; +1,5 dB zamjenjuje njegovo samostalno pojačanje umanjeno za završnih 0,8.
	var limiter := AudioEffectCompressor.new()
	limiter.threshold = -6.0
	limiter.ratio = 20.0
	limiter.attack_us = 2000.0
	limiter.release_ms = 180.0
	limiter.gain = 1.5
	AudioServer.add_bus_effect(AudioServer.get_bus_index(&"Igra"), limiter)


func _add_bus(bus: StringName, to: StringName, filter: AudioEffectFilter = null) -> void:
	AudioServer.add_bus()
	var index := AudioServer.bus_count - 1
	AudioServer.set_bus_name(index, bus)
	AudioServer.set_bus_send(index, to)
	if filter != null:
		filter.resonance = 0.5
		AudioServer.add_bus_effect(index, filter)
	_bus[bus] = 1.0


func _bus_gain(bus: StringName, goal: float, dt: float, tau: float) -> void:
	var now: float = _bus[bus]
	if absf(now - goal) < 0.0005:
		return
	now = lerpf(now, goal, 1.0 - exp(-dt / tau))
	_bus[bus] = now
	AudioServer.set_bus_volume_linear(AudioServer.get_bus_index(bus), now)


# ---------------------------------------------------------------- za igru

## „menu“, „free“, „race“ ili „none“. Mirniju glazbu za noć i žičaru zvuk bira sam.
func set_music(context: String) -> void:
	_context = context


## Ključevi master, effects, music (0..1) i musicOn; ostale zanemaruje.
func apply_settings(settings: Dictionary) -> void:
	_master_goal = AudioMix.volume_curve(settings.get("master", 1.0))
	_effects_goal = AudioMix.volume_curve(settings.get("effects", 1.0))
	_music_goal = AudioMix.volume_curve(settings.get("music", 0.6)) if settings.get("musicOn", true) else 0.0


## Položaj sela za smjer njegova zvuka.
func set_village(at: Vector3) -> void:
	_village = at


## Drugi skijaš u blizini; `index` 0 ili 1 (dva najbliža). Brzina 0 ga stišava.
func set_mover(index: int, at: Vector3, speed: float) -> void:
	var voice := _movers[index]
	voice.spatial.global_position = at
	voice.pitch = 0.8 + 0.5 * clampf(speed / 28.0, 0.0, 1.0)
	_mover_goal[index] = 1.0 - exp(-speed / 6.0)


## Nazivi kao SoundCue u contracts.ts, uz „land“ kojemu `volume` bira mek ili tvrd doskok.
func cue(cue_name: StringName, volume := 1.0) -> void:
	if cue_name == &"land":
		_shot(&"landSoft" if volume < 0.5 else &"landHard", 0.35 + 0.65 * volume)
		return
	if cue_name == &"unboard" and mix.lift_kind == "gondola":
		_shot(&"doors", volume)
		return
	if cue_name == &"medal":
		_later(&"medal", volume, 0.5)
		# Fraza medalje ima svoj tonalitet pa se glazba utrke nakratko povuče.
		_duck_until = _clock + 5.0
		return
	_shot(cue_name, volume)
	if cue_name == &"finish":
		_later(&"cheer", volume * 0.8, 0.15)


## Smjer iz kojeg dolazi pogon žičare: najbliža postaja ili stup. Bez poziva zvuk nema smjera.
func set_lift_source(at: Vector3) -> void:
	_lift_at = at


## Naočale skinute s glave: sve se utiša, a igra nastavlja od istog mjesta.
func set_suspended(on: bool) -> void:
	_suspended = on


## Jednom u okviru, i u izborniku.
func update(dt: float, skier: SkierState, ride: LiftKinematics.LiftRide, lift_distance: float, conditions: String, paused: bool, head: Transform3D) -> void:
	_clock += dt
	if not _loading.is_empty():
		_load()
	_track(dt, skier, conditions, ride, lift_distance, paused)
	if not paused:
		_events(skier, ride, lift_distance)
	for p in _pending:
		if p.left > 0.0:
			p.left -= dt
			if p.left <= 0.0:
				_shot(p.cue, p.volume)
	mix.compute()
	var station := _loops[AudioMix.Loop.STATION].spatial
	var village := _loops[AudioMix.Loop.VILLAGE].spatial
	station.global_position = _lift_at if _lift_at.is_finite() else head.origin
	village.global_position = _village if _village.is_finite() else head.origin
	_apply_loops(dt)
	_apply_buses(dt)
	_play_music(dt)


## Broj glasova koji sviraju; za provjeru proračuna.
func voices() -> int:
	var count := 0
	for v in _loops:
		count += int(v.flat.playing if v.flat != null else v.spatial.playing)
	for v in _movers:
		count += int(v.spatial.playing)
	for p in _shots:
		count += int(p.playing)
	for p in _music:
		count += int(p.playing)
	return count


# ---------------------------------------------------------------- unutarnje

## Jedna datoteka po okviru.
func _load() -> void:
	var sound := _loading[-1]
	var path := DIR + sound + ".ogg"
	var status := ResourceLoader.load_threaded_get_status(path)
	if status == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
		return
	_loading.remove_at(_loading.size() - 1)
	if status == ResourceLoader.THREAD_LOAD_LOADED:
		var stream := ResourceLoader.load_threaded_get(path) as AudioStreamOggVorbis
		var loop := AudioMix.LOOPS.find(sound)
		stream.loop = loop >= 0 or sound.begins_with("glazba-")
		_streams[sound] = stream
		if loop >= 0:
			var voice := _loops[loop]
			if voice.flat != null:
				voice.flat.stream = stream
			else:
				voice.spatial.stream = stream
		if loop == AudioMix.Loop.GLIDE:
			for v in _movers:
				v.spatial.stream = stream
	ready_to_play = _loading.is_empty()


func _track(dt: float, s: SkierState, conditions: String, ride: LiftKinematics.LiftRide, distance: float, paused: bool) -> void:
	mix.speed = s.speed
	mix.groomed = s.surface.groomed
	mix.powder = s.surface.powder
	mix.ice = s.surface.ice
	mix.rock = s.surface.rock
	mix.skid = s.skid
	mix.carve = s.carve
	mix.wedge = s.wedge
	mix.tuck = s.tuck
	mix.load = s.load
	mix.mode = s.mode
	mix.air_time = s.air_time
	mix.altitude = s.pos.y
	mix.snowing = conditions == "snow"
	mix.night = conditions == "night"
	mix.lift_distance = distance
	mix.paused = paused
	mix.menu = _context == "menu"
	mix.lift_phase = ride.phase if ride != null else LiftKinematics.Phase.NONE
	if ride != null and not ride.lift.is_empty():
		mix.lift_kind = ride.lift["kind"]
	if mix.lift_phase == LiftKinematics.Phase.RIDING:
		_lift_seconds += dt
	elif mix.lift_phase == LiftKinematics.Phase.NONE:
		_lift_seconds = 0.0


## Zvukovi koje igra ne javlja, nego se čitaju iz promjena stanja.
func _events(s: SkierState, ride: LiftKinematics.LiftRide, distance: float) -> void:
	if s.pole_phase >= POLE_PLANT and _last_pole < POLE_PLANT:
		_shot(&"pole", 0.9)
	_last_pole = s.pole_phase
	var in_air := s.mode == SkierState.Mode.AIR
	if in_air and not _was_air and s.vel.y > 1.2:
		_shot(&"jump", minf(1.0, 0.4 + s.vel.y / 8.0))
	_was_air = in_air
	if s.mode == SkierState.Mode.SKI and s.skid > 0.55 and _last_skid <= 0.55 and s.speed > 6.0 and s.surface.ice < 0.5:
		_shot(&"spray", minf(1.0, 0.25 + s.speed / 26.0))
	_last_skid = s.skid

	var riding := ride != null and ride.phase == LiftKinematics.Phase.RIDING
	var boarded := ride != null and (ride.seated if mix.lift_kind == "chair" else riding)
	if boarded and not _was_boarded:
		if mix.lift_kind == "gondola":
			_shot(&"doors")
		elif mix.lift_kind == "tbar":
			_shot(&"bar", 0.7)
		else:
			_shot(&"seat")
			_later(&"bar", 1.0, 1.6)
	_was_boarded = boarded
	# Najbliža točka stupu: udaljenost se prestala smanjivati.
	if distance > _last_lift_distance and _approaching and distance < 14.0 and riding:
		_shot(&"rollers", 0.45 if mix.lift_kind == "gondola" else 0.9)
	_approaching = distance < _last_lift_distance
	_last_lift_distance = distance


func _later(cue_name: StringName, volume: float, delay: float) -> void:
	for p in _pending:
		if p.left <= 0.0:
			p.cue = cue_name
			p.volume = volume
			p.left = delay
			return


func _shot(cue_name: StringName, volume := 1.0) -> void:
	if volume <= 0.0 or not CUES.has(cue_name):
		return
	var names: Array = CUES[cue_name]
	var sound: String = names[randi() % names.size()]
	if not _streams.has(sound):
		return
	# Razmak se mjeri po zvuku, jer „bar“ i „unboard“ sviraju istu datoteku.
	var key: String = names[0]
	if _clock - float(_last_played.get(key, -9.0)) < (2.0 if cue_name == &"cheer" else MIN_GAP):
		return
	_last_played[key] = _clock
	var free := _shots[0]
	for player in _shots:
		if not player.playing:
			free = player
			break
		# Kad su svi zauzeti, ustupa onaj koji je najdulje svirao.
		if player.get_playback_position() > free.get_playback_position():
			free = player
	free.stream = _streams[sound]
	# Tonski zvukovi moraju ostati ugođeni; samo se šumni blago mijenjaju da se ne ponavljaju.
	free.pitch_scale = 0.95 + 0.1 * randf() if names.size() > 1 else 1.0
	free.volume_linear = float(_levels[sound]) * minf(1.0, volume)
	free.play()


func _apply_loops(dt: float) -> void:
	_choose_loops()
	_sounding = 0
	for voice in _loops:
		_sounding += int(voice.now > 0.0)
	for voice in _movers:
		_sounding += int(voice.now > 0.0)
	for i in _loops.size():
		var voice := _loops[i]
		var goal := mix.gain[i] * voice.level if voice.allowed else 0.0
		var tau := 0.08 if mix.paused or not voice.allowed else AudioMix.loop_tau(i, goal > voice.now)
		voice.pitch = lerpf(voice.pitch, mix.rate[i], 1.0 - exp(-dt / 0.12))
		_drive(voice, goal, dt, tau, _streams.has(AudioMix.LOOPS[i]))
	for i in _movers.size():
		var voice := _movers[i]
		_drive(voice, _mover_goal[i] * voice.level if voice.allowed and not mix.paused and not mix.menu else 0.0, dt, 0.15 if voice.allowed else 0.08, _streams.has("klizanje"))


func _drive(voice: LoopVoice, goal: float, dt: float, tau: float, loaded: bool) -> void:
	if goal == 0.0 and voice.now == 0.0 or not loaded:
		return
	if voice.now == 0.0:
		# Nova petlja čeka da se istisnuta utiša, pa ih nikad ne svira više od dopuštenog.
		if _sounding >= LOOP_LIMIT:
			return
		_sounding += 1
	voice.now = lerpf(voice.now, goal, 1.0 - exp(-dt / tau))
	if voice.now < SILENT and goal < SILENT:
		voice.now = 0.0
	voice.place(voice.now, voice.now > 0.0)


## Sedam najglasnijih petlji svira; protivnici dolaze na red tek kad ostane mjesta.
func _choose_loops() -> void:
	var wanted := 0
	for i in _loops.size():
		_loops[i].allowed = true
		if mix.gain[i] * _loops[i].level > SILENT:
			wanted += 1
	while wanted > LOOP_LIMIT:
		var least := -1
		for i in _loops.size():
			if _loops[i].allowed and mix.gain[i] * _loops[i].level > SILENT and (least < 0 or mix.gain[i] * _loops[i].level < mix.gain[least] * _loops[least].level):
				least = i
		_loops[least].allowed = false
		wanted -= 1
	for voice in _movers:
		wanted += 1
		voice.allowed = wanted <= LOOP_LIMIT


func _apply_buses(dt: float) -> void:
	var held := mix.paused and not mix.menu
	_duck = lerpf(_duck, (0.45 if held else 1.0) * (0.2 if _clock < _duck_until else 1.0), 1.0 - exp(-dt / 0.25))
	_bus_gain(&"Igra", 0.0 if _suspended else _master_goal, dt, 0.04)
	_bus_gain(&"Efekti", _effects_goal, dt, 0.04)
	_bus_gain(&"Glazba", _music_goal * MUSIC_BOOST * _duck, dt, 0.15)
	_filter(_snow_filter, mix.snow_cutoff, dt, 0.1)
	_filter(_air_filter, mix.air_cutoff, dt, 0.25)
	_filter(_music_filter, 900.0 if held else 18000.0, dt, 0.2)


static func _filter(filter: AudioEffectFilter, goal: float, dt: float, tau: float) -> void:
	if absf(filter.cutoff_hz - goal) > 60.0:
		filter.cutoff_hz = lerpf(filter.cutoff_hz, goal, 1.0 - exp(-dt / tau))


func _play_music(dt: float) -> void:
	var list := AudioMix.playlist(_context, mix.night, _lift_seconds) if _music_goal > 0.0 and _master_goal > 0.0 else ""
	if list != _list:
		_list = list
		_index = 0
	var wanted: String = AudioMix.PLAYLISTS[_list][_index] if not _list.is_empty() else ""
	var current := _music[_music_on]
	_music_time += dt
	if not wanted.is_empty() and wanted == _music_name[_music_on] and AudioMix.PLAYLISTS[_list].size() > 1 \
			and _music_time > current.stream.get_length() * REPEATS - FADE:
		_index = (_index + 1) % AudioMix.PLAYLISTS[_list].size()
		wanted = AudioMix.PLAYLISTS[_list][_index]
	# Druga skladba kreće tek kad je prethodno pretapanje gotovo, da nikad ne sviraju tri.
	if wanted != _music_name[_music_on] and not _music[1 - _music_on].playing and (wanted.is_empty() or _streams.has(wanted)):
		_music_on = 1 - _music_on
		_music_name[_music_on] = wanted
		_music_level[_music_on] = 0.0
		_music_time = 0.0
		if not wanted.is_empty():
			_music[_music_on].stream = _streams[wanted]
			_music[_music_on].volume_linear = 0.0
			_music[_music_on].play()
	for i in 2:
		if not _music[i].playing:
			continue
		if i == _music_on:
			_music_level[i] = minf(1.0, _music_level[i] + dt / FADE)
		else:
			_music_level[i] *= exp(-dt / (FADE / 4.0))
			if _music_level[i] < 0.002:
				_music[i].stop()
				continue
		_music[i].volume_linear = _music_level[i] * float(_levels[_music_name[i]])
