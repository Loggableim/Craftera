extends Control
## godot-presentation Pipe Patch demo loop.
## Scores offline with Last100PipePatchRules.
## Desktop: posts minigame-reward to the Node sidecar so host pipe-patch tiers
## produce into the live kernel (appliedToKernel true). Android is a read-only drill.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have posted kernel grants via sidecar."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const COLOR_CONNECTED := Last100ThemeTokens.FEEDBACK_OK
const COLOR_REMAINING := Color(1, 1, 1, 1)
const COLOR_WRONG := Color(0.7, 0.45, 0.4, 1)

@onready var workbench := $Workbench

@onready var status_label: Label = $Margin/Column/Status
@onready var reward_label: Label = $Margin/Column/Reward
@onready var link_column: VBoxContainer = $Margin/Column/LinkScroll/LinkColumn
@onready var finish_button: Button = $Margin/Column/ActionRow/FinishButton
@onready var close_button: Button = $Margin/Column/ActionRow/CloseBar/CloseButton
@onready var flash_rect: ColorRect = $FeedbackFlash

var _mobile_copy := OS.has_feature("android")
var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _link_buttons: Array[Button] = []
var _last_flash: String = "neutral"
var _last_outcome_line: String = ""
var _last_result: Dictionary = {}
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false
var _reward_binding: Dictionary = {}
var _reward_initial_pending := false
static var _run_seq := 0


static func _resolve_run_seed() -> String:
	var env_seed := OS.get_environment("LAST100_MINIGAME_SEED").strip_edges()
	if env_seed != "":
		return env_seed
	if DisplayServer.get_name() == "headless":
		return DEFAULT_SEED
	_run_seq += 1
	return "%d-%d" % [Time.get_ticks_usec() % 100000, _run_seq]


func _ready() -> void:
	var column := $Margin/Column
	column.move_child(reward_label, $Margin/Column/ActionRow.get_index())
	_seed = _resolve_run_seed()
	_state = Last100PipePatchRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_ensure_touch_targets()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "PipeSidecarClient"
	_reward_initial_pending = not _mobile_copy and _sidecar._is_desktop()
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	add_child(_sidecar)
	$Margin/Column/Mission.text = "Join the inlet to the outlet. ★ marks a suggested link."
	if reward_label:
		reward_label.text = "Complete the route for +15% Water & Vent maintenance, +1 spare part, and +2 water. Incomplete runs leave bunker systems unchanged." if _mobile_copy else "A completed route can earn spare parts and metal."
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_build_link_buttons()
	resized.connect(_layout_pipe)
	if not get_window().size_changed.is_connected(_layout_pipe):
		get_window().size_changed.connect(_layout_pipe)
	_layout_pipe()
	if _reward_initial_pending:
		_set_play_enabled(false)
	_refresh()


func _layout_pipe() -> void:
	var logical_height := get_viewport().get_visible_rect().size.y
	var physical_height := float(get_window().size.y)
	var scale := physical_height / logical_height if logical_height > 0.0 and physical_height >= 100.0 else 1.0
	var touch := maxf(48.0, ceil(48.0 / scale))
	var font := maxi(18, int(ceil(13.0 / scale)))
	for button: Button in [finish_button, close_button] + _link_buttons:
		button.custom_minimum_size.y = touch
		button.custom_minimum_size.x = maxf(240.0, touch) if _link_buttons.has(button) else touch
		button.add_theme_font_size_override("font_size", font)
	for label: Label in [$Margin/Column/Title, $Margin/Column/Mission, status_label, reward_label]:
		label.add_theme_font_size_override("font_size", font)
	var scroll := $Margin/Column/LinkScroll as ScrollContainer
	scroll.custom_minimum_size.y = maxf(56.0, touch + 8.0)


func _disable_auto_translate() -> void:
	for node in [status_label, reward_label, finish_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if finish_button:
		finish_button.text = "Finish round"
		finish_button.tooltip_text = "End the repair now." if _mobile_copy else "Finish with the links already joined."
	if close_button:
		close_button.text = "Return to bunker" if _mobile_copy else CLOSE_LABEL
		close_button.tooltip_text = "Return to the bunker." if _mobile_copy else CLOSE_TIP


func _ensure_touch_targets() -> void:
	var min_size: Vector2 = Last100ThemeTokens.TOUCH_MIN_SIZE
	for button in [finish_button, close_button]:
		if button == null:
			continue
		button.custom_minimum_size = Vector2(
			maxi(int(button.custom_minimum_size.x), int(min_size.x)),
			maxi(int(button.custom_minimum_size.y), int(min_size.y))
		)


func _build_link_buttons() -> void:
	_link_buttons.clear()
	if link_column == null:
		return
	for child in link_column.get_children():
		child.queue_free()
	var candidates: Array = Last100PipePatchRules.candidate_links(_state)
	for i in range(candidates.size()):
		var row_raw: Variant = candidates[i]
		if typeof(row_raw) != TYPE_DICTIONARY:
			continue
		var row: Dictionary = row_raw
		var from_node: String = str(row.get("from", "?"))
		var to_node: String = str(row.get("to", "?"))
		var key: String = _link_key(from_node, to_node)
		var button := Button.new()
		button.custom_minimum_size = Vector2(240, 48)
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		button.set_meta("link_key", key)
		button.set_meta("from_node", from_node)
		button.set_meta("to_node", to_node)
		button.text = "Connect %s — %s" % [from_node, to_node]
		button.tooltip_text = "Try this connection. It uses one attempt."
		var captured_from := from_node
		var captured_to := to_node
		button.pressed.connect(func() -> void:
			_on_connect_pressed(captured_from, captured_to)
		)
		link_column.add_child(button)
		_link_buttons.append(button)


func _on_connect_pressed(from_node: String, to_node: String) -> void:
	if _finished or _reward_initial_pending:
		return
	var before_connected: int = _connected_count()
	_state = Last100PipePatchRules.apply_input(_state, {
		"type": "connect",
		"from": from_node,
		"to": to_node,
	})
	var after_connected: int = _connected_count()
	if after_connected > before_connected:
		_last_flash = "ok"
		_last_outcome_line = "CONNECTED %s — %s" % [from_node, to_node]
	else:
		_last_flash = "bad"
		_last_outcome_line = "WRONG %s — %s" % [from_node, to_node]
	_play_flash(_last_flash)
	_sync_link_button_states()
	var attempts: int = int(_state.get("attempts", 0))
	var limit: int = int(_state.get("timeLimit", 6))
	var links_total: int = _links_total()
	if attempts >= limit or after_connected >= links_total:
		_finish_round()
	else:
		_refresh()


func _on_finish_pressed() -> void:
	if _finished or _reward_initial_pending:
		return
	_finish_round()


func _on_close_pressed() -> void:
	Last100PresentationJuice.change_scene(SCENE_BUNKER)


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100PipePatchRules.finish(_state)
	_last_result = result.duplicate(true)
	if not _mobile_copy:
		Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	var success: bool = bool(_last_result.get("success", false))
	if _mobile_copy:
		if success:
			_apply_mobile_pipe_reward()
			if reward_label:
				reward_label.text = "Pipe connected! Water & Vent maintenance +15% · +1 spare part · +2 water."
		elif reward_label:
			reward_label.text = "Bunker supplies and systems stayed unchanged."
	elif reward_label:
		reward_label.text = "No bunker delivery confirmed."
	if reward_label:
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score > 0 else COLOR_BAD)
	_set_play_enabled(false)
	_sync_link_button_states()
	_try_post_kernel_reward(result)
	_refresh()


func _apply_mobile_pipe_reward() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.ensure_room_devices()
	var devices_raw: Variant = Last100RunState.room_devices.get("devices", {})
	var devices: Dictionary = devices_raw if devices_raw is Dictionary else {}
	for device_id in ["device.water-pumps", "device.vent-heater"]:
		if devices.has(device_id) and devices[device_id] is Dictionary:
			var device: Dictionary = devices[device_id]
			if not bool(device.get("onFire", false)):
				device["maintenance"] = clampf(float(device.get("maintenance", 100.0)) + 15.0, 0.0, 100.0)
				var entry := Last100RoomDevices._catalog_entry(device_id)
				if not entry.is_empty():
					Last100RoomDevices._recompute_fire_risk(device, entry)
	Last100RunState.add_material("spare-parts", 1)
	Last100RunState.bump_survival_chip("water", 2)
	Last100RunState.save()


func _try_post_kernel_reward(result: Dictionary) -> void:
	## Desktop vertical slice: score → sidecar minigame-reward → kernel produce.
	if _mobile_copy or _sidecar == null or not _sidecar.is_desktop():
		return
	var host_id: String = Last100ScavengeDemoState.host_minigame_id_for(
		str(result.get("gameId", "pipe-patch"))
	)
	if host_id == "":
		return
	if _reward_binding.get("valid") != true:
		if reward_label:
			reward_label.text = "Bunker delivery unconfirmed."
		return
	_kernel_post_pending = true
	if reward_label:
		reward_label.text = "Waiting for bunker delivery confirmation…"
	if not _sidecar.apply_minigame_reward(host_id, int(result.get("score", 0)), _reward_binding):
		_kernel_post_pending = false
		if reward_label:
			reward_label.text = "Bunker delivery unconfirmed."


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if _reward_initial_pending:
		_reward_binding = _sidecar.reward_binding(snapshot)
		_reward_initial_pending = false
		_set_play_enabled(true)
		_sync_link_button_states()
		return
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	var score := int(_last_result.get("score", 0))
	var host_id := Last100ScavengeDemoState.HOST_PIPE_ID
	var confirmed := _sidecar.reward_confirmed(snapshot, _reward_binding, host_id, score)
	var command: Variant = snapshot.get("command")
	var detail: Variant = command.get("detail") if command is Dictionary else null
	var rewards: Dictionary = detail.get("rewards", {}) if detail is Dictionary and detail.get("rewards") is Dictionary else {}
	if confirmed:
		Last100ScavengeDemoState.mark_kernel_applied(host_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = workbench.delivery_summary(rewards, confirmed)
		reward_label.add_theme_color_override("font_color", COLOR_OK if score > 0 else COLOR_BAD)
	_refresh()


func _on_sidecar_unavailable(_message: String) -> void:
	if _reward_initial_pending:
		_reward_initial_pending = false
		_set_play_enabled(true)
		_sync_link_button_states()
	if _kernel_post_pending and reward_label:
		reward_label.text = "Bunker delivery unconfirmed."
		reward_label.add_theme_color_override("font_color", COLOR_BAD)
	_kernel_post_pending = false


func _on_sidecar_command_failed(_message: String) -> void:
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	if reward_label:
		reward_label.text = "Bunker delivery unconfirmed."
		reward_label.add_theme_color_override("font_color", COLOR_BAD)


func _sync_link_button_states() -> void:
	var attempted_raw: Variant = _state.get("attemptedKeys", [])
	var attempted: Array = attempted_raw if attempted_raw is Array else []
	var connected_raw: Variant = _state.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	var suggested_key: String = "" if (_finished or not connected.is_empty()) else _suggested_link_key()
	for button in _link_buttons:
		if button == null:
			continue
		var key: String = str(button.get_meta("link_key", ""))
		var from_node: String = str(button.get_meta("from_node", "?"))
		var to_node: String = str(button.get_meta("to_node", "?"))
		from_node = _pipe_name(from_node)
		to_node = _pipe_name(to_node)
		var was_attempted: bool = attempted.find(key) >= 0
		var was_connected: bool = connected.find(key) >= 0
		if was_connected:
			Last100PresentationJuice.mark_suggested_button(button, false, false)
			button.text = "Connected %s — %s" % [from_node, to_node]
			button.modulate = COLOR_CONNECTED
			button.tooltip_text = "Already connected. Counts toward the inlet→outlet chain."
			button.disabled = true
		elif was_attempted:
			Last100PresentationJuice.mark_suggested_button(button, false, false)
			button.text = "Wrong %s — %s" % [from_node, to_node]
			button.modulate = COLOR_WRONG
			button.tooltip_text = "Wrong link. Attempt used."
			button.disabled = true
		elif key == suggested_key:
			button.text = "→ Connect %s — %s ★" % [from_node, to_node]
			button.tooltip_text = "Suggested next connection."
			button.disabled = _finished or _reward_initial_pending
			Last100PresentationJuice.mark_suggested_button(button, true, false)
			$Margin/Column/LinkScroll.call_deferred("ensure_control_visible", button)
		else:
			button.text = "Connect %s — %s" % [from_node, to_node]
			button.tooltip_text = "Try this connection; it uses one attempt."
			button.disabled = _finished or _reward_initial_pending
			Last100PresentationJuice.mark_suggested_button(button, false, true)


func _suggested_link_key() -> String:
	var board_raw: Variant = _state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var links_raw: Variant = board.get("links", [])
	var links: Array = links_raw if links_raw is Array else []
	var connected_raw: Variant = _state.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	var attempted_raw: Variant = _state.get("attemptedKeys", [])
	var attempted: Array = attempted_raw if attempted_raw is Array else []
	for row_item in links:
		if typeof(row_item) != TYPE_DICTIONARY:
			continue
		var row: Dictionary = row_item
		var key: String = _link_key(str(row.get("from", "")), str(row.get("to", "")))
		if connected.find(key) >= 0:
			continue
		if attempted.find(key) >= 0:
			continue
		return key
	return ""


func _set_play_enabled(enabled: bool) -> void:
	for button in _link_buttons:
		if button and enabled == false:
			button.disabled = true
	if finish_button:
		finish_button.disabled = not enabled


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	_show_route()
	var connected: int = _connected_count()
	var links_total: int = _links_total()
	var attempts: int = int(_state.get("attempts", 0))
	var limit: int = int(_state.get("timeLimit", 6))
	var attempts_left: int = maxi(limit - attempts, 0)
	var wrong: int = int(_state.get("wrongAttempts", 0))
	if _finished:
		status_label.text = ("Pipe connected!" if connected >= links_total and links_total > 0 else "Repair incomplete.") + " Links joined: %d/%d · Wrong choices: %d." % [connected, links_total, wrong]
	else:
		status_label.text = "Links joined: %d/%d · Attempts left: %d" % [connected, links_total, attempts_left]
	_sync_link_button_states()


func _show_route() -> void:
	var labels: Array[String] = []
	var states: Array[String] = []
	var board: Dictionary = _state.get("board", {})
	var links: Array = board.get("links", [])
	var joined: Array = _state.get("connectedKeys", [])
	var next := "" if _finished else _suggested_link_key()
	for link: Dictionary in links:
		var origin: String = link["from"]
		var destination: String = link["to"]
		if labels.is_empty():
			labels.append(_pipe_name(origin))
		labels.append(_pipe_name(destination))
		var key := _link_key(origin, destination)
		states.append("joined" if joined.has(key) else "next" if key == next else "unset")
	workbench.show_route(labels, states)


func _connected_count() -> int:
	var connected_raw: Variant = _state.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	return connected.size()


func _links_total() -> int:
	var board_raw: Variant = _state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var links_raw: Variant = board.get("links", [])
	var links: Array = links_raw if links_raw is Array else []
	return links.size()


func _pipe_name(node: String) -> String:
	return str({"inlet": "Inlet", "outlet": "Outlet", "n0": "Pipe A", "n1": "Pipe B", "n2": "Pipe C"}.get(node, node))


func _link_key(from_node: String, to_node: String) -> String:
	if from_node < to_node:
		return from_node + "|" + to_node
	return to_node + "|" + from_node


func _play_flash(kind: String) -> void:
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, kind)


func _apply_status_color() -> void:
	if status_label == null:
		return
	if _finished:
		status_label.add_theme_color_override("font_color", COLOR_OK if _connected_count() >= _links_total() and _links_total() > 0 else COLOR_BAD)
		return
	match _last_flash:
		"ok":
			status_label.add_theme_color_override("font_color", COLOR_OK)
		"bad":
			status_label.add_theme_color_override("font_color", COLOR_BAD)
		_:
			status_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


func _write_input_log(result: Dictionary) -> void:
	var kernel_ok: bool = not _mobile_copy and Last100ScavengeDemoState.last_applied_to_kernel
	var payload: Dictionary = {
		"gameId": "pipe-patch",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": not kernel_ok,
		"appliedToKernel": kernel_ok,
		"hostMinigameId": Last100ScavengeDemoState.last_kernel_minigame_id if kernel_ok else "",
		"note": "Written by the Godot pipe-patch demo.",
		"gdscriptResult": {
			"score": result.get("score", 0),
			"rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""),
			"resultDigest": result.get("resultDigest", ""),
		},
	}
	var file: FileAccess = FileAccess.open("user://pipe_patch_input_log.json", FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
