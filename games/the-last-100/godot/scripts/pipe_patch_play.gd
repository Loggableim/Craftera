extends Control
## godot-presentation Pipe Patch demo loop.
## Scores offline with Last100PipePatchRules. Rewards are presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Does not write the kernel."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Color(0.45, 0.78, 0.45, 1)
const COLOR_BAD := Color(0.85, 0.4, 0.35, 1)
const COLOR_CONNECTED := Color(0.45, 0.78, 0.45, 1)
const COLOR_REMAINING := Color(1, 1, 1, 1)
const COLOR_WRONG := Color(0.7, 0.45, 0.4, 1)

@onready var status_label: Label = $Margin/Column/Status
@onready var reward_label: Label = $Margin/Column/Reward
@onready var link_column: VBoxContainer = $Margin/Column/LinkScroll/LinkColumn
@onready var finish_button: Button = $Margin/Column/ActionRow/FinishButton
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _link_buttons: Array[Button] = []
var _last_flash: String = "neutral"


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100PipePatchRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_disable_auto_translate()
	if reward_label:
		reward_label.text = "Connect the inlet→outlet chain in 6 attempts. Connected links stay green. Presentation rewards only — appliedToKernel false."
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	_build_link_buttons()
	_refresh()


func _disable_auto_translate() -> void:
	for node in [status_label, reward_label, finish_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if finish_button:
		finish_button.text = "Finish round"
		finish_button.tooltip_text = "Score the current pipe connections. Presentation only."
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP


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
	_last_flash = "ok" if after_connected > before_connected else "bad"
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
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(result)
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score > 0 else COLOR_BAD)
	_set_play_enabled(false)
	_sync_link_button_states()
	_refresh()


func _sync_link_button_states() -> void:
	var attempted_raw: Variant = _state.get("attemptedKeys", [])
	var attempted: Array = attempted_raw if attempted_raw is Array else []
	var connected_raw: Variant = _state.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	for button in _link_buttons:
		if button == null:
			continue
		var key: String = str(button.get_meta("link_key", ""))
		var from_node: String = str(button.get_meta("from_node", "?"))
		var to_node: String = str(button.get_meta("to_node", "?"))
		var was_attempted: bool = attempted.find(key) >= 0
		var was_connected: bool = connected.find(key) >= 0
		if was_connected:
			button.text = "Connected %s — %s" % [from_node, to_node]
			button.modulate = COLOR_CONNECTED
			button.tooltip_text = "Already connected. Counts toward the inlet→outlet chain."
			button.disabled = true
		elif was_attempted:
			button.text = "Wrong %s — %s" % [from_node, to_node]
			button.modulate = COLOR_WRONG
			button.tooltip_text = "Wrong link. Attempt used."
			button.disabled = true
		else:
			button.text = "Connect %s — %s" % [from_node, to_node]
			button.modulate = COLOR_REMAINING
			button.tooltip_text = "Remaining candidate. Presentation scoring only."
			button.disabled = _finished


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
		status_label.text = "Pipe Patch complete · connected %s/%s · wrong %s. Close returns to the bunker cutaway." % [
			str(connected),
			str(links_total),
			str(wrong),
		]
		return
	status_label.text = "Attempts %s/%s · %s left — connected %s/%s · remaining %s · wrong %s." % [
		str(attempts),
		str(limit),
		str(attempts_left),
		str(connected),
		str(links_total),
		str(remaining_links),
		str(wrong),
	]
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


func _apply_status_color() -> void:
	if status_label == null:
		return
	if _finished:
		status_label.add_theme_color_override("font_color", COLOR_OK if _connected_count() > 0 else COLOR_BAD)
		return
	match _last_flash:
		"ok":
			status_label.add_theme_color_override("font_color", COLOR_OK)
		"bad":
			status_label.add_theme_color_override("font_color", COLOR_BAD)
		_:
			status_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


func _write_input_log(result: Dictionary) -> void:
	var payload: Dictionary = {
		"gameId": "pipe-patch",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": true,
		"appliedToKernel": false,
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
