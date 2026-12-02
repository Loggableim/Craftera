extends CanvasLayer
## godot-presentation Slice A shell.
## Prefers the desktop localhost sidecar when available, else the file bridge.
## Advance / Accept crew hit Node on 127.0.0.1. Android cannot run the sidecar.

const FILE_FALLBACK := "File bridge only. Desktop sidecar not connected. Android cannot run the sidecar."
const NODE_STUB := "JS bridge missing. Node was not called. Showing the checked-in report only."
const SCAVENGE_STATE := "res://scripts/scavenge_demo_state.gd"

@onready var bridge_label: Label = $BridgeLabel
@onready var advance_button: Button = $DesktopDemoRow/AdvanceButton
@onready var accept_button: Button = $DesktopDemoRow/AcceptCrewButton

var _sidecar: Last100HostSidecarClient
var _hud: Node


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


func call_node_stub() -> void:
	# Desktop: refresh sidecar or reload file. Does not spawn Node itself.
	if _sidecar and _sidecar.is_desktop():
		_sidecar.refresh_snapshot()
	else:
		_apply_file_bridge(true)


func _set_demo_buttons(enabled: bool) -> void:
	if advance_button:
		advance_button.disabled = not enabled
	if accept_button:
		accept_button.disabled = not enabled


func _scavenge_script():
	if not ResourceLoader.exists(SCAVENGE_STATE):
		return null
	return load(SCAVENGE_STATE)


func _with_presentation_bonus(hud: Dictionary) -> Dictionary:
	var script = _scavenge_script()
	if script and script.has_method("apply_presentation_bonus"):
		return script.apply_presentation_bonus(hud)
	return hud


func _scavenge_summary() -> String:
	var script = _scavenge_script()
	if script == null:
		return ""
	if bool(script.get("has_result")) and script.has_method("reward_summary"):
		return str(script.reward_summary())
	return ""


func _apply_hud_dictionary(hud: Dictionary) -> void:
	var root := get_parent()
	if root == null or not root.has_method("apply_snapshot"):
		return
	root.apply_snapshot(_with_presentation_bonus(hud))


func _decorate_label(base: String) -> String:
	var extra := _scavenge_summary()
	if extra == "":
		return base
	return "%s | %s" % [base, extra]


func _apply_file_bridge(from_stub_button: bool) -> void:
	var loaded: Dictionary = Last100HostFileBridge.load_host_report()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	var root: Node = get_parent()
	var ok: bool = bool(loaded.get("ok", false))
	if ok and root != null:
		var hud_raw: Variant = data.get("hud", null)
		if hud_raw is Dictionary:
			_apply_hud_dictionary(hud_raw as Dictionary)
		var overlay_raw: Variant = data.get("overlay", null)
		if root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
			root.apply_network_overlay(overlay_raw as Dictionary)
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(false, true)
	_set_demo_buttons(false)
	if bridge_label:
		var label: String = ""
		if from_stub_button and not bool(loaded.get("live", false)):
			label = NODE_STUB
		elif _sidecar and _sidecar.is_desktop() and not _sidecar.connected:
			label = "%s %s" % [str(loaded.get("label", "")), FILE_FALLBACK]
		else:
			label = str(loaded.get("label", ""))
		bridge_label.text = _decorate_label(label)


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	var root := get_parent()
	if snapshot.get("hud") is Dictionary:
		_apply_hud_dictionary(snapshot["hud"] as Dictionary)
	if root and root.has_method("apply_network_overlay") and snapshot.get("overlay") is Dictionary:
		root.apply_network_overlay(snapshot["overlay"] as Dictionary)
	var paused := bool(snapshot.get("paused", true))
	var tick = snapshot.get("tick", null)
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(true, paused, tick)
	_set_demo_buttons(true)
	if bridge_label:
		var scope := snapshot.get("playableScope", "desktop-sidecar")
		var cmd := snapshot.get("command", {})
		var detail := ""
		if cmd is Dictionary and cmd.get("type", "") != "":
			detail = " last=%s" % str(cmd.get("type"))
		bridge_label.text = _decorate_label(
			"Desktop sidecar (%s). tick %s%s. Use Advance or Accept crew. Incomplete — Android cannot run this." % [str(scope), str(tick), detail]
		)


func _on_sidecar_unavailable(message: String) -> void:
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(false, true)
	_set_demo_buttons(false)
	_apply_file_bridge(false)
	if bridge_label and message != "":
		bridge_label.text = "%s | %s" % [bridge_label.text, message]


func _on_command_failed(message: String) -> void:
	if bridge_label:
		bridge_label.text = "Sidecar command failed: %s" % message


func _on_pause_pressed() -> void:
	if _sidecar == null or not _sidecar.connected:
		return
	_sidecar.set_paused(not _sidecar.paused)


func _on_advance_pressed() -> void:
	if _sidecar == null or not _sidecar.connected:
		return
	if _sidecar.paused:
		_sidecar.set_paused(false)
	_sidecar.advance_tick(1)


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.connected:
		return
	_sidecar.accept_crew("crew.shape.mixed")
