extends Control
## godot-presentation Scavenge Sweep demo loop.
## Scores offline with Last100ScavengeSweepRules (JS createGame/applyInput/finish port).
## Also writes an input log under user:// for node scripts/score-last100-minigame.js.
## Rewards are presentation-only. appliedToKernel stays false. Not kernel authority.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"

@onready var status_label: Label = $Status
@onready var reward_label: Label = $Reward
@onready var lane0_button: Button = $Lane0Button
@onready var lane1_button: Button = $Lane1Button
@onready var lane2_button: Button = $Lane2Button
@onready var pass_button: Button = $PassButton
@onready var close_button: Button = $CloseButton

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100ScavengeSweepRules.create_game(_seed)
	_finished = false
	_disable_auto_translate()
	if reward_label:
		reward_label.text = "Finish all 8 steps for a presentation-only reward. Kernel stocks stay untouched."
	_set_play_enabled(true)
	_refresh()


func _disable_auto_translate() -> void:
	# Keep captions literal so phone UI does not show "_Sweep lane 0" / "_Scavenge".
	for node in [status_label, reward_label, lane0_button, lane1_button, lane2_button, pass_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if lane0_button:
		lane0_button.text = "Sweep lane 0"
		lane0_button.tooltip_text = "Sweep lane 0. Presentation scoring only."
	if lane1_button:
		lane1_button.text = "Sweep lane 1"
		lane1_button.tooltip_text = "Sweep lane 1. Presentation scoring only."
	if lane2_button:
		lane2_button.text = "Sweep lane 2"
		lane2_button.tooltip_text = "Sweep lane 2. Presentation scoring only."
	if pass_button:
		pass_button.text = "Pass"
		pass_button.tooltip_text = "Skip this step. Counts as a miss."
	if close_button:
		close_button.text = "Close — Bunker cutaway"
		close_button.tooltip_text = "Return to the bunker cutaway. Does not write the kernel."


func _on_lane0_pressed() -> void:
	_submit_sweep(0)


func _on_lane1_pressed() -> void:
	_submit_sweep(1)


func _on_lane2_pressed() -> void:
	_submit_sweep(2)


func _on_pass_pressed() -> void:
	_submit({"type": "pass", "step": int(_state.get("step", 0))})


func _on_close_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_BUNKER)


func _submit_sweep(lane: int) -> void:
	_submit({"type": "sweep", "lane": lane, "step": int(_state.get("step", 0))})


func _submit(input: Dictionary) -> void:
	if _finished:
		return
	_state = Last100ScavengeSweepRules.apply_input(_state, input)
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 8)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100ScavengeSweepRules.finish(_state)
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
		status_label.text = "Scavenge complete. Close returns to the bunker cutaway."
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 8))
	var spawn: Dictionary = Last100ScavengeSweepRules.current_spawn(_state)
	var kind: String = str(spawn.get("kind", "?"))
	var lane: int = int(spawn.get("lane", -1))
	status_label.text = "Step %s/%s — %s in lane %s. Sweep the matching lane or Pass." % [
		str(step + 1),
		str(limit),
		kind,
		str(lane),
	]


func _set_play_enabled(enabled: bool) -> void:
	for button in [lane0_button, lane1_button, lane2_button, pass_button]:
		if button:
			button.disabled = not enabled


func _write_input_log(result: Dictionary) -> void:
	## user://scavenge_input_log.json for desktop Node re-score:
	## node scripts/score-last100-minigame.js --in <path> --write
	var payload: Dictionary = {
		"gameId": "scavenge-sweep",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": true,
		"appliedToKernel": false,
		"note": "Written by the Godot scavenge demo. Score with the Node helper to reuse JS rules.",
		"gdscriptResult": {
			"score": result.get("score", 0),
			"rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""),
			"resultDigest": result.get("resultDigest", ""),
		},
	}
	var path: String = "user://scavenge_input_log.json"
	var file: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
