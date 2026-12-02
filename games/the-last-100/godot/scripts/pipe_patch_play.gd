extends Control
## godot-presentation Pipe Patch demo loop.
## Scores offline with Last100PipePatchRules. Rewards are presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"

@onready var status_label: Label = $Status
@onready var reward_label: Label = $Reward
@onready var link_column: VBoxContainer = $LinkColumn
@onready var finish_button: Button = $FinishButton
@onready var close_button: Button = $CloseButton

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _link_buttons: Array[Button] = []


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100PipePatchRules.create_game(_seed)
	_finished = false
	_disable_auto_translate()
	if reward_label:
		reward_label.text = "Connect the inlet→outlet chain in 6 attempts. Presentation rewards only."
	_build_link_buttons()
	_refresh()


func _disable_auto_translate() -> void:
	for node in [status_label, reward_label, finish_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if finish_button:
		finish_button.text = "Finish round"
	if close_button:
		close_button.text = "Close — Bunker cutaway"


func _build_link_buttons() -> void:
	_link_buttons.clear()
	if link_column == null:
		return
	for child in link_column.get_children():
		child.queue_free()
	var candidates: Array = Last100PipePatchRules.candidate_links(_state)
	for i in range(candidates.size()):
		var row: Dictionary = candidates[i]
		var from_node: String = str(row.get("from", "?"))
		var to_node: String = str(row.get("to", "?"))
		var button := Button.new()
		button.custom_minimum_size = Vector2(280, 52)
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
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
	_state = Last100PipePatchRules.apply_input(_state, {
		"type": "connect",
		"from": from_node,
		"to": to_node,
	})
	_disable_attempted_buttons()
	var attempts: int = int(_state.get("attempts", 0))
	var limit: int = int(_state.get("timeLimit", 6))
	var connected_raw: Variant = _state.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	var board_raw: Variant = _state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var links_raw: Variant = board.get("links", [])
	var links: Array = links_raw if links_raw is Array else []
	if attempts >= limit or connected.size() >= links.size():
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
	_set_play_enabled(false)
	_refresh()


func _disable_attempted_buttons() -> void:
	var attempted_raw: Variant = _state.get("attemptedKeys", [])
	var attempted: Array = attempted_raw if attempted_raw is Array else []
	for button in _link_buttons:
		var text: String = button.text
		# "Connect a — b"
		var parts: PackedStringArray = text.trim_prefix("Connect ").split(" — ")
		if parts.size() != 2:
			continue
		var key_a: String = parts[0]
		var key_b: String = parts[1]
		var key: String = key_a + "|" + key_b if key_a < key_b else key_b + "|" + key_a
		if attempted.find(key) >= 0:
			button.disabled = true


func _set_play_enabled(enabled: bool) -> void:
	for button in _link_buttons:
		if button and enabled == false:
			button.disabled = true
	if finish_button:
		finish_button.disabled = not enabled


func _refresh() -> void:
	if status_label == null:
		return
	if _finished:
		status_label.text = "Pipe Patch complete. Close returns to the bunker cutaway."
		return
	var attempts: int = int(_state.get("attempts", 0))
	var limit: int = int(_state.get("timeLimit", 6))
	var connected_raw: Variant = _state.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	var board_raw: Variant = _state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var links_raw: Variant = board.get("links", [])
	var links: Array = links_raw if links_raw is Array else []
	var wrong: int = int(_state.get("wrongAttempts", 0))
	status_label.text = "Attempts %s/%s — connected %s/%s, wrong %s. Tap a link or Finish." % [
		str(attempts),
		str(limit),
		str(connected.size()),
		str(links.size()),
		str(wrong),
	]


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
