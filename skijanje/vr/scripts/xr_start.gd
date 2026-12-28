extends Node3D
## Pokreće OpenXR i usklađuje osvježavanje zaslona, fiziku i stanje usredotočenosti.

signal focus_changed(focused: bool)

@export var target_refresh_rate := 72.0

var xr_interface: OpenXRInterface
var xr_active := false


func _ready() -> void:
	xr_interface = XRServer.find_interface("OpenXR") as OpenXRInterface
	if xr_interface == null or not xr_interface.is_initialized():
		# Bez naočala projekt i dalje radi u prozoru, što koristi run-desktop.sh.
		print("OpenXR nije dostupan; prikaz ide u prozor.")
		return
	xr_active = true
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	var viewport := get_viewport()
	viewport.use_xr = true
	if RenderingServer.get_rendering_device() != null:
		viewport.vrs_mode = Viewport.VRS_XR
	xr_interface.session_begun.connect(_on_session_begun)
	xr_interface.session_focussed.connect(_on_focus.bind(true))
	xr_interface.session_visible.connect(_on_focus.bind(false))
	xr_interface.session_stopping.connect(_on_session_stopping)
	# Sesija može započeti prije nego što se scena učita, pa signal više neće stići.
	if xr_interface.get_session_state() >= OpenXRInterface.SESSION_STATE_READY:
		_on_session_begun()
	print("OpenXR je pokrenut: ", xr_interface.get_system_info())


func _on_session_begun() -> void:
	var rates := xr_interface.get_available_display_refresh_rates()
	if target_refresh_rate in rates:
		xr_interface.display_refresh_rate = target_refresh_rate
	var rate := xr_interface.display_refresh_rate
	# Različita učestalost fizike i prikaza u naočalama se vidi kao podrhtavanje. Donja granica
	# štiti od simulatora koji prijavljuje 20 Hz.
	Engine.physics_ticks_per_second = roundi(maxf(rate, target_refresh_rate))
	print("OpenXR sesija je počela; osvježavanje ", rate, " Hz, dostupno ", rates)


func _on_focus(focused: bool) -> void:
	focus_changed.emit(focused)
	print("OpenXR usredotočenost: ", focused)


func _on_session_stopping() -> void:
	print("OpenXR sesija se zaustavlja.")
