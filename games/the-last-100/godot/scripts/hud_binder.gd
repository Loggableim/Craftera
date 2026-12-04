class_name Last100HudBinder
extends RefCounted
## godot-presentation display binder.
## Copies a caller-supplied Dictionary onto the mounted HUD shell.
## Does not import the JavaScript kernel and does not invent amounts.
##
## apply_snapshot(shell, snapshot)
##
## Chip ids match content/hud.json. The Air chip's resource id is oxygen.
## Lookup for each chip, first scalar String or number wins:
##   1. snapshot.chips[chipId]
##   2. snapshot.resources[resourceId]
##   3. snapshot[chipId] or snapshot[resourceId]
## Missing or empty values stay "—".
##
## Food:  hud.chip.food,  food
## Water: hud.chip.water, water
## Air:   hud.chip.air,   oxygen, then air
## Power: hud.chip.power, power
## Gold:  hud.chip.gold,  gold
##
## Alerts: snapshot.alerts, or snapshot["hud.strip.mini-alerts"].
## Each entry may be a String or a Dictionary with text/message and severity.
## Severity: info, caution, critical. The highest severity in the list is shown.
## Pause and 1x enable for the desktop sidecar or a local presentation clock.
## Android and unbound shells are not a finished playable bunker.

const UNBOUND := "—"
const ALERT_STRIP_ID := "hud.strip.mini-alerts"

const CHIP_NODE_KEYS := {
	"Food": ["hud.chip.food", "food"],
	"Water": ["hud.chip.water", "water"],
	"Air": ["hud.chip.air", "oxygen", "air"],
	"Power": ["hud.chip.power", "power"],
	"Gold": ["hud.chip.gold", "gold"],
}


static func apply_snapshot(shell: Node, snapshot: Dictionary) -> void:
	if shell == null:
		return
	_apply_chips(shell, snapshot)
	_apply_alerts(shell, snapshot)
	keep_time_controls_disabled(shell)


static func keep_time_controls_disabled(shell: Node) -> void:
	set_time_controls_enabled(shell, false)


static func set_time_controls_enabled(shell: Node, enabled: bool, source: String = "sidecar") -> void:
	if shell == null:
		return
	for node_name in ["PauseButton", "SpeedButton"]:
		var button := shell.find_child(node_name, true, false) as Button
		if button:
			button.disabled = not enabled
			if enabled:
				if source == "presentation":
					if node_name == "PauseButton":
						button.tooltip_text = "Presentation clock: toggle local pause. Reloads file/embedded snapshot only. Not the kernel."
					else:
						button.tooltip_text = "Presentation clock: advance one display tick and reload the file/embedded snapshot. Not a kernel step."
				else:
					if node_name == "PauseButton":
						button.tooltip_text = "Desktop sidecar: toggle pause. Android cannot run the sidecar."
					else:
						button.tooltip_text = "Desktop sidecar: advance one kernel tick (1x step). Incomplete demo."
			else:
				if node_name == "PauseButton":
					button.tooltip_text = "Unbound pause slot. Pause is free in the game rules. This button does not pause a simulation."
				else:
					button.tooltip_text = "Unbound 1x slot. Normal speed is free. This button does not change time."


static func find_time_button(shell: Node, node_name: String) -> Button:
	if shell == null:
		return null
	return shell.find_child(node_name, true, false) as Button


static func _apply_chips(shell: Node, snapshot: Dictionary) -> void:
	for chip_name in CHIP_NODE_KEYS.keys():
		var label := _chip_label(shell, str(chip_name))
		if label == null:
			continue
		label.text = _format_value(_lookup(snapshot, CHIP_NODE_KEYS[chip_name]))


static func _apply_alerts(shell: Node, snapshot: Dictionary) -> void:
	var chosen := _pick_alert(_alert_payload(snapshot))
	var message := _alert_message(shell)
	if message:
		message.text = _player_alert_text(str(chosen.get("text", UNBOUND)))
	var strip := shell.find_child("AlertStrip", true, false) as Control
	if strip:
		_paint_severity(strip, str(chosen.get("severity", "info")))


## Translate known projected power-offline alerts only after severity selection.
## Entity IDs carry no room identity in the HUD projection; do not infer one.
static func _player_alert_text(text: String) -> String:
	const SUFFIX := " power dark"
	if not text.ends_with(SUFFIX):
		return text
	var target := text.trim_suffix(SUFFIX)
	if target == "room.ventilation":
		return "Ventilation has lost power."
	if target.begins_with("room.") and target.length() > 5 and not target.contains(" "):
		return "Power network: a system is unpowered."
	if target.begins_with("e") and target.length() > 1:
		var id := target.substr(1)
		if id.is_valid_int() and not id.begins_with("-") and not id.begins_with("+"):
			return "Power network: a system is unpowered."
	return text


static func _alert_payload(snapshot: Dictionary) -> Variant:
	if snapshot.has("alerts"):
		return snapshot["alerts"]
	if snapshot.has(ALERT_STRIP_ID):
		return snapshot[ALERT_STRIP_ID]
	return null


static func _chip_label(shell: Node, chip_name: String) -> Label:
	var chip := shell.find_child(chip_name, true, false)
	if chip == null:
		return null
	return chip.find_child("Value", true, false) as Label


static func _alert_message(shell: Node) -> Label:
	var strip := shell.find_child("AlertStrip", true, false)
	if strip == null:
		return null
	return strip.find_child("Message", true, false) as Label


static func _lookup(snapshot: Dictionary, keys: Array) -> Variant:
	var chips: Variant = snapshot.get("chips")
	if chips is Dictionary:
		for key in keys:
			if chips.has(key) and _is_scalar(chips[key]):
				return chips[key]
	var resources: Variant = snapshot.get("resources")
	if resources is Dictionary:
		for key in keys:
			if resources.has(key) and _is_scalar(resources[key]):
				return resources[key]
	for key in keys:
		if snapshot.has(key) and _is_scalar(snapshot[key]):
			return snapshot[key]
	return null


static func _is_scalar(value: Variant) -> bool:
	return value is String or value is int or value is float


static func _format_value(value: Variant) -> String:
	if not _is_scalar(value):
		return UNBOUND
	if value is String and (value as String).strip_edges().is_empty():
		return UNBOUND
	return str(value)


static func _pick_alert(raw) -> Dictionary:
	if raw == null:
		return {"text": UNBOUND, "severity": "info"}
	if raw is String:
		return {"text": _format_value(raw), "severity": "info"}
	var entries: Array = []
	if raw is Array:
		entries = raw
	elif raw is Dictionary:
		entries = [raw]
	else:
		return {"text": UNBOUND, "severity": "info"}
	var best_text := UNBOUND
	var best_severity := "info"
	var best_rank := -1
	var found := false
	for entry in entries:
		var text := UNBOUND
		var severity := "info"
		if entry is String:
			text = _format_value(entry)
		elif entry is Dictionary:
			if entry.has("text"):
				text = _format_value(entry["text"])
			elif entry.has("message"):
				text = _format_value(entry["message"])
			severity = _normalize_severity(str(entry.get("severity", "info")))
		else:
			continue
		found = true
		var rank := _severity_rank(severity)
		if rank > best_rank:
			best_rank = rank
			best_text = text
			best_severity = severity
	if not found:
		return {"text": UNBOUND, "severity": "info"}
	return {"text": best_text, "severity": best_severity}


static func _normalize_severity(severity: String) -> String:
	match severity.strip_edges().to_lower():
		"caution", "yellow", "amber", "warning":
			return "caution"
		"critical", "red", "emergency":
			return "critical"
		_:
			return "info"


static func _severity_rank(severity: String) -> int:
	match severity:
		"critical":
			return 2
		"caution":
			return 1
		_:
			return 0


static func _paint_severity(strip: Control, severity: String) -> void:
	var variation := &"Last100Alert"
	var tint := Last100ThemeTokens.GOLD
	if severity == "caution":
		variation = &"Last100AlertCaution"
		tint = Last100ThemeTokens.UTILITY_POWER
	elif severity == "critical":
		variation = &"Last100AlertCritical"
		tint = Last100ThemeTokens.UTILITY_HEALTH
	strip.theme_type_variation = variation
	var icon := strip.find_child("Icon", true, false) as CanvasItem
	if icon:
		icon.self_modulate = tint
