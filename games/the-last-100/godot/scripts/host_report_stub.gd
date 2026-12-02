extends CanvasLayer
## godot-presentation Slice A shell.
## Prefers the desktop localhost sidecar when available, else the file bridge
## plus a local presentation clock (Pause / 1x reload file or embedded JSON).
## Advance / Accept crew hit Node on 127.0.0.1 when the sidecar is up.
## Android cannot run the sidecar.

const FILE_FALLBACK := "File bridge only. Desktop sidecar not connected. Android cannot run the sidecar."
const NODE_STUB := "JS bridge missing. Node was not called. Showing the checked-in report only."
const PRESENTATION_CLOCK := "Presentation clock. Pause/1x reload file or embedded snapshot. Not the kernel."

@onready var bridge_label: Label = $BridgeLabel
@onready var advance_button: Button = $DesktopDemoRow/AdvanceButton
@onready var accept_button: Button = $DesktopDemoRow/AcceptCrewButton

var _sidecar: Last100HostSidecarClient
var _hud: Node
var _presentation_paused: bool = true
var _presentation_tick: int = 0
var _using_sidecar: bool = false


func _ready() -> void:
	_hud = get_parent().get_node_or_null("HUD") if get_parent() else null
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "HostSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	if advance_button and not advance_button.pressed.is_connected(_on_advance_pressed):
		advance_button.pressed.connect(_on_advance_pressed)
	if accept_button and not accept_button.pressed.is_connected(_on_accept_pressed):
		accept_button.pressed.connect(_on_accept_pressed)
	if _hud:
		if _hud.has_signal("pause_pressed") and not _hud.pause_pressed.is_connected(_on_pause_pressed):
			_hud.pause_pressed.connect(_on_pause_pressed)
		if _hud.has_signal("advance_pressed") and not _hud.advance_pressed.is_connected(_on_advance_pressed):
			_hud.advance_pressed.connect(_on_advance_pressed)
	_set_demo_buttons(false)
	_apply_file_bridge(false)
	# Phone: HUD shell may remount after first paint — re-apply once next frame.
	call_deferred("_apply_file_bridge", false)


func call_node_stub() -> void:
	# Desktop: refresh sidecar or reload file. Does not spawn Node itself.
	if _sidecar and _sidecar.is_desktop():
		_sidecar.refresh_snapshot()
	else:
		_apply_file_bridge(true)


func _set_demo_buttons(sidecar_live: bool) -> void:
	# Advance works for sidecar or presentation clock. Accept needs sidecar.
	if advance_button:
		advance_button.disabled = false
		if sidecar_live:
			advance_button.tooltip_text = "Desktop sidecar: advance one kernel tick. Android cannot run the sidecar."
		else:
			advance_button.tooltip_text = "Presentation clock: advance one display tick and reload the file/embedded snapshot."
	if accept_button:
		accept_button.disabled = not sidecar_live
		if sidecar_live:
			accept_button.tooltip_text = "Desktop sidecar: accept founding crew (mixed) via Node host. Android cannot run the sidecar."
		else:
			accept_button.tooltip_text = "Accept crew needs the desktop sidecar. Presentation clock cannot accept crew."


func _scavenge_state() -> Variant:
	# Soft-load so a scavenge script miss cannot blank the bunker HUD on Android.
	var path: String = "res://scripts/scavenge_demo_state.gd"
	if not ResourceLoader.exists(path):
		return null
	return load(path)


func _with_presentation_bonus(hud: Dictionary) -> Dictionary:
	var script: Variant = _scavenge_state()
	if script != null and script.has_method("apply_presentation_bonus"):
		var boosted: Variant = script.call("apply_presentation_bonus", hud)
		if boosted is Dictionary:
			return boosted as Dictionary
	return hud


func _scavenge_summary() -> String:
	var script: Variant = _scavenge_state()
	if script == null:
		return ""
	if bool(script.get("has_result")) and script.has_method("reward_summary"):
		return str(script.call("reward_summary"))
	return ""


func _apply_hud_dictionary(hud: Dictionary) -> void:
	var root: Node = get_parent()
	if root == null or not root.has_method("apply_snapshot"):
		return
	var boosted: Dictionary = _with_presentation_bonus(hud)
	root.apply_snapshot(boosted)
	_write_hud_probe(boosted)


func _decorate_label(base: String) -> String:
	var extra: String = _scavenge_summary()
	if extra == "":
		return base
	return "%s | %s" % [base, extra]


func _write_hud_probe(hud: Dictionary) -> void:
	# Pulled via adb from app files for device verification.
	var chips_raw: Variant = hud.get("chips", {})
	var chips: Dictionary = chips_raw if chips_raw is Dictionary else {}
	var probe: Dictionary = {
		"food": chips.get("hud.chip.food", null),
		"water": chips.get("hud.chip.water", null),
		"power": chips.get("hud.chip.power", null),
		"air": chips.get("hud.chip.air", null),
		"gold": chips.get("hud.chip.gold", null),
		"source": "host_report_stub",
	}
	var path: String = "user://hud_probe.json"
	var file: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(probe))
		file.close()


func _seed_presentation_tick(data: Dictionary) -> void:
	var raw: Variant = data.get("tick", _presentation_tick)
	if raw is int:
		_presentation_tick = raw
	elif raw is float:
		_presentation_tick = int(raw)
	elif typeof(raw) == TYPE_STRING and str(raw).is_valid_int():
		_presentation_tick = int(str(raw))


func _enable_presentation_controls() -> void:
	_using_sidecar = false
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(true, _presentation_paused, _presentation_tick, "presentation")
	_set_demo_buttons(false)


func _apply_file_bridge(from_stub_button: bool) -> void:
	var loaded: Dictionary = Last100HostFileBridge.load_host_report()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	var root: Node = get_parent()
	var ok: bool = bool(loaded.get("ok", false))
	if ok and root != null:
		_seed_presentation_tick(data)
		var hud_raw: Variant = data.get("hud", null)
		if hud_raw is Dictionary:
			_apply_hud_dictionary(hud_raw as Dictionary)
		var overlay_raw: Variant = data.get("overlay", null)
		if root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
			root.apply_network_overlay(overlay_raw as Dictionary)
	_enable_presentation_controls()
	if bridge_label:
		var label: String = ""
		if from_stub_button and not bool(loaded.get("live", false)):
			label = NODE_STUB
		elif _sidecar and _sidecar.is_desktop() and not _sidecar.connected:
			label = "%s %s" % [str(loaded.get("label", "")), FILE_FALLBACK]
		else:
			label = str(loaded.get("label", ""))
		bridge_label.text = _decorate_label(
			"%s | %s tick %s%s" % [
				label,
				PRESENTATION_CLOCK,
				str(_presentation_tick),
				" (paused)" if _presentation_paused else "",
			]
		)


func _reload_presentation_snapshot() -> void:
	var loaded: Dictionary = Last100HostFileBridge.load_host_report()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	var root: Node = get_parent()
	var ok: bool = bool(loaded.get("ok", false))
	if ok and root != null:
		var hud_raw: Variant = data.get("hud", null)
		if hud_raw is Dictionary:
			var hud: Dictionary = (hud_raw as Dictionary).duplicate(true)
			# Stamp the presentation clock onto the alert strip so the tick is visible.
			var alerts: Array = []
			var existing: Variant = hud.get("alerts", [])
			if existing is Array:
				alerts = (existing as Array).duplicate()
			alerts.append({
				"text": "presentation clock tick %s (not kernel)" % str(_presentation_tick),
				"severity": "info",
			})
			hud["alerts"] = alerts
			_apply_hud_dictionary(hud)
		var overlay_raw: Variant = data.get("overlay", null)
		if root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
			root.apply_network_overlay(overlay_raw as Dictionary)
	_enable_presentation_controls()
	if bridge_label:
		bridge_label.text = _decorate_label(
			"%s | tick %s%s | reloaded file/embedded" % [
				PRESENTATION_CLOCK,
				str(_presentation_tick),
				" (paused)" if _presentation_paused else "",
			]
		)


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_using_sidecar = true
	var root: Node = get_parent()
	var hud_raw: Variant = snapshot.get("hud", null)
	if hud_raw is Dictionary:
		_apply_hud_dictionary(hud_raw as Dictionary)
	var overlay_raw: Variant = snapshot.get("overlay", null)
	if root != null and root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
		root.apply_network_overlay(overlay_raw as Dictionary)
	var paused: bool = bool(snapshot.get("paused", true))
	var tick: Variant = snapshot.get("tick", null)
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(true, paused, tick, "sidecar")
	_set_demo_buttons(true)
	if bridge_label:
		var scope: String = str(snapshot.get("playableScope", "desktop-sidecar"))
		var cmd_raw: Variant = snapshot.get("command", {})
		var detail: String = ""
		if cmd_raw is Dictionary and str((cmd_raw as Dictionary).get("type", "")) != "":
			detail = " last=%s" % str((cmd_raw as Dictionary).get("type"))
		bridge_label.text = _decorate_label(
			"Desktop sidecar (%s). tick %s%s. Use Advance or Accept crew. Incomplete — Android cannot run this." % [scope, str(tick), detail]
		)


func _on_sidecar_unavailable(message: String) -> void:
	_using_sidecar = false
	_apply_file_bridge(false)
	if bridge_label and message != "":
		bridge_label.text = "%s | %s" % [bridge_label.text, message]


func _on_command_failed(message: String) -> void:
	if bridge_label:
		bridge_label.text = "Sidecar command failed: %s" % message


func _on_pause_pressed() -> void:
	if _using_sidecar and _sidecar != null and _sidecar.connected:
		_sidecar.set_paused(not _sidecar.paused)
		return
	_presentation_paused = not _presentation_paused
	_enable_presentation_controls()
	if bridge_label:
		bridge_label.text = _decorate_label(
			"%s | tick %s%s" % [
				PRESENTATION_CLOCK,
				str(_presentation_tick),
				" (paused)" if _presentation_paused else " (running)",
			]
		)


func _on_advance_pressed() -> void:
	if _using_sidecar and _sidecar != null and _sidecar.connected:
		if _sidecar.paused:
			_sidecar.set_paused(false)
		_sidecar.advance_tick(1)
		return
	if _presentation_paused:
		_presentation_paused = false
	_presentation_tick += 1
	_reload_presentation_snapshot()


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.connected:
		return
	_sidecar.accept_crew("crew.shape.mixed")
