extends Control
## godot-presentation Scavenge Sweep demo loop.
## Scores offline with Last100ScavengeSweepRules (JS createGame/applyInput/finish port).
## Also writes an input log under user:// for node scripts/score-last100-minigame.js.
## Desktop: posts minigame-reward to the Node sidecar so host tiers produce into the
## live kernel (appliedToKernel true). Android / sidecar-down stay presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have posted kernel grants via sidecar."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const COLOR_HAZARD := Last100ThemeTokens.FEEDBACK_HAZARD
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
var _last_result: Dictionary = {}
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100ScavengeSweepRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_ensure_touch_targets()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "ScavengeSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("scavenge-sweep")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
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
	## Soft return so bunker-entry loot toast/burst + chip bump can land.
	Last100PresentationJuice.change_scene(SCENE_BUNKER)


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
	_last_result = result.duplicate(true)
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(result)
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 20 else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	_set_play_enabled(false)
	_try_post_kernel_reward(result)
	_refresh()


func _try_post_kernel_reward(result: Dictionary) -> void:
	## Desktop vertical slice: score → sidecar minigame-reward → kernel produce.
	if _sidecar == null or not _sidecar.is_desktop():
		return
	var host_id: String = Last100ScavengeDemoState.host_minigame_id_for(
		str(result.get("gameId", "scavenge-sweep"))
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
	var minigame_id: String = str(detail.get("minigameId", Last100ScavengeDemoState.HOST_SCAVENGE_ID))
	var score: int = int(detail.get("score", _last_result.get("score", 0)))
	if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
		Last100ScavengeDemoState.mark_kernel_applied(minigame_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(_last_result)
		reward_label.add_theme_color_override("font_color", COLOR_OK)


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
		var is_suggested: bool = i == lane and not _finished
		if is_suggested:
			button.text = "→ Sweep lane %s ★" % str(i)
			button.tooltip_text = "Suggested: sweep lane %s (current spawn). Presentation scoring only." % str(i)
		Last100PresentationJuice.mark_suggested_button(button, is_suggested, true)
	if pass_button:
		Last100PresentationJuice.mark_suggested_button(pass_button, false, true)


func _clear_lane_highlight() -> void:
	var buttons: Array = [lane0_button, lane1_button, lane2_button, pass_button]
	for i in range(3):
		var button: Button = buttons[i] as Button
		if button:
			_bind_lane_caption(button, i)
	Last100PresentationJuice.clear_suggested_buttons(buttons)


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
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, kind)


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
	var kernel_ok: bool = Last100ScavengeDemoState.last_applied_to_kernel
	var payload: Dictionary = {
		"gameId": "scavenge-sweep",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": not kernel_ok,
		"appliedToKernel": kernel_ok,
		"hostMinigameId": Last100ScavengeDemoState.last_kernel_minigame_id if kernel_ok else "",
		"note": (
			"Desktop sidecar produced host minigame.scavenge tiers into the live kernel."
			if kernel_ok
			else "Written by the Godot scavenge demo. Score with the Node helper to reuse JS rules."
		),
		"gdscriptResult": {
			"score": result.get("score", 0),
			"rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""),
			"resultDigest": result.get("resultDigest", ""),
		},
	}
	if kernel_ok and not Last100ScavengeDemoState.last_kernel_rewards.is_empty():
		payload["hostRewards"] = Last100ScavengeDemoState.last_kernel_rewards.duplicate(true)
	var path: String = "user://scavenge_input_log.json"
	var file: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
