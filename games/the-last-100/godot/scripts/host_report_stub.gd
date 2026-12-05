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
var _status_strip: ColorRect


func _ready() -> void:
	_hud = get_parent().get_node_or_null("HUD") if get_parent() else null
	_ensure_status_strip()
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
	_layout_bridge_chrome()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_bridge_chrome):
		viewport.size_changed.connect(_layout_bridge_chrome)
	_set_demo_buttons(false)
	_apply_file_bridge(false)
	# Phone: HUD shell may remount after first paint — re-apply once next frame.
	call_deferred("_apply_file_bridge", false)


func _is_phone_landscape() -> bool:
	var viewport := get_viewport()
	if viewport == null:
		return OS.has_feature("mobile") or OS.has_feature("android")
	var size: Vector2 = viewport.get_visible_rect().size
	return Last100ThemeTokens.layout_profile(size) == "phone_landscape" or OS.has_feature("mobile") or OS.has_feature("android")


func _ensure_status_strip() -> void:
	if _status_strip != null and is_instance_valid(_status_strip):
		return
	_status_strip = ColorRect.new()
	_status_strip.name = "StatusStrip"
	_status_strip.color = Color(0.07, 0.08, 0.09, 0.62)
	_status_strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_status_strip.anchor_left = 1.0
	_status_strip.anchor_right = 1.0
	_status_strip.anchor_top = 0.0
	_status_strip.anchor_bottom = 0.0
	_status_strip.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	add_child(_status_strip)
	move_child(_status_strip, 0)


func _layout_status_strip() -> void:
	if _status_strip == null or not is_instance_valid(_status_strip):
		return
	if _is_phone_landscape():
		_status_strip.offset_left = -300.0
		_status_strip.offset_top = 48.0
		_status_strip.offset_right = -8.0
		_status_strip.offset_bottom = 152.0
	else:
		_status_strip.offset_left = -432.0
		_status_strip.offset_top = 128.0
		_status_strip.offset_right = -8.0
		_status_strip.offset_bottom = 236.0


func _layout_bridge_chrome() -> void:
	# Advance / Accept stay top-right (RC layout). Short bridge strip above them on phone.
	_layout_status_strip()
	if bridge_label:
		bridge_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		if _is_phone_landscape():
			bridge_label.offset_left = -280.0
			bridge_label.offset_top = 56.0
			bridge_label.offset_right = -16.0
			bridge_label.offset_bottom = 88.0
			bridge_label.add_theme_font_size_override("font_size", 10)
		else:
			# Keep the bridge strip below the HUD chips + alert strip on desktop.
			bridge_label.offset_left = -420.0
			bridge_label.offset_top = 136.0
			bridge_label.offset_right = -16.0
			bridge_label.offset_bottom = 176.0
			bridge_label.add_theme_font_size_override("font_size", 11)
	if advance_button and accept_button:
		var row: Control = advance_button.get_parent() as Control
		if row:
			row.offset_left = -360.0
			row.offset_top = 96.0 if _is_phone_landscape() else 180.0
			row.offset_right = -16.0
			row.offset_bottom = 144.0 if _is_phone_landscape() else 228.0


func _set_bridge_text(text: String) -> void:
	if bridge_label == null:
		return
	bridge_label.text = _decorate_label(text)


func _short_clock_status(extra: String = "") -> String:
	var pause_bit: String = "· paused" if _presentation_paused else ""
	var base: String = "File · tick %s %s" % [str(_presentation_tick), pause_bit]
	if extra != "":
		return ("%s · %s" % [base.strip_edges(), extra]).strip_edges()
	return base.strip_edges()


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
			accept_button.tooltip_text = "Desktop sidecar: accept sealed crewRoster when present, else mixed template. Android cannot run the sidecar."
		else:
			accept_button.tooltip_text = "Accept crew needs the desktop sidecar. Presentation clock cannot accept crew."


func _scavenge_state() -> Variant:
	# Soft-load so a scavenge script miss cannot blank the bunker HUD on Android.
	var path: String = "res://scripts/scavenge_demo_state.gd"
	if not ResourceLoader.exists(path):
		return null
	return load(path)


func _with_presentation_bonus(hud: Dictionary) -> Dictionary:
	var next: Dictionary = hud
	var script: Variant = _scavenge_state()
	if script != null and script.has_method("apply_presentation_bonus"):
		var boosted: Variant = script.call("apply_presentation_bonus", hud)
		if boosted is Dictionary:
			next = boosted as Dictionary
	# Continuous run summary on the alert strip (Day N · mats · attract).
	# Sidecar owns live kernel chips; Android / sidecar-down rewrite presentation survival chips.
	Last100RunState.ensure_loaded()
	next = Last100RunState.merge_into_hud(next, {"prefer_host_chips": _using_sidecar})
	return next


## Re-merge Day/mats/attraction after Expand / Inventory / Raid / Incident return (or bunker _ready).
func reapply_run_state_hud() -> void:
	if _using_sidecar and _sidecar and _sidecar.connected:
		_sidecar.refresh_snapshot()
		return
	_apply_file_bridge(false)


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
	var hud_node := root.get_node_or_null("HUD")
	## Floating ± deltas after Advance / finish / expand / incident (presentation path).
	## Sidecar owns live kernel chips — discard local survival deltas so they don't fight the host HUD.
	var chip_deltas: Dictionary = Last100RunState.consume_last_chip_deltas()
	if not _using_sidecar and not chip_deltas.is_empty() and hud_node:
		Last100PresentationJuice.spawn_chip_delta_floats(hud_node, chip_deltas)
	if Last100PresentationGoals.consume_pending_pulse():
		if hud_node:
			Last100PresentationJuice.pulse_alert_strip(hud_node)


func _decorate_label(base: String) -> String:
	var extra: String = _scavenge_summary()
	if extra == "":
		return base
	if _is_phone_landscape():
		# Keep phone bridge to one short status line; scavenge reward stays on HUD alerts.
		return base
	return "%s | %s" % [base, extra]


func _write_hud_probe(hud: Dictionary) -> void:
	# Pulled via adb from app files for device verification.
	var chips_raw: Variant = hud.get("chips", {})
	var chips: Dictionary = chips_raw if chips_raw is Dictionary else {}
	var deltas_raw: Variant = hud.get("chipDeltas", {})
	var probe: Dictionary = {
		"food": chips.get("hud.chip.food", null),
		"water": chips.get("hud.chip.water", null),
		"power": chips.get("hud.chip.power", null),
		"air": chips.get("hud.chip.air", null),
		"gold": chips.get("hud.chip.gold", null),
		"chipDeltas": deltas_raw if deltas_raw is Dictionary else {},
		"day": Last100RunState.day,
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
		if _is_phone_landscape():
			var phone_extra: String = ""
			if from_stub_button and not bool(loaded.get("live", false)):
				phone_extra = "stub"
			elif not bool(loaded.get("live", false)):
				phone_extra = "embedded"
			_set_bridge_text(_short_clock_status(phone_extra))
		else:
			var label: String = ""
			if from_stub_button and not bool(loaded.get("live", false)):
				label = NODE_STUB
			elif _sidecar and _sidecar.is_desktop() and not _sidecar.connected:
				label = "%s %s" % [str(loaded.get("label", "")), FILE_FALLBACK]
			else:
				label = str(loaded.get("label", ""))
			_set_bridge_text(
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
		if _is_phone_landscape():
			_set_bridge_text(_short_clock_status("reloaded"))
		else:
			_set_bridge_text(
				"%s | tick %s%s | reloaded file/embedded" % [
					PRESENTATION_CLOCK,
					str(_presentation_tick),
					" (paused)" if _presentation_paused else "",
				]
			)


func _format_chip_deltas(deltas_raw: Variant) -> String:
	# Defensive: host may omit deltas; never crash the bunker shell.
	if not (deltas_raw is Dictionary):
		return ""
	var deltas: Dictionary = deltas_raw as Dictionary
	var order: Array[String] = ["food", "water", "air", "power", "gold"]
	var parts: PackedStringArray = PackedStringArray()
	for key in order:
		if not deltas.has(key):
			continue
		var value: Variant = deltas[key]
		var n: float = 0.0
		if value is int or value is float:
			n = float(value)
		elif typeof(value) == TYPE_STRING and str(value).is_valid_float():
			n = float(str(value))
		else:
			continue
		if n == 0.0:
			continue
		var signed: String = ("+%s" % str(int(n))) if n > 0.0 else str(int(n))
		parts.append("%s %s" % [key, signed])
	return ", ".join(parts)


func _format_advance_detail(detail_raw: Variant) -> String:
	# Day-cycle consume/age feedback. Tolerates partial or missing detail.
	if not (detail_raw is Dictionary):
		return ""
	var detail: Dictionary = detail_raw as Dictionary
	var parts: PackedStringArray = PackedStringArray()
	var days_raw: Variant = detail.get("daysApplied", 0)
	var days: int = int(days_raw) if days_raw is int or days_raw is float else 0
	if days > 0:
		parts.append("%s day%s" % [str(days), "" if days == 1 else "s"])
		var food_raw: Variant = detail.get("foodConsumed", 0)
		var water_raw: Variant = detail.get("waterConsumed", 0)
		var food: int = int(food_raw) if food_raw is int or food_raw is float else 0
		var water: int = int(water_raw) if water_raw is int or water_raw is float else 0
		if food > 0:
			parts.append("food -%s" % str(food))
		if water > 0:
			parts.append("water -%s" % str(water))
		var aged_raw: Variant = detail.get("aged", 0)
		var aged: int = int(aged_raw) if aged_raw is int or aged_raw is float else 0
		if aged > 0:
			parts.append("aged %s" % str(aged))
		var struck_raw: Variant = detail.get("struck", 0)
		var struck: int = int(struck_raw) if struck_raw is int or struck_raw is float else 0
		if struck > 0:
			parts.append("struck %s" % str(struck))
		var short_raw: Variant = detail.get("shortages", 0)
		var shortages: int = int(short_raw) if short_raw is int or short_raw is float else 0
		if shortages > 0:
			parts.append("shortage x%s" % str(shortages))
	return ", ".join(parts)


func _sidecar_bridge_detail(snapshot: Dictionary) -> String:
	# Prefer host-provided feedback string; otherwise build from command + chipDeltas.
	var feedback_raw: Variant = snapshot.get("feedback", "")
	if typeof(feedback_raw) == TYPE_STRING and str(feedback_raw).strip_edges() != "":
		return str(feedback_raw).strip_edges()
	var tick: Variant = snapshot.get("tick", null)
	var parts: PackedStringArray = PackedStringArray()
	parts.append("tick %s" % str(tick))
	var cmd_raw: Variant = snapshot.get("command", {})
	if not (cmd_raw is Dictionary):
		return " · ".join(parts)
	var cmd: Dictionary = cmd_raw as Dictionary
	var cmd_type: String = str(cmd.get("type", ""))
	var detail_raw: Variant = cmd.get("detail", {})
	if cmd_type == "advance" or cmd_type == "advance-tick":
		var advance_line: String = _format_advance_detail(detail_raw)
		if advance_line != "":
			parts.append(advance_line)
		var deltas_raw: Variant = snapshot.get("chipDeltas", null)
		if deltas_raw == null and detail_raw is Dictionary:
			deltas_raw = (detail_raw as Dictionary).get("chipDeltas", null)
		var delta_line: String = _format_chip_deltas(deltas_raw)
		if delta_line != "":
			parts.append("chips %s" % delta_line)
	elif cmd_type == "accept-crew" or cmd_type == "accept_crew":
		parts.append("accept-crew")
		if detail_raw is Dictionary:
			var size_raw: Variant = (detail_raw as Dictionary).get("crewSize", null)
			if size_raw != null:
				parts.append("crew %s" % str(size_raw))
		parts.append("HUD refreshed")
	elif cmd_type != "":
		parts.append(cmd_type)
	return " · ".join(parts)


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_using_sidecar = true
	var root: Node = get_parent()
	var hud_raw: Variant = snapshot.get("hud", null)
	if hud_raw is Dictionary:
		_apply_hud_dictionary(hud_raw as Dictionary)
	var overlay_raw: Variant = snapshot.get("overlay", null)
	if root != null and root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
		root.apply_network_overlay(overlay_raw as Dictionary)
	## Keep presentation fire FX + gear strip in sync after kernel Advance snapshots.
	_refresh_fire_presentation(false)
	var paused: bool = bool(snapshot.get("paused", true))
	var tick: Variant = snapshot.get("tick", null)
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(true, paused, tick, "sidecar")
	_set_demo_buttons(true)
	if bridge_label:
		var scope: String = str(snapshot.get("playableScope", "desktop-sidecar"))
		var detail: String = _sidecar_bridge_detail(snapshot)
		if _is_phone_landscape():
			_set_bridge_text("Sidecar · %s" % detail)
		else:
			_set_bridge_text(
				"Desktop sidecar (%s). %s. Use Advance or Accept crew. Incomplete — Android cannot run this." % [scope, detail]
			)


func _on_sidecar_unavailable(message: String) -> void:
	_using_sidecar = false
	_apply_file_bridge(false)
	if bridge_label and message != "" and not _is_phone_landscape():
		bridge_label.text = "%s | %s" % [bridge_label.text, message]


func _on_command_failed(message: String) -> void:
	if bridge_label == null:
		return
	# Keep [code] message readable; phone truncates to the strip width.
	var full: String = "Sidecar command failed: %s" % message
	if _is_phone_landscape():
		var short: String = message.strip_edges()
		if short.length() > 42:
			short = short.substr(0, 39) + "..."
		_set_bridge_text(short if short != "" else "Sidecar error")
	else:
		_set_bridge_text(full)


func _on_pause_pressed() -> void:
	if _using_sidecar and _sidecar != null and _sidecar.connected:
		_sidecar.set_paused(not _sidecar.paused)
		return
	_presentation_paused = not _presentation_paused
	_enable_presentation_controls()
	if bridge_label:
		if _is_phone_landscape():
			_set_bridge_text(_short_clock_status())
		else:
			_set_bridge_text(
				"%s | tick %s%s" % [
					PRESENTATION_CLOCK,
					str(_presentation_tick),
					" (paused)" if _presentation_paused else " (running)",
				]
			)


func _on_advance_pressed() -> void:
	## Presentation roomDevices always age locally (appliedToKernel false), even when
	## desktop sidecar owns the kernel clock — otherwise fire never surfaces after Advance.
	## Chip consume is presentation-only; sidecar Advance drains kernel stocks instead.
	if _using_sidecar and _sidecar != null and _sidecar.connected:
		var ignited_sidecar: Array = Last100RunState.advance_day(1, {"consume_chips": false})
		if _sidecar.paused:
			_sidecar.set_paused(false)
		_sidecar.advance_tick(1)
		_refresh_fire_presentation(not ignited_sidecar.is_empty())
		return
	var ignited: Array = Last100RunState.advance_day(1)
	if _presentation_paused:
		_presentation_paused = false
	_presentation_tick += 1
	_reload_presentation_snapshot()
	_refresh_fire_presentation(not ignited.is_empty())
	reapply_run_state_hud()


## Smoke/flame + alarm + gear strip after Advance (and sidecar snapshot).
func _refresh_fire_presentation(just_ignited: bool = false) -> void:
	var root := get_parent()
	if root and root.has_method("_apply_room_fire_fx"):
		root.call("_apply_room_fire_fx")
	var demo := root.get_node_or_null("ScavengeDemo") if root else null
	if demo and demo.has_method("refresh_device_status"):
		demo.call("refresh_device_status", just_ignited)
	if just_ignited or Last100RunState.has_room_fire():
		var hud_node := root.get_node_or_null("HUD") if root else null
		if hud_node:
			Last100PresentationJuice.pulse_alert_strip(hud_node)
		var audio := get_node_or_null("/root/Last100Audio")
		if just_ignited and audio and audio.has_method("play"):
			audio.call("play", "incident.alert")


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.connected:
		return
	## Prefer sealed Last100RunState.crewRoster when present; else mixed template.
	Last100RunState.ensure_loaded()
	var payload: Dictionary = Last100RunState.founding_accept_payload("crew.shape.mixed")
	var template := str(payload.get("templateId", "crew.shape.mixed"))
	_sidecar.accept_crew(template, payload)
