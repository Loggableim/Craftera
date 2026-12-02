extends Control
## godot-presentation Power Balance demo loop.
## Scores offline with Last100PowerBalanceRules. Rewards are presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"

@onready var status_label: Label = $Status
@onready var reward_label: Label = $Reward
@onready var down_button: Button = $DownButton
@onready var hold_button: Button = $HoldButton
@onready var up_button: Button = $UpButton
@onready var close_button: Button = $CloseButton

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100PowerBalanceRules.create_game(_seed)
	_finished = false
	_disable_auto_translate()
	if reward_label:
		reward_label.text = "Keep the needle in green (−15..15) for 8 steps. Fuel grant is presentation-only."
	_set_play_enabled(true)
	_refresh()


func _disable_auto_translate() -> void:
	for node in [status_label, reward_label, down_button, hold_button, up_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if down_button:
		down_button.text = "Nudge −1"
	if hold_button:
		hold_button.text = "Hold 0"
	if up_button:
		up_button.text = "Nudge +1"
	if close_button:
		close_button.text = "Close — Bunker cutaway"


func _on_down_pressed() -> void:
	_submit(-1)


func _on_hold_pressed() -> void:
	_submit(0)


func _on_up_pressed() -> void:
	_submit(1)


func _on_close_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_BUNKER)


func _submit(direction: int) -> void:
	if _finished:
		return
	_state = Last100PowerBalanceRules.apply_input(_state, {
		"type": "nudge",
		"direction": direction,
	})
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 8)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100PowerBalanceRules.finish(_state)
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(result)
	_set_play_enabled(false)
	_refresh()


func _refresh() -> void:
	if status_label == null:
		return
	if _finished:
		status_label.text = "Power Balance complete. Close returns to the bunker cutaway."
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 8))
	var needle: int = int(_state.get("needle", 0))
	var green: int = int(_state.get("greenSteps", 0))
	var drift: int = Last100PowerBalanceRules.current_drift(_state)
	status_label.text = "Step %s/%s — needle %s (green −15..15), greenHits %s, next drift %s." % [
		str(step + 1),
		str(limit),
		str(needle),
		str(green),
		str(drift),
	]


func _set_play_enabled(enabled: bool) -> void:
	for button in [down_button, hold_button, up_button]:
		if button:
			button.disabled = not enabled


func _write_input_log(result: Dictionary) -> void:
	var payload: Dictionary = {
		"gameId": "power-balance",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": true,
		"appliedToKernel": false,
		"note": "Written by the Godot power-balance demo.",
		"gdscriptResult": {
			"score": result.get("score", 0),
			"rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""),
			"resultDigest": result.get("resultDigest", ""),
		},
	}
	var file: FileAccess = FileAccess.open("user://power_balance_input_log.json", FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
