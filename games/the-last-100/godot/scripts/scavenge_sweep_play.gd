extends Control
## godot-presentation Scavenge Sweep demo loop.
## Scores offline with Last100ScavengeSweepRules (JS createGame/applyInput/finish port).
## Also writes an input log under user:// for node scripts/score-last100-minigame.js.
## Rewards are presentation-only. appliedToKernel stays false. Not kernel authority.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Does not write the kernel."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const COLOR_HAZARD := Last100ThemeTokens.FEEDBACK_HAZARD
const COLOR_SUGGEST := Last100ThemeTokens.FEEDBACK_SUGGEST
const COLOR_IDLE := Color(1, 1, 1, 1)
const FLASH_OK := Last100ThemeTokens.FEEDBACK_FLASH_OK
const FLASH_BAD := Last100ThemeTokens.FEEDBACK_FLASH_BAD
const FLASH_HAZARD := Last100ThemeTokens.FEEDBACK_FLASH_HAZARD

@onready var status_label: Label = $Margin/Column/Status
@onready var progress_label: Label = $Margin/Column/Progress
@onready var reward_label: Label = $Margin/Column/Reward
@onready var lane0_button: Button = $Margin/Column/ActionRow/Lane0Button
@onready var lane1_button: Button = $Margin/Column/ActionRow/Lane1Button
@onready var lane2_button: Button = $Margin/Column/ActionRow/Lane2Button
@onready var pass_button: Button = $Margin/Column/ActionRow/PassButton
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
	_state = Last100ScavengeSweepRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_disable_auto_translate()
	_ensure_touch_targets()
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("scavenge-sweep")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if flash_rect:
		flash_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
		flash_rect.color = Color(1, 1, 1, 0)
	_set_play_enabled(true)
	_refresh()


func _disable_auto_translate() -> void:
	# Keep captions literal so phone UI does not show "_Sweep lane 0" / "_Scavenge".
	for node in [status_label, progress_label, reward_label, lane0_button, lane1_button, lane2_button, pass_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	_bind_lane_caption(lane0_button, 0)
	_bind_lane_caption(lane1_button, 1)
	_bind_lane_caption(lane2_button, 2)
	if pass_button:
		pass_button.text = "Pass"
		pass_button.tooltip_text = "Skip this step. Counts as a miss."
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP


func _ensure_touch_targets() -> void:
	var min_size: Vector2 = Last100ThemeTokens.TOUCH_ACTION_SIZE
	for button in [lane0_button, lane1_button, lane2_button, pass_button, close_button]:
		if button == null:
			continue
		button.custom_minimum_size = Vector2(
			maxi(int(button.custom_minimum_size.x), int(min_size.x)),
			maxi(int(button.custom_minimum_size.y), int(min_size.y))
		)


func _bind_lane_caption(button: Button, lane: int) -> void:
	if button == null:
		return
	var label: String = "Sweep lane %s" % str(lane)
	button.text = label
	button.tooltip_text = "%s. Presentation scoring only." % label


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
	_last_flash = _flash_from_last_resolution()
	_last_outcome_line = _outcome_line_from_last_resolution()
	_play_flash(_last_flash)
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
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 20 else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	_set_play_enabled(false)
	_refresh()


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	if _finished:
		var prefix: String = _last_outcome_line
		if prefix != "":
			status_label.text = "%s · Scavenge complete · 0 steps remaining. Close returns to the bunker cutaway." % prefix
		else:
			status_label.text = "Scavenge complete · 0 steps remaining. Close returns to the bunker cutaway."
		_update_progress_counts()
		_clear_lane_highlight()
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 8))
	var remaining: int = maxi(limit - step, 0)
	var spawn: Dictionary = Last100ScavengeSweepRules.current_spawn(_state)
	var kind: String = str(spawn.get("kind", "?"))
	var lane: int = int(spawn.get("lane", -1))
	var spawn_hint: String = _spawn_hint(kind)
	var body: String = "Step %s/%s · %s remaining — %s in lane %s. Sweep that lane or Pass." % [
		str(step + 1),
		str(limit),
		str(remaining),
		kind,
		str(lane),
	]
	if _last_outcome_line != "":
		status_label.text = "%s · %s %s" % [_last_outcome_line, body, spawn_hint]
	else:
		status_label.text = "%s %s" % [body, spawn_hint]
	_update_progress_counts()
	_highlight_suggested_lane(lane)


func _spawn_hint(kind: String) -> String:
	match kind:
		"food":
			return "(food +10 if swept)"
		"spare-parts":
			return "(scrap +15 if swept)"
		"hazard":
			return "(hazard −5 if swept — Pass is safer)"
		_:
			return ""


func _update_progress_counts() -> void:
	if progress_label == null:
		return
	var hits: int = 0
	var misses: int = 0
	var hazards: int = 0
	var score: int = 0
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	for row_item in resolutions:
		if typeof(row_item) != TYPE_DICTIONARY:
			continue
		var row: Dictionary = row_item
		var points: int = int(row.get("points", 0))
		score += points
		var outcome: String = str(row.get("outcome", ""))
		if outcome == "hazard":
			hazards += 1
		elif outcome == "miss" or points <= 0:
			misses += 1
		else:
			hits += 1
	progress_label.text = "Hits %s · Misses %s · Hazards %s · Running score %s" % [
		str(hits),
		str(misses),
		str(hazards),
		str(score),
	]
	if hazards > 0:
		progress_label.add_theme_color_override("font_color", COLOR_HAZARD)
	elif misses > hits and (hits + misses + hazards) > 0:
		progress_label.add_theme_color_override("font_color", COLOR_BAD)
	elif hits > 0:
		progress_label.add_theme_color_override("font_color", COLOR_OK)
	else:
		progress_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


func _highlight_suggested_lane(lane: int) -> void:
	var buttons: Array[Button] = [lane0_button, lane1_button, lane2_button]
	for i in range(buttons.size()):
		var button: Button = buttons[i]
		if button == null:
			continue
		_bind_lane_caption(button, i)
		if i == lane and not _finished:
			button.text = "→ Sweep lane %s ★" % str(i)
			button.modulate = COLOR_SUGGEST
			button.tooltip_text = "Suggested: sweep lane %s (current spawn). Presentation scoring only." % str(i)
		else:
			button.modulate = COLOR_IDLE
	if pass_button:
		pass_button.modulate = COLOR_IDLE


func _clear_lane_highlight() -> void:
	var buttons: Array[Button] = [lane0_button, lane1_button, lane2_button]
	for i in range(buttons.size()):
		var button: Button = buttons[i]
		if button:
			_bind_lane_caption(button, i)
			button.modulate = COLOR_IDLE
	if pass_button:
		pass_button.modulate = COLOR_IDLE


func _flash_from_last_resolution() -> String:
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	if resolutions.is_empty():
		return "neutral"
	var last_raw: Variant = resolutions[resolutions.size() - 1]
	if typeof(last_raw) != TYPE_DICTIONARY:
		return "neutral"
	var last: Dictionary = last_raw
	var outcome: String = str(last.get("outcome", ""))
	if outcome == "hazard":
		return "hazard"
	if outcome == "miss" or int(last.get("points", 0)) <= 0:
		return "bad"
	return "ok"


func _outcome_line_from_last_resolution() -> String:
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	if resolutions.is_empty():
		return ""
	var last_raw: Variant = resolutions[resolutions.size() - 1]
	if typeof(last_raw) != TYPE_DICTIONARY:
		return ""
	var last: Dictionary = last_raw
	var outcome: String = str(last.get("outcome", ""))
	var points: int = int(last.get("points", 0))
	match outcome:
		"hazard":
			return "HAZARD %s" % _signed_points(points)
		"miss":
			return "MISS"
		"food":
			return "HIT food %s" % _signed_points(points)
		"spare-parts":
			return "HIT scrap %s" % _signed_points(points)
		_:
			if points > 0:
				return "HIT %s" % _signed_points(points)
			return "MISS"


func _signed_points(points: int) -> String:
	if points > 0:
		return "+%s" % str(points)
	return str(points)


func _play_flash(kind: String) -> void:
	if flash_rect == null:
		return
	var tint: Color = Color(1, 1, 1, 0)
	match kind:
		"ok":
			tint = FLASH_OK
		"hazard":
			tint = FLASH_HAZARD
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
		status_label.add_theme_color_override(
			"font_color",
			COLOR_OK if _last_flash == "ok" else (COLOR_HAZARD if _last_flash == "hazard" else COLOR_BAD)
		)
		return
	match _last_flash:
		"ok":
			status_label.add_theme_color_override("font_color", COLOR_OK)
		"hazard":
			status_label.add_theme_color_override("font_color", COLOR_HAZARD)
		"bad":
			status_label.add_theme_color_override("font_color", COLOR_BAD)
		_:
			status_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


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
