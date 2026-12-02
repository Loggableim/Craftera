extends Control
## godot-presentation Power Balance demo loop.
## Scores offline with Last100PowerBalanceRules. Rewards are presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Does not write the kernel."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Color(0.45, 0.78, 0.45, 1)
const COLOR_BAD := Color(0.85, 0.4, 0.35, 1)
const NEEDLE_MIN := -100
const NEEDLE_MAX := 100

@onready var status_label: Label = $Margin/Column/Status
@onready var needle_label: Label = $Margin/Column/NeedleLabel
@onready var needle_bar: ProgressBar = $Margin/Column/NeedleBar
@onready var reward_label: Label = $Margin/Column/Reward
@onready var down_button: Button = $Margin/Column/ActionRow/DownButton
@onready var hold_button: Button = $Margin/Column/ActionRow/HoldButton
@onready var up_button: Button = $Margin/Column/ActionRow/UpButton
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _last_flash: String = "neutral"


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100PowerBalanceRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_disable_auto_translate()
	if reward_label:
		reward_label.text = "Keep the needle in green (−15..15) for 8 steps. Fuel grant is presentation-only — appliedToKernel false."
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if needle_bar:
		needle_bar.min_value = 0.0
		needle_bar.max_value = float(NEEDLE_MAX - NEEDLE_MIN)
		needle_bar.show_percentage = false
	_set_play_enabled(true)
	_refresh()


func _disable_auto_translate() -> void:
	for node in [status_label, needle_label, reward_label, down_button, hold_button, up_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if down_button:
		down_button.text = "Nudge −1"
		down_button.tooltip_text = "Nudge needle down by 8 against the drift."
	if hold_button:
		hold_button.text = "Hold 0"
		hold_button.tooltip_text = "Accept drift only this step."
	if up_button:
		up_button.text = "Nudge +1"
		up_button.tooltip_text = "Nudge needle up by 8 against the drift."
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP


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
	var needle: int = int(_state.get("needle", 0))
	_last_flash = "ok" if _needle_in_green(needle) else "bad"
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
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 4 else COLOR_BAD)
	_set_play_enabled(false)
	_refresh()


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 8))
	var remaining: int = maxi(limit - step, 0)
	var needle: int = int(_state.get("needle", 0))
	var green: int = int(_state.get("greenSteps", 0))
	var drift: int = Last100PowerBalanceRules.current_drift(_state)
	var in_green: bool = _needle_in_green(needle)
	_update_needle_visual(needle, drift, in_green, green)
	if _finished:
		status_label.text = "Power Balance complete · 0 steps remaining · greenHits %s/%s. Close returns to the bunker cutaway." % [
			str(green),
			str(limit),
		]
		return
	var zone: String = "GREEN" if in_green else "OUT"
	status_label.text = "Step %s/%s · %s remaining — needle %s (%s) · greenHits %s · next drift %+d." % [
		str(step + 1),
		str(limit),
		str(remaining),
		str(needle),
		zone,
		str(green),
		drift,
	]


func _update_needle_visual(needle: int, drift: int, in_green: bool, green_hits: int) -> void:
	if needle_label:
		var zone: String = "in green −15..15" if in_green else "outside green"
		if _finished:
			needle_label.text = "Final needle %s (%s) · greenHits %s" % [str(needle), zone, str(green_hits)]
		else:
			needle_label.text = "Needle %s (%s) · next drift %+d · greenHits %s" % [
				str(needle),
				zone,
				drift,
				str(green_hits),
			]
		needle_label.add_theme_color_override("font_color", COLOR_OK if in_green else COLOR_BAD)
	if needle_bar:
		var clamped: int = clampi(needle, NEEDLE_MIN, NEEDLE_MAX)
		needle_bar.value = float(clamped - NEEDLE_MIN)
		needle_bar.tooltip_text = "Needle %s mapped across −100..100. Green band is −15..15." % str(needle)
		needle_bar.modulate = COLOR_OK if in_green else COLOR_BAD


func _needle_in_green(needle: int) -> bool:
	return needle >= Last100PowerBalanceRules.GREEN_MIN and needle <= Last100PowerBalanceRules.GREEN_MAX


func _apply_status_color() -> void:
	if status_label == null:
		return
	if _finished:
		var green: int = int(_state.get("greenSteps", 0))
		status_label.add_theme_color_override("font_color", COLOR_OK if green >= 4 else COLOR_BAD)
		return
	match _last_flash:
		"ok":
			status_label.add_theme_color_override("font_color", COLOR_OK)
		"bad":
			status_label.add_theme_color_override("font_color", COLOR_BAD)
		_:
			status_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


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
