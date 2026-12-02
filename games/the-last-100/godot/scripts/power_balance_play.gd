extends Control
## godot-presentation Power Balance demo loop.
## Scores offline with Last100PowerBalanceRules. Rewards are presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Does not write the kernel."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const COLOR_SUGGEST := Last100ThemeTokens.FEEDBACK_SUGGEST
const COLOR_IDLE := Color(1, 1, 1, 1)
const FLASH_OK := Last100ThemeTokens.FEEDBACK_FLASH_OK
const FLASH_BAD := Last100ThemeTokens.FEEDBACK_FLASH_BAD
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
@onready var flash_rect: ColorRect = $FeedbackFlash

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _last_flash: String = "neutral"
var _last_outcome_line: String = ""
var _flash_tween: Tween


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100PowerBalanceRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_disable_auto_translate()
	_ensure_touch_targets()
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("power-balance")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if needle_bar:
		needle_bar.min_value = 0.0
		needle_bar.max_value = float(NEEDLE_MAX - NEEDLE_MIN)
		needle_bar.show_percentage = false
		needle_bar.custom_minimum_size = Vector2(0, 32)
	if flash_rect:
		flash_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
		flash_rect.color = Color(1, 1, 1, 0)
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


func _ensure_touch_targets() -> void:
	var min_size: Vector2 = Last100ThemeTokens.TOUCH_ACTION_SIZE
	for button in [down_button, hold_button, up_button, close_button]:
		if button == null:
			continue
		button.custom_minimum_size = Vector2(
			maxi(int(button.custom_minimum_size.x), int(min_size.x)),
			maxi(int(button.custom_minimum_size.y), int(min_size.y))
		)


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
	var in_green: bool = _needle_in_green(needle)
	_last_flash = "ok" if in_green else "bad"
	if in_green:
		_last_outcome_line = "GREEN %+d" % needle
	else:
		_last_outcome_line = "OUT %+d" % needle
	_play_flash(_last_flash)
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
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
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
	_highlight_suggested_nudge(drift, needle)
	if _finished:
		if _last_outcome_line != "":
			status_label.text = "%s · Power Balance complete · 0 steps remaining · greenHits %s/%s. Close returns to the bunker cutaway." % [
				_last_outcome_line,
				str(green),
				str(limit),
			]
		else:
			status_label.text = "Power Balance complete · 0 steps remaining · greenHits %s/%s. Close returns to the bunker cutaway." % [
				str(green),
				str(limit),
			]
		return
	var zone: String = "GREEN" if in_green else "OUT"
	var body: String = "Step %s/%s · %s remaining — needle %s (%s) · greenHits %s · next drift %+d." % [
		str(step + 1),
		str(limit),
		str(remaining),
		str(needle),
		zone,
		str(green),
		drift,
	]
	if _last_outcome_line != "":
		status_label.text = "%s · %s" % [_last_outcome_line, body]
	else:
		status_label.text = body


func _highlight_suggested_nudge(drift: int, needle: int) -> void:
	if down_button:
		down_button.text = "Nudge −1"
		down_button.modulate = COLOR_IDLE
	if hold_button:
		hold_button.text = "Hold 0"
		hold_button.modulate = COLOR_IDLE
	if up_button:
		up_button.text = "Nudge +1"
		up_button.modulate = COLOR_IDLE
	if _finished:
		return
	var suggested: int = _suggested_direction(drift, needle)
	match suggested:
		-1:
			if down_button:
				down_button.text = "→ Nudge −1 ★"
				down_button.modulate = COLOR_SUGGEST
				down_button.tooltip_text = "Suggested: nudge down against next drift %+d." % drift
		0:
			if hold_button:
				hold_button.text = "→ Hold 0 ★"
				hold_button.modulate = COLOR_SUGGEST
				hold_button.tooltip_text = "Suggested: hold; next drift %+d keeps the needle nearer green." % drift
		1:
			if up_button:
				up_button.text = "→ Nudge +1 ★"
				up_button.modulate = COLOR_SUGGEST
				up_button.tooltip_text = "Suggested: nudge up against next drift %+d." % drift


func _suggested_direction(drift: int, needle: int) -> int:
	## Presentation hint only — does not change scoring. Prefer landing in green, else closest to 0.
	var nudge: int = Last100PowerBalanceRules.NUDGE
	var best_dir: int = 0
	var best_score: int = 999999
	for direction in [-1, 0, 1]:
		var next_needle: int = clampi(needle + drift + (direction * nudge), NEEDLE_MIN, NEEDLE_MAX)
		var score: int = absi(next_needle)
		if _needle_in_green(next_needle):
			score -= 1000
		if score < best_score:
			best_score = score
			best_dir = direction
	return best_dir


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


func _play_flash(kind: String) -> void:
	if flash_rect == null:
		return
	var tint: Color = Color(1, 1, 1, 0)
	match kind:
		"ok":
			tint = FLASH_OK
		"bad":
			tint = FLASH_BAD
		_:
			return
	if _flash_tween and _flash_tween.is_valid():
		_flash_tween.kill()
	flash_rect.color = tint
	_flash_tween = create_tween()
	_flash_tween.tween_property(flash_rect, "color:a", 0.0, 0.28).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)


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
