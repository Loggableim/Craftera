extends Control
## godot-presentation consequential event choice panel.
## Prefers desktop sidecar pendingEvent when connected; else local stub.
## Desktop: posts event-choose so host journal + stock tags write the live kernel
## (appliedToKernel true). Android / sidecar-down stay presentation-only.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const STUB_PATH := "res://data/event_decision_stub.json"
const LIVE_EVENT_PATH := "res://data/live/pending_event.json"
const CONTINUE_LABEL := "Continue — Bunker"
const CONTINUE_TIP := "Returns to the bunker cutaway. Desktop may have posted event-choose to the sidecar."
const HONESTY_TIP := "Incident panel. Desktop sidecar event-choose applies journal + stock tags into the live kernel (appliedToKernel true). Android / sidecar-down stay display-only."

## Embedded demo when apply_event gets an empty dict and the stub file is missing.
const EMBEDDED_EVENT := {
	"eventId": "event.strangers-at-the-hatch",
	"title": "Strangers at the hatch",
	"prompt": "Three travelers bang on the outer hatch. They look useful — and hungry. Letting them in grows the ward; turning them away may draw attention elsewhere.",
	"severity": "moderate",
	"polarity": "negative",
	"appliedToKernel": false,
	"choices": [
		{
			"id": "take-in",
			"label": "Take them in",
			"hint": "Labor and mouths. Sabotage risk later.",
			"immediateTags": ["population-up", "morale-mixed"],
			"delayed": [{"afterDays": 3, "tags": ["sabotage-risk"]}],
		},
		{
			"id": "trade-scrap",
			"label": "Trade scrap, seal the hatch",
			"hint": "Lose scrap now. Quieter attraction.",
			"immediateTags": ["scrap-loss", "attraction-down"],
			"delayed": [],
		},
		{
			"id": "turn-away",
			"label": "Turn them away",
			"hint": "Save capacity. Word may travel.",
			"immediateTags": ["morale-down"],
			"delayed": [{"afterDays": 5, "tags": ["raid-pressure"]}],
		},
	],
}

@onready var title_label: Label = $Center/Panel/Margin/Column/Title
@onready var meta_label: Label = $Center/Panel/Margin/Column/Meta
@onready var prompt_label: Label = $Center/Panel/Margin/Column/Prompt
@onready var choice_column: VBoxContainer = $Center/Panel/Margin/Column/Choices
@onready var consequence_label: Label = $Center/Panel/Margin/Column/Consequence
@onready var continue_button: Button = $Center/Panel/Margin/Column/ContinueButton
@onready var honesty_label: Label = $Center/Panel/Margin/Column/Honesty

var _event: Dictionary = {}
var _choice_buttons: Array[Button] = []
var _chose: bool = false
var _sidecar: Last100HostSidecarClient
var _sidecar_choice_posted: bool = false
var _loaded_from_sidecar: bool = false
var _kernel_post_pending: bool = false
var _last_applied_to_kernel: bool = false
var _last_choice: Dictionary = {}


func _ready() -> void:
	_disable_auto_translate()
	if continue_button:
		continue_button.visible = false
		continue_button.disabled = true
		continue_button.text = CONTINUE_LABEL
		continue_button.tooltip_text = CONTINUE_TIP
		if not continue_button.pressed.is_connected(_on_continue_pressed):
			continue_button.pressed.connect(_on_continue_pressed)
		Last100PresentationJuice.attach_press_scale(continue_button)
	if consequence_label:
		consequence_label.visible = false
		consequence_label.text = ""
	if honesty_label:
		honesty_label.text = "appliedToKernel false — display only"
		honesty_label.tooltip_text = HONESTY_TIP
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "EventSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	# Offline-first: show stub/live file immediately, replace if sidecar has a pending event.
	apply_event({})
	if _sidecar.is_desktop():
		_sidecar.fetch_pending_event()
	var panel := get_node_or_null("Center/Panel") as Control
	if panel:
		call_deferred("_open_panel_juice", panel)


func _open_panel_juice(panel: Control) -> void:
	Last100PresentationJuice.play_panel_open(panel)


func apply_event(payload: Dictionary) -> void:
	_chose = false
	_sidecar_choice_posted = false
	_kernel_post_pending = false
	_last_applied_to_kernel = false
	_last_choice = {}
	_event = _normalize_event(payload)
	_refresh_copy()
	_rebuild_choices()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		var event_id: String = str(_event.get("eventId", _event.get("id", "")))
		if event_id.find("fire") >= 0 or bool(_event.get("isFire", false)):
			audio.call("play", "incident.alert")
			if audio.has_method("set_fire_alarm"):
				audio.call("set_fire_alarm", true)
		else:
			audio.call("play", "incident.alert")
	if consequence_label:
		consequence_label.visible = false
		consequence_label.text = ""
	if continue_button:
		continue_button.visible = false
		continue_button.disabled = true
	if honesty_label:
		if _loaded_from_sidecar:
			honesty_label.text = "sidecar pending · choose posts event-choose"
		else:
			honesty_label.text = "appliedToKernel false — display only"


func _normalize_event(payload: Dictionary) -> Dictionary:
	var source: Dictionary = payload
	if source.is_empty():
		source = _load_stub_or_embedded()
	var out: Dictionary = {
		"occurrenceId": str(source.get("occurrenceId", "")),
		"eventId": str(source.get("eventId", source.get("id", "event.unknown"))),
		"title": str(source.get("title", "Incident")),
		"prompt": str(source.get("prompt", "")),
		"severity": str(source.get("severity", "moderate")),
		"polarity": str(source.get("polarity", "negative")),
		"appliedToKernel": false,
		"choices": [],
	}
	var raw_choices: Variant = source.get("choices", [])
	var choices: Array = []
	if raw_choices is Array:
		for item in raw_choices:
			if not (item is Dictionary):
				continue
			var choice: Dictionary = item as Dictionary
			var delayed_out: Array = []
			var raw_delayed: Variant = choice.get("delayed", [])
			if raw_delayed is Array:
				for beat in raw_delayed:
					if beat is Dictionary:
						delayed_out.append({
							"afterDays": int((beat as Dictionary).get("afterDays", 0)),
							"tags": _string_array((beat as Dictionary).get("tags", [])),
						})
			choices.append({
				"id": str(choice.get("id", "choice")),
				"label": str(choice.get("label", "Choose")),
				"hint": str(choice.get("hint", "")),
				"immediateTags": _string_array(choice.get("immediateTags", [])),
				"delayed": delayed_out,
			})
	out["choices"] = choices
	return out


func _load_stub_or_embedded() -> Dictionary:
	_loaded_from_sidecar = false
	## Prefer live room-fire / device-wear incidents from Last100RunState roomDevices.
	Last100RunState.ensure_loaded()
	var fire_or_wear: Dictionary = Last100RunState.pending_fire_or_wear_incident()
	if not fire_or_wear.is_empty():
		return fire_or_wear
	if ResourceLoader.exists(LIVE_EVENT_PATH) or FileAccess.file_exists(LIVE_EVENT_PATH):
		var live := FileAccess.open(LIVE_EVENT_PATH, FileAccess.READ)
		if live:
			var live_parsed: Variant = JSON.parse_string(live.get_as_text())
			live.close()
			if live_parsed is Dictionary and not (live_parsed as Dictionary).is_empty():
				return live_parsed as Dictionary
	if ResourceLoader.exists(STUB_PATH) or FileAccess.file_exists(STUB_PATH):
		var file := FileAccess.open(STUB_PATH, FileAccess.READ)
		if file:
			var parsed: Variant = JSON.parse_string(file.get_as_text())
			file.close()
			if parsed is Dictionary and not (parsed as Dictionary).is_empty():
				return parsed as Dictionary
	return EMBEDDED_EVENT.duplicate(true)


func _string_array(raw: Variant) -> Array:
	var out: Array = []
	if raw is Array:
		for item in raw:
			out.append(str(item))
	return out


func _disable_auto_translate() -> void:
	for node in [title_label, meta_label, prompt_label, consequence_label, continue_button, honesty_label]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


func _refresh_copy() -> void:
	if title_label:
		title_label.text = str(_event.get("title", "Incident"))
		title_label.tooltip_text = HONESTY_TIP
	if meta_label:
		meta_label.text = "%s · %s · %s" % [
			str(_event.get("severity", "moderate")),
			str(_event.get("polarity", "negative")),
			str(_event.get("eventId", "")),
		]
	if prompt_label:
		prompt_label.text = str(_event.get("prompt", ""))


func _rebuild_choices() -> void:
	_choice_buttons.clear()
	if choice_column == null:
		return
	for child in choice_column.get_children():
		choice_column.remove_child(child)
		child.queue_free()
	var choices: Array = _event.get("choices", []) as Array
	var count: int = mini(choices.size(), 3)
	for i in range(count):
		var choice: Dictionary = choices[i] as Dictionary
		var button := Button.new()
		button.custom_minimum_size = Vector2(48, 52)
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		var label: String = str(choice.get("label", "Choose"))
		var hint: String = str(choice.get("hint", ""))
		button.text = label if hint == "" else "%s\n%s" % [label, hint]
		button.tooltip_text = (
			HONESTY_TIP if hint == ""
			else "%s — desktop event-choose appliedToKernel true when sidecar is up" % hint
		)
		button.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var choice_id: String = str(choice.get("id", "choice-%s" % i))
		button.pressed.connect(_on_choice_pressed.bind(choice_id))
		Last100PresentationJuice.attach_press_scale(button)
		choice_column.add_child(button)
		_choice_buttons.append(button)


func _on_choice_pressed(choice_id: String) -> void:
	if _chose:
		return
	var choice: Dictionary = _find_choice(choice_id)
	if choice.is_empty():
		return
	_chose = true
	_last_choice = choice
	_last_applied_to_kernel = false
	_set_choices_enabled(false)
	# Presentation run bag only — local tags never write the kernel.
	Last100RunState.apply_event_tags(
		_string_array(choice.get("immediateTags", [])),
		str(_event.get("eventId", ""))
	)
	Last100PresentationGoals.note_incident_resolved()
	if _sidecar != null and _sidecar.connected and _sidecar.is_desktop():
		_sidecar_choice_posted = true
		_kernel_post_pending = true
		_sidecar.event_choose(
			choice_id,
			str(_event.get("occurrenceId", "")),
			str(_event.get("eventId", "")),
		)
	var summary: String = _consequence_summary(choice)
	_play_choice_feedback(choice)
	if consequence_label:
		consequence_label.visible = true
		consequence_label.text = summary
		Last100PresentationJuice.play_reward_sting(self, consequence_label, {"rewards": []})
	if continue_button:
		continue_button.visible = true
		continue_button.disabled = false
	if honesty_label and _kernel_post_pending:
		honesty_label.text = "Posting event-choose to desktop sidecar…"


func _find_choice(choice_id: String) -> Dictionary:
	var choices: Array = _event.get("choices", []) as Array
	for item in choices:
		if item is Dictionary and str((item as Dictionary).get("id", "")) == choice_id:
			return item as Dictionary
	return {}


func _play_choice_feedback(choice: Dictionary) -> void:
	var tags: Array = _string_array(choice.get("immediateTags", []))
	var audio := get_node_or_null("/root/Last100Audio")
	if tags.has("fire-extinguished"):
		if audio and audio.has_method("set_fire_alarm"):
			audio.call("set_fire_alarm", false)
		if audio and audio.has_method("play"):
			audio.call("play", "ui.confirm")
		Last100PresentationJuice.spawn_floating_label(self, "FIRE OUT", Last100ThemeTokens.FEEDBACK_OK)
	elif tags.has("device-serviced"):
		if audio and audio.has_method("play"):
			audio.call("play", "expand.build")
		Last100PresentationJuice.spawn_floating_label(self, "SERVICED", Last100ThemeTokens.FEEDBACK_OK)
	elif tags.has("fire-ignored") or tags.has("device-run-hot"):
		if audio and audio.has_method("play"):
			audio.call("play", "ui.error")
		Last100PresentationJuice.spawn_floating_label(
			self,
			"STILL HOT" if tags.has("device-run-hot") else "STILL BURNING",
			Last100ThemeTokens.FEEDBACK_BAD
		)


func _consequence_summary(choice: Dictionary) -> String:
	var immediate: Array = _string_array(choice.get("immediateTags", []))
	var immediate_text: String = "none" if immediate.is_empty() else ", ".join(PackedStringArray(immediate))
	var lines: PackedStringArray = PackedStringArray()
	if immediate.has("fire-extinguished"):
		lines.append("FIRE OUT — bay cleared. Smoke clears when you return to the bunker.")
	elif immediate.has("device-serviced"):
		lines.append("Serviced — maintenance restored to 100.")
	elif immediate.has("fire-ignored"):
		lines.append("Bay sealed — fire still burns. Attraction up.")
	elif immediate.has("device-run-hot"):
		lines.append("Running hot — wear climbed. Fire risk rising.")
	lines.append("Chose: %s" % str(choice.get("label", choice.get("id", "choice"))))
	lines.append("Immediate: %s" % immediate_text)
	var delayed: Variant = choice.get("delayed", [])
	if delayed is Array and not (delayed as Array).is_empty():
		for beat in delayed:
			if not (beat is Dictionary):
				continue
			var after: int = int((beat as Dictionary).get("afterDays", 0))
			var tags: Array = _string_array((beat as Dictionary).get("tags", []))
			var tag_text: String = "none" if tags.is_empty() else ", ".join(PackedStringArray(tags))
			if after > 0:
				lines.append("later: in %s day%s — %s" % [after, "s" if after != 1 else "", tag_text])
			else:
				lines.append("later: %s" % tag_text)
	else:
		lines.append("later: none")
	if _last_applied_to_kernel:
		lines.append("Posted to sidecar — appliedToKernel true.")
	elif _sidecar_choice_posted or _kernel_post_pending:
		lines.append("Posted to sidecar journal — awaiting appliedToKernel.")
	else:
		lines.append("appliedToKernel false — presentation roomDevices only (not kernel).")
	return "\n".join(lines)


func _set_choices_enabled(enabled: bool) -> void:
	for button in _choice_buttons:
		if button:
			button.disabled = not enabled


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if _kernel_post_pending:
		var cmd_raw: Variant = snapshot.get("command", {})
		if cmd_raw is Dictionary:
			var cmd: Dictionary = cmd_raw as Dictionary
			var cmd_type: String = str(cmd.get("type", ""))
			if cmd_type == "event-choose" or cmd_type == "event_choose":
				_kernel_post_pending = false
				var detail_raw: Variant = cmd.get("detail", {})
				var detail: Dictionary = detail_raw if detail_raw is Dictionary else {}
				if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
					_last_applied_to_kernel = true
					if honesty_label:
						honesty_label.text = "appliedToKernel true — desktop sidecar"
					if consequence_label and not _last_choice.is_empty():
						consequence_label.visible = true
						consequence_label.text = _consequence_summary(_last_choice)
				return
	if _chose:
		return
	var pending: Variant = snapshot.get("pendingEvent", null)
	if pending is Dictionary and not (pending as Dictionary).is_empty():
		var row: Dictionary = pending as Dictionary
		if str(row.get("eventId", "")).strip_edges() != "":
			_loaded_from_sidecar = true
			apply_event(row)


func _on_sidecar_unavailable(_message: String) -> void:
	# Keep local stub / live file path working offline.
	_kernel_post_pending = false


func _on_command_failed(message: String) -> void:
	# Local consequence summary already shown; keep Continue enabled.
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	_last_applied_to_kernel = false
	if honesty_label:
		honesty_label.text = "appliedToKernel false — sidecar choose failed"
	if consequence_label and not _last_choice.is_empty():
		consequence_label.text = (
			_consequence_summary(_last_choice)
			+ "\nSidecar event-choose failed: %s" % message
		)


func _on_continue_pressed() -> void:
	Last100PresentationJuice.change_scene(BUNKER_SCENE)
