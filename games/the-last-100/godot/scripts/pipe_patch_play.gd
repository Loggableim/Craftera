extends Control
## godot-presentation Pipe Patch demo loop.
## Scores offline with Last100PipePatchRules.
## Desktop: posts minigame-reward to the Node sidecar so host pipe-patch tiers
## produce into the live kernel (appliedToKernel true). Android / sidecar-down stay local.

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

@onready var status_label: Label = $Margin/Column/Status
@onready var reward_label: Label = $Margin/Column/Reward
@onready var link_column: VBoxContainer = $Margin/Column/LinkScroll/LinkColumn
@onready var finish_button: Button = $Margin/Column/ActionRow/FinishButton
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton
@onready var flash_rect: ColorRect = $FeedbackFlash

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _link_buttons: Array[Button] = []
var _last_flash: String = "neutral"
var _last_outcome_line: String = ""
var _last_result: Dictionary = {}
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false


func _ready() -> void:
	_seed = DEFAULT_SEED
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
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("pipe-patch")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_build_link_buttons()
	_refresh()


func _disable_auto_translate() -> void:
	for node in [status_label, reward_label, finish_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if finish_button:
		finish_button.text = "Finish round"
		finish_button.tooltip_text = "Score the current pipe connections. Desktop may post host grants."
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP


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
		button.tooltip_text = "Attempt this pipe link. Presentation scoring only."
		var captured_from := from_node
		var captured_to := to_node
		button.pressed.connect(func() -> void:
			_on_connect_pressed(captured_from, captured_to)
		)
		link_column.add_child(button)
		_link_buttons.append(button)


func _on_connect_pressed(from_node: String, to_node: String) -> void:
	if _finished:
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
	if _finished:
		return
	_finish_round()


func _on_close_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_BUNKER)


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100PipePatchRules.finish(_state)
	_last_result = result.duplicate(true)
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(result)
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score > 0 else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	_set_play_enabled(false)
	_sync_link_button_states()
	_try_post_kernel_reward(result)
	_refresh()


func _try_post_kernel_reward(result: Dictionary) -> void:
	## Desktop vertical slice: score → sidecar minigame-reward → kernel produce.
	if _sidecar == null or not _sidecar.is_desktop():
		return
	var host_id: String = Last100ScavengeDemoState.host_minigame_id_for(
		str(result.get("gameId", "pipe-patch"))
	)
	if host_id == "":
		return
	_kernel_post_pending = true
	if reward_label:
		reward_label.text = (
			Last100ScavengeDemoState.reward_summary(result)
			+ " Posting host grant to desktop sidecar…"
		)
	_sidecar.apply_minigame_reward(host_id, int(result.get("score", 0)))


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if not _kernel_post_pending:
		return
	var cmd_raw: Variant = snapshot.get("command", {})
	if not (cmd_raw is Dictionary):
		return
	var cmd: Dictionary = cmd_raw as Dictionary
	var cmd_type: String = str(cmd.get("type", ""))
	if cmd_type != "minigame-reward" and cmd_type != "apply-minigame" and cmd_type != "minigame":
		return
	_kernel_post_pending = false
	var detail_raw: Variant = cmd.get("detail", {})
	var detail: Dictionary = detail_raw if detail_raw is Dictionary else {}
	var rewards_raw: Variant = detail.get("rewards", {})
	var rewards: Dictionary = rewards_raw if rewards_raw is Dictionary else {}
	var minigame_id: String = str(detail.get("minigameId", Last100ScavengeDemoState.HOST_PIPE_ID))
	var score: int = int(detail.get("score", _last_result.get("score", 0)))
	if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
		Last100ScavengeDemoState.mark_kernel_applied(minigame_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(_last_result)
		reward_label.add_theme_color_override("font_color", COLOR_OK if score > 0 else COLOR_BAD)
	_refresh()


func _on_sidecar_unavailable(_message: String) -> void:
	_kernel_post_pending = false


func _on_sidecar_command_failed(message: String) -> void:
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	if reward_label:
		reward_label.text = (
			Last100ScavengeDemoState.reward_summary(_last_result)
			+ " Sidecar grant failed: %s" % message
		)
		reward_label.add_theme_color_override("font_color", COLOR_BAD)


func _sync_link_button_states() -> void:
	var attempted_raw: Variant = _state.get("attemptedKeys", [])
	var attempted: Array = attempted_raw if attempted_raw is Array else []
	var connected_raw: Variant = _state.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	var suggested_key: String = "" if _finished else _suggested_link_key()
	for button in _link_buttons:
		if button == null:
			continue
		var key: String = str(button.get_meta("link_key", ""))
		var from_node: String = str(button.get_meta("from_node", "?"))
		var to_node: String = str(button.get_meta("to_node", "?"))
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
			button.tooltip_text = "Suggested next link on the inlet→outlet chain. Presentation scoring only."
			button.disabled = _finished
			Last100PresentationJuice.mark_suggested_button(button, true, false)
		else:
			button.text = "Connect %s — %s" % [from_node, to_node]
			button.tooltip_text = "Remaining candidate. Presentation scoring only."
			button.disabled = _finished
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
	var connected: int = _connected_count()
	var links_total: int = _links_total()
	var remaining_links: int = maxi(links_total - connected, 0)
	var attempts: int = int(_state.get("attempts", 0))
	var limit: int = int(_state.get("timeLimit", 6))
	var attempts_left: int = maxi(limit - attempts, 0)
	var wrong: int = int(_state.get("wrongAttempts", 0))
	if _finished:
		var success: bool = connected >= links_total and links_total > 0
		var done: String = "SUCCESS" if success else "INCOMPLETE"
		var kernel_note: String = (
			"appliedToKernel true — desktop sidecar."
			if Last100ScavengeDemoState.last_applied_to_kernel
			else (
				"posting host grant…"
				if _kernel_post_pending
				else "presentation only, appliedToKernel false."
			)
		)
		if _last_outcome_line != "":
			status_label.text = "%s · Pipe Patch %s · connected %s/%s · wrong %s — %s" % [
				_last_outcome_line,
				done,
				str(connected),
				str(links_total),
				str(wrong),
				kernel_note,
			]
		else:
			status_label.text = "Pipe Patch complete · connected %s/%s · wrong %s — %s" % [
				str(connected),
				str(links_total),
				str(wrong),
				kernel_note,
			]
		return
	var body: String = "Attempts %s/%s · %s left — connected %s/%s · remaining %s · wrong %s." % [
		str(attempts),
		str(limit),
		str(attempts_left),
		str(connected),
		str(links_total),
		str(remaining_links),
		str(wrong),
	]
	if _last_outcome_line != "":
		status_label.text = "%s · %s" % [_last_outcome_line, body]
	else:
		status_label.text = body
	_sync_link_button_states()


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
	var kernel_ok: bool = Last100ScavengeDemoState.last_applied_to_kernel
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
