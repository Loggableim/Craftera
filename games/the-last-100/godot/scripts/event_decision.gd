extends Control
## godot-presentation consequential event choice panel.
## Prefers desktop sidecar pendingEvent when connected; else local stub.
## Desktop: posts event-choose so host journal + stock tags write the live kernel
## (appliedToKernel true). Android / sidecar-down stay presentation-only.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const STUB_PATH := "res://data/event_decision_stub.json"
const LIVE_EVENT_PATH := "res://data/live/pending_event.json"
const STATION_SCHEMATIC := preload("res://scripts/station_room_fallback.gd")
const FIRE_ART := "res://assets/ui/generated/encounters/generator_fire.webp"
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

@onready var title_label: Label = $Center/Panel/Margin/Column/IncidentBody/Scroll/Content/Title
@onready var meta_label: Label = $Center/Panel/Margin/Column/IncidentBody/Scroll/Content/Meta
@onready var prompt_label: Label = $Center/Panel/Margin/Column/IncidentBody/Scroll/Content/Prompt
@onready var choice_column: VBoxContainer = $Center/Panel/Margin/Column/IncidentBody/Scroll/Content/Choices
@onready var consequence_label: Label = $Center/Panel/Margin/Column/IncidentBody/Scroll/Content/Consequence
@onready var continue_button: Button = $Center/Panel/Margin/Column/IncidentHeader/ContinueButton
@onready var honesty_label: Label = $Center/Panel/Margin/Column/IncidentBody/Scroll/Content/Honesty
@onready var content_scroll: ScrollContainer = $Center/Panel/Margin/Column/IncidentBody/Scroll

var _event: Dictionary = {}
var _choice_buttons: Array[Button] = []
var _chose: bool = false
var _sidecar: Last100HostSidecarClient
var _sidecar_choice_posted: bool = false
var _loaded_from_sidecar: bool = false
var _kernel_post_pending: bool = false
var _last_applied_to_kernel: bool = false
var _last_choice: Dictionary = {}
var _offline_fire_resolved: bool = false
static var require_host_on_open := false
var _host_required := false
var _checking_host := false
var _host_medicine: int = -1
var _event_bunker_id := ""
var _event_session_epoch := ""
var _event_identity_changed := false
var _fire_illustration: Control
var _fire_backdrop: TextureRect
var _fire_schematic: Control
var _fire_symbol: TextureRect
var _fire_caption: Label


func _ready() -> void:
	_disable_auto_translate()
	_style_incident_panel()
	resized.connect(_fit_incident)
	if not get_window().size_changed.is_connected(_fit_incident):
		get_window().size_changed.connect(_fit_incident)
	_fit_incident()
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
		honesty_label.text = "Local incident · no host confirmation"
		honesty_label.tooltip_text = HONESTY_TIP
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "EventSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	_host_required = require_host_on_open
	require_host_on_open = false
	if _sidecar.is_desktop():
		_show_host_incident_status("Checking incidents", "Waiting for the bunker to respond.")
		_checking_host = true
		# The event and bunker identity must come from the same host snapshot.
		_sidecar.refresh_snapshot()
	else:
		apply_event({})
	var panel := get_node_or_null("Center/Panel") as Control
	if panel:
		call_deferred("_open_panel_juice", panel)


func _open_panel_juice(panel: Control) -> void:
	panel.modulate.a = 0.0
	create_tween().tween_property(panel, "modulate:a", 1.0, 0.18)


func _fit_incident() -> void:
	var logical_height := get_viewport().get_visible_rect().size.y
	var physical_height := float(get_window().size.y)
	var scale := physical_height / logical_height if logical_height > 0.0 and physical_height >= 100.0 else 1.0
	if get_viewport() is SubViewport:
		scale = 1.0
	var touch := maxf(72.0, ceilf(48.0 / scale))
	var font := maxi(18, ceili(13.0 / scale))
	continue_button.custom_minimum_size.y = touch
	continue_button.add_theme_font_size_override("font_size", font)
	for button: Button in _choice_buttons:
		button.custom_minimum_size.y = touch
		button.add_theme_font_size_override("font_size", font)
	for label: Label in [meta_label, prompt_label, consequence_label, honesty_label, _fire_caption]:
		label.add_theme_font_size_override("font_size", font)
	title_label.add_theme_font_size_override("font_size", maxi(26, ceili(17.0 / scale)))


func apply_event(payload: Dictionary) -> void:
	_apply_event(payload, false)


func _apply_event(payload: Dictionary, from_host: bool) -> void:
	if not from_host:
		_event_bunker_id = ""
		_event_session_epoch = ""
		_event_identity_changed = false
	_checking_host = false
	_loaded_from_sidecar = from_host
	_chose = false
	_sidecar_choice_posted = false
	_kernel_post_pending = false
	_last_applied_to_kernel = false
	_last_choice = {}
	_offline_fire_resolved = false
	_event = _normalize_event(payload)
	prompt_label.show()
	meta_label.show()
	content_scroll.scroll_vertical = 0
	var is_fire := str(_event.get("eventId", "")) == "event.room-fire"
	_fire_illustration.visible = is_fire
	var fire_device := str(_event.get("deviceId", ""))
	_set_fire_art(_encounter_texture(FIRE_ART) if is_fire and fire_device == "device.generator" else null)
	if is_fire:
		prompt_label.hide()
	_refresh_copy()
	_rebuild_choices()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play") and not _event.get("choices", []).is_empty():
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
		continue_button.visible = is_fire or OS.has_feature("android")
		continue_button.disabled = not continue_button.visible
		continue_button.text = "Back to bunker" if continue_button.visible else CONTINUE_LABEL
	if honesty_label:
		honesty_label.visible = _loaded_from_sidecar or not OS.has_feature("android")
		if _loaded_from_sidecar:
			honesty_label.text = "Awaiting bunker decision"
		else:
			honesty_label.text = "Local incident · no host confirmation"


func _normalize_event(payload: Dictionary) -> Dictionary:
	var source: Dictionary = payload
	if source.is_empty():
		source = _load_stub_or_embedded()
	var out: Dictionary = {
		"occurrenceId": str(source.get("occurrenceId", "")),
		"eventId": str(source.get("eventId", source.get("id", "event.unknown"))),
		"deviceId": str(source.get("deviceId", "")),
		"roomId": str(source.get("roomId", "")),
		"title": str(source.get("title", "Incident")),
		"prompt": str(source.get("prompt", "")),
		"severity": str(source.get("severity", "moderate")),
		"polarity": str(source.get("polarity", "negative")),
		"appliedToKernel": false,
		"arrival": source.get("arrival", {}),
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
	var fire_or_wear: Dictionary = Last100RunState.pending_fire_or_wear_incident(not OS.has_feature("android"))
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
		var severity := str(_event.get("severity", "moderate")).to_upper()
		var fire := str(_event.get("eventId", "")) == "event.room-fire"
		meta_label.text = "%s · ACTIVE FIRE" % severity if fire else severity
		meta_label.add_theme_color_override("font_color", Color("#f0a07c") if fire else Color("#abb9b8"))
	if prompt_label:
		prompt_label.text = str(_event.get("prompt", ""))
		var arrival: Variant = _event.get("arrival")
		if _loaded_from_sidecar and arrival is Dictionary and not arrival.is_empty():
			var lines := PackedStringArray()
			lines.append("Bunker: %d / %d residents · arrivals: %d" % [
				int(arrival.get("living", 0)), int(arrival.get("capacity", 0)),
				(arrival.get("members", []) as Array).size(),
			])
			lines.append("Admitting them increases daily consumption by %d food and %d water." % [
				int(arrival.get("upkeepDelta", {}).get("food", 0)),
				int(arrival.get("upkeepDelta", {}).get("water", 0)),
			])
			for member in arrival.get("members", []):
				if not member is Dictionary:
					continue
				var quotes := PackedStringArray()
				for sentence in member.get("interviewSentences", []):
					if sentence is Dictionary:
						quotes.append(str(sentence.get("text", "")))
				lines.append("Traveler: %s" % " ".join(quotes))
			prompt_label.text += "\n\n" + "\n".join(lines)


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
		button.custom_minimum_size = Vector2(72, 72)
		button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		var label: String = str(choice.get("label", "Choose"))
		var hint := _choice_hint(choice, OS.has_feature("android"))
		var blocker := Last100RunState.device_choice_block_reason(choice.get("immediateTags", []), str(_event.get("deviceId", "")))
		var arrival: Variant = _event.get("arrival")
		if _loaded_from_sidecar and str(choice.get("id", "")) == "admit" and arrival is Dictionary and arrival.get("canAdmit") == false:
			blocker = "Not enough room for all three travelers."
		if _loaded_from_sidecar and str(choice.get("id", "")) == "quarantine" and arrival is Dictionary and not arrival.is_empty():
			hint = "Costs 1 medicine · arrives after 2 days. Available: %s." % (str(_host_medicine) if _host_medicine >= 0 else "checking")
			if _host_medicine < 1:
				blocker = "Need 1 medicine." if _host_medicine == 0 else "Checking medicine."
			if blocker != "":
				hint = blocker + " " + hint
		if blocker != "":
			button.disabled = true
		button.text = label if hint == "" else "%s\n%s" % [label, hint]
		button.tooltip_text = (
			HONESTY_TIP if hint == ""
			else "%s — desktop event-choose appliedToKernel true when sidecar is up" % hint
		)
		button.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var choice_id: String = str(choice.get("id", "choice-%s" % i))
		_style_choice(button)
		if choice_id == "extinguish-item" and blocker.is_empty():
			_style_extinguisher(button)
		button.set_meta("incident_choice_id", choice_id)
		button.pressed.connect(_on_choice_pressed.bind(choice_id))
		Last100PresentationJuice.attach_press_scale(button)
		choice_column.add_child(button)
		_choice_buttons.append(button)
	_fit_incident()


func _panel_style(fill: Color, border: Color, width: int = 1) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.bg_color = fill
	box.border_color = border
	box.set_border_width_all(width)
	box.set_corner_radius_all(4)
	box.content_margin_left = 14.0
	box.content_margin_right = 14.0
	box.content_margin_top = 6.0
	box.content_margin_bottom = 6.0
	return box


func _style_incident_panel() -> void:
	var panel := $Center/Panel as PanelContainer
	panel.add_theme_stylebox_override("panel", _panel_style(Color("#171e21"), Color("#3d4949")))
	title_label.add_theme_color_override("font_color", Color("#f6efe0"))
	prompt_label.add_theme_color_override("font_color", Color("#f4f1e7"))
	consequence_label.add_theme_color_override("font_color", Color("#ffe3a2"))
	_style_choice(continue_button)

	var frame := PanelContainer.new()
	frame.name = "FireIllustration"
	frame.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	frame.add_theme_stylebox_override("panel", _panel_style(Color("#241e1a"), Color("#694b3b")))
	var body := $Center/Panel/Margin/Column/IncidentBody
	body.add_child(frame)
	body.move_child(frame, 0)
	_fire_illustration = frame

	var plate := VBoxContainer.new()
	frame.add_child(plate)
	var picture := Control.new()
	picture.size_flags_vertical = Control.SIZE_EXPAND_FILL
	picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
	picture.clip_contents = true
	plate.add_child(picture)
	_fire_schematic = STATION_SCHEMATIC.new()
	_fire_schematic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	picture.add_child(_fire_schematic)
	_fire_schematic.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	_fire_backdrop = TextureRect.new()
	_fire_backdrop.name = "FireBackdrop"
	_fire_backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_fire_backdrop.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_fire_backdrop.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	picture.add_child(_fire_backdrop)
	_fire_backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	_fire_symbol = TextureRect.new()
	_fire_symbol.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_fire_symbol.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_fire_symbol.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_fire_symbol.modulate = Color("#ffa250")
	var fire_mat := CanvasItemMaterial.new()
	fire_mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	_fire_symbol.material = fire_mat
	_fire_symbol.texture = _encounter_texture("res://assets/effects/fire_01.png")
	picture.add_child(_fire_symbol)
	_fire_symbol.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	_fire_caption = Label.new()
	_fire_caption.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_fire_caption.add_theme_color_override("font_color", Color("#ffcea1"))
	plate.add_child(_fire_caption)
	frame.hide()


func _update_fire_illustration(device: String) -> void:
	var station := ""
	var impact := ""
	match device:
		"device.generator":
			station = "power"
			impact = "Generator cannot run."
		"device.water-pumps":
			station = "water"
			impact = "Water treatment is stopped."
		"device.vent-heater":
			station = "air"
			impact = "Ventilation is stopped."
	var room := str(_event.get("roomId", "")).trim_prefix("room.").replace("-", " ").capitalize()
	_fire_caption.text = room + "\n" if not room.is_empty() else ""
	_fire_caption.text += "Smoke spreads while the fire burns." if impact.is_empty() else impact + "\nSmoke spreads while the fire burns."
	_fire_schematic.set("station", station)
	_fire_schematic.visible = not station.is_empty() and not _fire_backdrop.visible
	_fire_symbol.visible = not _fire_backdrop.visible
	_fire_symbol.anchor_left = 0.62 if _fire_schematic.visible else 0.20
	_fire_symbol.anchor_top = 0.37 if _fire_schematic.visible else 0.20
	_fire_symbol.anchor_right = 0.90 if _fire_schematic.visible else 0.80
	_fire_symbol.anchor_bottom = 0.88 if _fire_schematic.visible else 0.80


func _encounter_texture(path: String) -> Texture2D:
	if not ResourceLoader.exists(path):
		return null
	return load(path) as Texture2D


func _set_fire_art(texture: Texture2D) -> void:
	var show_art := texture != null and str(_event.get("eventId", "")) == "event.room-fire" and str(_event.get("deviceId", "")) == "device.generator"
	_fire_backdrop.texture = texture if show_art else null
	_fire_backdrop.visible = show_art
	_update_fire_illustration(str(_event.get("deviceId", "")))


func _style_choice(button: Button) -> void:
	button.add_theme_stylebox_override("normal", _panel_style(Color("293237"), Color("718079")))
	button.add_theme_stylebox_override("hover", _panel_style(Color("35433e"), Color("e0bd72"), 2))
	button.add_theme_stylebox_override("pressed", _panel_style(Color("4c4a31"), Color("ffcf6d"), 2))
	button.add_theme_stylebox_override("focus", _panel_style(Color(0, 0, 0, 0), Color("ffdc90"), 2))
	button.add_theme_stylebox_override("disabled", _panel_style(Color("25292a"), Color("515654")))
	button.add_theme_color_override("font_color", Color("f4f2e9"))
	button.add_theme_color_override("font_disabled_color", Color("a7aaa4"))

func _style_extinguisher(button: Button) -> void:
	button.add_theme_stylebox_override("normal", _panel_style(Color("#d8a552"), Color("#e6bc73")))
	button.add_theme_stylebox_override("hover", _panel_style(Color("#edbe70"), Color("#ffe1a0"), 2))
	button.add_theme_stylebox_override("pressed", _panel_style(Color("#c08d46"), Color("#e6bc73"), 2))
	for state in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(state, Color("#181c1d"))


func _highlight_choice(choice_id: String) -> void:
	for button in _choice_buttons:
		if str(button.get_meta("incident_choice_id", "")) == choice_id:
			button.set_meta("incident_selected", true)
			button.add_theme_stylebox_override("disabled", _panel_style(Color("4b3b22"), Color("ffd17c"), 2))
			button.add_theme_color_override("font_disabled_color", Color("fff3d4"))


func _clear_choice_highlight() -> void:
	for button in _choice_buttons:
		button.set_meta("incident_selected", false)
		_style_choice(button)


func _choice_hint(choice: Dictionary, android: bool) -> String:
	var blocker := Last100RunState.device_choice_block_reason(choice.get("immediateTags", []), str(_event.get("deviceId", "")))
	if str(choice.get("id", "")) == "extinguish-item":
		var cost := "Spend 1 extinguisher. Clears the fire."
		return cost if blocker.is_empty() else blocker + " " + cost
	if android and not _loaded_from_sidecar:
		var effects := _string_array(choice.get("immediateTags", []))
		if not effects.has("spare-parts-spend"):
			return blocker if blocker != "" else str(choice.get("hint", ""))
		var power := int(Last100RunState.get_survival_chips().get("power", 0))
		var effect := ""
		if str(_event.get("eventId", "")) == "event.room-fire" and effects.has("fire-extinguished"):
			effect = "Clears the fire."
		elif str(_event.get("eventId", "")) == "event.device-wear" and effects.has("device-serviced"):
			effect = "Restores condition to 100%."
		if not effect.is_empty():
			var cost := "Spend 1 spare-part and %d power. %s" % [clampi(power, 0, 1), effect]
			return "%s\n%s" % [blocker, cost] if blocker != "" else cost
	return blocker if blocker != "" else str(choice.get("hint", ""))


func _on_choice_pressed(choice_id: String) -> void:
	if _chose:
		return
	var choice: Dictionary = _find_choice(choice_id)
	if choice.is_empty():
		return
	var arrival: Variant = _event.get("arrival")
	if _has_bound_host_event():
		if not _sidecar.connected:
			return
		if _has_host_arrival() and ((choice_id == "admit" and arrival.get("canAdmit") != true) or (choice_id == "quarantine" and _host_medicine < 1)):
			return
		_chose = true
		_last_choice = choice
		_sidecar_choice_posted = true
		_kernel_post_pending = true
		_set_choices_enabled(false)
		_highlight_choice(choice_id)
		_compact_choices(choice_id)
		consequence_label.visible = true
		consequence_label.text = "Waiting for bunker confirmation…"
		continue_button.visible = true
		continue_button.disabled = true
		_focus_consequence()
		var payload := {"choiceId": choice_id}
		var occurrence := str(_event.get("occurrenceId", ""))
		if occurrence != "":
			payload["occurrenceId"] = occurrence
		else:
			payload["eventId"] = str(_event.get("eventId", ""))
		if _event_bunker_id != "":
			payload["expectedBunkerId"] = _event_bunker_id
		if _event_session_epoch != "":
			payload["expectedSessionEpoch"] = _event_session_epoch
		_sidecar.post_command("event-choose", payload)
		return
	# Only a real local fire reduction earns a quiet post-incident remark.
	var fire_before := Last100RoomDevices.list_burning(Last100RunState.room_devices).size()
	# Presentation run bag only — local tags never write the kernel.
	var tags := _string_array(choice.get("immediateTags", []))
	var device_id := str(_event.get("deviceId", ""))
	if not Last100RunState.apply_event_tags(
		tags, str(_event.get("eventId", "")), device_id
	):
		_rebuild_choices()
		if Last100RunState.device_choice_block_reason(tags, device_id).is_empty():
			consequence_label.text = "The choice couldn't be saved. Try again."
			consequence_label.show()
			_focus_consequence()
		return
	_offline_fire_resolved = (
		str(_event.get("eventId", "")) == "event.room-fire"
		and not _loaded_from_sidecar
		and (_sidecar == null or not _sidecar.connected)
		and _string_array(choice.get("immediateTags", [])).has("fire-extinguished")
		and Last100RoomDevices.list_burning(Last100RunState.room_devices).size() < fire_before
	)
	_chose = true
	_last_choice = choice
	_last_applied_to_kernel = false
	_set_choices_enabled(false)
	_highlight_choice(choice_id)
	_compact_choices(choice_id)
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
		_focus_consequence()
	if continue_button:
		continue_button.visible = true
		continue_button.disabled = false
		continue_button.text = CONTINUE_LABEL
	if honesty_label and _kernel_post_pending:
		honesty_label.text = "Waiting for bunker confirmation…"


func _compact_choices(choice_id: String) -> void:
	for button: Button in _choice_buttons:
		button.visible = str(button.get_meta("incident_choice_id", "")) == choice_id
	# Once a decision is made, the selected choice and result take priority.
	prompt_label.hide()
	meta_label.hide()
	if _fire_illustration:
		_fire_illustration.hide()


func _focus_consequence() -> void:
	if content_scroll and consequence_label:
		content_scroll.call_deferred("ensure_control_visible", consequence_label)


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
			audio.call("set_fire_alarm", Last100RunState.has_room_fire())
		if audio and audio.has_method("play"):
			audio.call("play", "ui.confirm")
		var message := "FIRE OUT"
		if _offline_fire_resolved and Last100RunState.has_room_fire():
			message = "FIRE OUT · OTHERS REMAIN"
		Last100PresentationJuice.spawn_floating_label(self, message, Last100ThemeTokens.FEEDBACK_OK)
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


func _is_host_rival_radio() -> bool:
	return _loaded_from_sidecar and _event.get("eventId") == "event.rival-radio"


func _rival_radio_summary(choice: Dictionary) -> String:
	if not _last_applied_to_kernel:
		return "Waiting for bunker confirmation…" if _kernel_post_pending else "The bunker did not confirm the radio decision."
	var lines: PackedStringArray = ["Chose: %s" % str(choice.get("label", "Radio decision"))]
	var follow_up := ""
	match choice.get("id"):
		"open-trade":
			lines.append("Contact established. Your transmission makes the bunker easier to detect.")
			follow_up = "The trading window opens. They may learn more about your strength."
		"non-aggression":
			lines.append("You offered a non-aggression pact.")
			follow_up = "The pact is due for a follow-up."
		"go-silent":
			lines.append("The bunker stays off the air.")
			follow_up = "The rival may still triangulate your position."
	var delayed: Array = choice.get("delayed", [])
	if not follow_up.is_empty() and not delayed.is_empty():
		var days := int(delayed[0].get("afterDays", 0))
		if days > 0:
			lines.append("In %d day%s: %s" % [days, "s" if days != 1 else "", follow_up])
	return "\n".join(lines)


func _consequence_summary(choice: Dictionary) -> String:
	if _is_host_rival_radio():
		return _rival_radio_summary(choice)
	var immediate: Array = _string_array(choice.get("immediateTags", []))
	var local := not _loaded_from_sidecar and not _sidecar_choice_posted and not _kernel_post_pending
	var event_id := str(_event.get("eventId", ""))
	if local and event_id == "event.room-fire":
		if immediate.has("fire-extinguished"):
			if not _offline_fire_resolved:
				return "No active fire to put out."
			var remaining := Last100RoomDevices.list_burning(Last100RunState.room_devices).size()
			var lines: PackedStringArray = ["This fire is out."]
			if remaining > 0:
				lines.append("%d %s remain%s. Clear the other fires via Incident." % [remaining, "fire" if remaining == 1 else "fires", "s" if remaining == 1 else ""])
			else:
				lines.append("All fires are out.")
			if immediate.has("extinguisher-spend"):
				lines.append("Used one fire extinguisher.")
			elif immediate.has("spare-parts-spend"):
				var power_spent := maxi(0, -int(Last100RunState.last_chip_deltas.get("power", 0)))
				lines.append("Used one spare part and %d power to make foam." % power_spent)
			var target := str(_event.get("deviceId", ""))
			var devices: Dictionary = Last100RunState.room_devices.get("devices", {})
			var device: Dictionary = devices.get(target, {})
			if not device.is_empty():
				lines.append("Condition %d%%." % roundi(float(device.get("maintenance", 0))))
				for worn: Dictionary in Last100RoomDevices.list_failing(Last100RunState.room_devices):
					if worn.get("id") == target:
						var next := "Then service this worn equipment." if remaining > 0 else "Open Incident again to service this worn equipment."
						lines.append(next)
						break
			lines.append(_fire_crew_remark())
			return "\n".join(lines)
		if immediate.has("fire-ignored"):
			return "Bay sealed — the fire still burns. Crew morale drops and the smoke draws attention."
	if local and event_id == "event.device-wear" and immediate.has("device-serviced"):
		var power_spent := maxi(0, -int(Last100RunState.last_chip_deltas.get("power", 0)))
		return "Serviced. Condition restored to 100%%.\nUsed one spare part and %d power." % power_spent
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
	if _offline_fire_resolved:
		lines.append(_fire_crew_remark())
	return "\n".join(lines)


func _fire_crew_remark() -> String:
	var crew := Last100RunState.get_crew_roster()
	var speaker: Dictionary = {}
	for row in crew:
		if row is Dictionary:
			if speaker.is_empty():
				speaker = row
			if str(row.get("roleTag", "")) == "repair":
				speaker = row
				break
	var name := str(speaker.get("displayName", "Crew")).strip_edges()
	if name.is_empty():
		name = "Crew"
	if str(speaker.get("roleTag", "")) == "repair":
		return "%s: The equipment has been reminded of the temperature policy." % name
	return "%s: Let's put 'less smoke' on tomorrow's schedule." % name


func _set_choices_enabled(enabled: bool) -> void:
	for button in _choice_buttons:
		if button:
			button.disabled = not enabled


func _has_host_arrival() -> bool:
	var arrival: Variant = _event.get("arrival")
	return _loaded_from_sidecar and arrival is Dictionary and not arrival.is_empty()


func _has_bound_host_event() -> bool:
	return _has_host_arrival() or _is_host_rival_radio()


func _matches_rival_radio_reply(command: Dictionary, detail: Dictionary) -> bool:
	var resolved: Variant = detail.get("resolved")
	var occurrence: String = str(_event.get("occurrenceId", ""))
	return command.get("ok") == true and detail.get("choiceId") == _last_choice.get("id") \
		and resolved is Dictionary and resolved.get("eventId") == _event.get("eventId") \
		and (occurrence.is_empty() or resolved.get("occurrenceId") == occurrence)


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if _event_identity_changed:
		return
	if _has_bound_host_event():
		var incoming: Variant = snapshot.get("bunkerId")
		var incoming_epoch: Variant = snapshot.get("sessionEpoch")
		var bunker_id: String = incoming if incoming is String else ""
		var epoch: String = incoming_epoch if incoming_epoch is String else ""
		if bunker_id != _event_bunker_id or epoch != _event_session_epoch:
			_lock_changed_host_event()
			return
	var materials: Variant = snapshot.get("materials")
	if materials is Dictionary:
		_host_medicine = int(materials.get("medicine", 0))
	if _kernel_post_pending:
		var cmd_raw: Variant = snapshot.get("command", {})
		if cmd_raw is Dictionary:
			var cmd: Dictionary = cmd_raw as Dictionary
			var cmd_type: String = str(cmd.get("type", ""))
			if cmd_type == "event-choose" or cmd_type == "event_choose":
				var detail_raw: Variant = cmd.get("detail", {})
				var detail: Dictionary = detail_raw if detail_raw is Dictionary else {}
				if _is_host_rival_radio() and not _matches_rival_radio_reply(cmd, detail):
					return
				_kernel_post_pending = false
				continue_button.visible = true
				continue_button.disabled = false
				if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
					_last_applied_to_kernel = true
					if honesty_label:
						honesty_label.text = "Bunker decision confirmed"
					var arrival_result: Variant = detail.get("arrival")
					if arrival_result is Dictionary:
						consequence_label.visible = true
						consequence_label.text = "%s · Residents %d → %d. Daily consumption: +%d food, +%d water." % [
							"Travelers admitted" if arrival_result.get("decision") == "admitted" else "Travelers turned away",
							int(arrival_result.get("livingBefore", 0)), int(arrival_result.get("livingAfter", 0)),
							int(arrival_result.get("upkeepDelta", {}).get("food", 0)),
							int(arrival_result.get("upkeepDelta", {}).get("water", 0)),
						]
						_focus_consequence()
						return
					if _has_host_arrival():
						consequence_label.text = "Quarantine started · 1 medicine spent. Results in 2 days." if _last_choice.get("id") == "quarantine" else "Decision confirmed by the bunker."
						_focus_consequence()
						return
					if consequence_label and not _last_choice.is_empty():
						consequence_label.visible = true
						consequence_label.text = _consequence_summary(_last_choice)
				else:
					_clear_choice_highlight()
					consequence_label.text = "The bunker did not confirm the decision. Reopen this incident to check."
					if honesty_label:
						honesty_label.text = "Bunker did not confirm the decision"
				_focus_consequence()
				return
	if _chose:
		return
	if not snapshot.has("pendingEvent"):
		return
	var pending: Variant = snapshot.get("pendingEvent", null)
	if pending is Dictionary and not (pending as Dictionary).is_empty():
		var row: Dictionary = pending as Dictionary
		if str(row.get("eventId", "")).strip_edges() != "":
			var raw_id: Variant = snapshot.get("bunkerId")
			_event_bunker_id = raw_id if raw_id is String else ""
			var raw_epoch: Variant = snapshot.get("sessionEpoch")
			_event_session_epoch = raw_epoch if raw_epoch is String else ""
			_event_identity_changed = false
			_apply_event(row, true)
			return
	_show_host_incident_status("No active incident", "The bunker has no incident to resolve right now.")


func _lock_changed_host_event() -> void:
	_event_identity_changed = true
	_kernel_post_pending = false
	_last_applied_to_kernel = false
	_chose = true
	_set_choices_enabled(false)
	_clear_choice_highlight()
	consequence_label.visible = true
	consequence_label.text = "Bunker changed or session changed. Decision unconfirmed. Return and reopen."
	continue_button.visible = true
	continue_button.disabled = false
	if honesty_label:
		honesty_label.text = "Bunker decision unconfirmed"
	_focus_consequence()


func _show_host_incident_status(title: String, description: String) -> void:
	apply_event({"eventId": "host.incident-status", "title": title, "prompt": description})
	meta_label.hide()
	honesty_label.hide()
	continue_button.show()
	continue_button.disabled = false
	continue_button.text = "Back to bunker"


func _on_sidecar_unavailable(_message: String) -> void:
	if _checking_host:
		if _host_required:
			_show_host_incident_status("Bunker unavailable", "Reconnect to check current incidents.")
		else:
			apply_event({})
	if _kernel_post_pending and _has_bound_host_event():
		_clear_choice_highlight()
		consequence_label.text = "The bunker did not confirm the decision. Reopen this incident to check."
		continue_button.disabled = false
		if honesty_label:
			honesty_label.text = "Bunker decision unconfirmed"
		_focus_consequence()
	_kernel_post_pending = false


func _on_command_failed(message: String) -> void:
	# Local consequence summary already shown; keep Continue enabled.
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	_last_applied_to_kernel = false
	_clear_choice_highlight()
	if _has_bound_host_event():
		if message.contains("[session-epoch-mismatch]") or message.contains("[event-bunker-mismatch]"):
			_lock_changed_host_event()
			return
		consequence_label.text = _rival_radio_summary(_last_choice) if _is_host_rival_radio() else "The bunker did not confirm the decision. Reopen this incident to check."
		continue_button.disabled = false
		if honesty_label:
			honesty_label.text = "Bunker decision unconfirmed"
		_focus_consequence()
		return
	if honesty_label:
		honesty_label.text = "Bunker did not confirm the decision"
	if consequence_label and not _last_choice.is_empty():
		consequence_label.text = _consequence_summary(_last_choice) + "\nSidecar event-choose failed: %s" % message
		_focus_consequence()


func _on_continue_pressed() -> void:
	Last100PresentationJuice.change_scene(BUNKER_SCENE)
