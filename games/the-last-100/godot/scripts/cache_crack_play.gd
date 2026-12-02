extends Control
## godot-presentation Cache Crack demo loop.
## Scores offline with Last100CacheCrackRules.
## Desktop: posts minigame-reward to the Node sidecar so host cache-crack tiers
## produce into the live kernel (appliedToKernel true). Android / sidecar-down stay local.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have posted kernel grants via sidecar."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD

@onready var status_label: Label = $Margin/Column/Status
@onready var progress_label: Label = $Margin/Column/Progress
@onready var reward_label: Label = $Margin/Column/Reward
@onready var value0_button: Button = $Margin/Column/ActionRow/Value0Button
@onready var value1_button: Button = $Margin/Column/ActionRow/Value1Button
@onready var value2_button: Button = $Margin/Column/ActionRow/Value2Button
@onready var value3_button: Button = $Margin/Column/ActionRow/Value3Button
@onready var confirm_button: Button = $Margin/Column/ActionRow/ConfirmButton
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _last_flash: String = "neutral"
var _last_outcome_line: String = ""
var _last_result: Dictionary = {}
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false
var flash_rect: ColorRect


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100CacheCrackRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "CacheSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("cache-crack")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_set_play_enabled(true)
	_refresh()


func _disable_auto_translate() -> void:
	for node in [
		status_label, progress_label, reward_label,
		value0_button, value1_button, value2_button, value3_button,
		confirm_button, close_button,
	]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	_bind_value_caption(value0_button, 0)
	_bind_value_caption(value1_button, 1)
	_bind_value_caption(value2_button, 2)
	_bind_value_caption(value3_button, 3)
	if confirm_button:
		confirm_button.text = "Confirm early"
		confirm_button.tooltip_text = "Lock unset dials as misses and finish."
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP


func _bind_value_caption(button: Button, value: int) -> void:
	if button == null:
		return
	button.text = "Set %s" % str(value)
	button.tooltip_text = "Set current dial to %s. Presentation scoring only." % str(value)


func _on_value0_pressed() -> void:
	_submit_set(0)


func _on_value1_pressed() -> void:
	_submit_set(1)


func _on_value2_pressed() -> void:
	_submit_set(2)


func _on_value3_pressed() -> void:
	_submit_set(3)


func _on_confirm_pressed() -> void:
	if _finished:
		return
	_state = Last100CacheCrackRules.apply_input(_state, {"type": "confirm"})
	_finish_round()


func _on_close_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_BUNKER)


func _submit_set(value: int) -> void:
	var step: int = int(_state.get("step", 0))
	_submit({"type": "set", "dial": step, "value": value, "step": step})


func _submit(input: Dictionary) -> void:
	if _finished:
		return
	_state = Last100CacheCrackRules.apply_input(_state, input)
	_last_flash = _flash_from_last_resolution()
	_last_outcome_line = "HIT" if _last_flash == "ok" else "MISS"
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, _last_flash)
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 5)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100CacheCrackRules.finish(_state)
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
		str(result.get("gameId", "cache-crack"))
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
	var minigame_id: String = str(detail.get("minigameId", Last100ScavengeDemoState.HOST_CACHE_ID))
	var score: int = int(detail.get("score", _last_result.get("score", 0)))
	if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
		Last100ScavengeDemoState.mark_kernel_applied(minigame_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(_last_result)
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 20 else COLOR_BAD)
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


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	_update_progress_counts()
	if _finished:
		var prefix: String = ("%s · " % _last_outcome_line) if _last_outcome_line != "" else ""
		var kernel_note: String = (
			"appliedToKernel true — desktop sidecar."
			if Last100ScavengeDemoState.last_applied_to_kernel
			else (
				"posting host grant…"
				if _kernel_post_pending
				else "presentation only, appliedToKernel false."
			)
		)
		status_label.text = "%sCache Crack complete · 0 dials remaining — %s" % [prefix, kernel_note]
		_clear_value_highlight()
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 5))
	var remaining: int = maxi(limit - step, 0)
	var target: int = Last100CacheCrackRules.current_target(_state)
	var body: String = "Dial %s/%s · %s remaining — target %s ★. Set that value or Confirm early." % [
		str(step + 1),
		str(limit),
		str(remaining),
		str(target),
	]
	if _last_outcome_line != "":
		status_label.text = "%s · %s" % [_last_outcome_line, body]
	else:
		status_label.text = body
	_highlight_suggested_value(target)


func _update_progress_counts() -> void:
	if progress_label == null:
		return
	var hits: int = 0
	var misses: int = 0
	var score: int = 0
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	for row_item in resolutions:
		if typeof(row_item) != TYPE_DICTIONARY:
			continue
		var row: Dictionary = row_item
		var points: int = int(row.get("points", 0))
		score += points
		if bool(row.get("hit", false)):
			hits += 1
		else:
			misses += 1
	progress_label.text = "Hits %s · Misses %s · Running score %s" % [str(hits), str(misses), str(score)]


func _highlight_suggested_value(target: int) -> void:
	var buttons: Array[Button] = [value0_button, value1_button, value2_button, value3_button]
	for i in range(buttons.size()):
		var button: Button = buttons[i]
		if button == null:
			continue
		_bind_value_caption(button, i)
		var is_suggested: bool = i == target and not _finished
		if is_suggested:
			button.text = "→ Set %s ★" % str(i)
			button.tooltip_text = "Suggested: set dial to %s (published target). Presentation scoring only." % str(i)
		Last100PresentationJuice.mark_suggested_button(button, is_suggested, true)
	if confirm_button:
		Last100PresentationJuice.mark_suggested_button(confirm_button, false, true)


func _clear_value_highlight() -> void:
	var buttons: Array = [value0_button, value1_button, value2_button, value3_button, confirm_button]
	for i in range(4):
		var button: Button = buttons[i] as Button
		if button:
			_bind_value_caption(button, i)
	Last100PresentationJuice.clear_suggested_buttons(buttons)


func _flash_from_last_resolution() -> String:
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	if resolutions.is_empty():
		return "neutral"
	var last_raw: Variant = resolutions[resolutions.size() - 1]
	if typeof(last_raw) != TYPE_DICTIONARY:
		return "neutral"
	return "ok" if bool((last_raw as Dictionary).get("hit", false)) else "bad"


func _apply_status_color() -> void:
	if status_label == null:
		return
	if _finished:
		status_label.add_theme_color_override("font_color", COLOR_OK if _last_flash != "bad" else COLOR_BAD)
		return
	match _last_flash:
		"ok":
			status_label.add_theme_color_override("font_color", COLOR_OK)
		"bad":
			status_label.add_theme_color_override("font_color", COLOR_BAD)
		_:
			status_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


func _set_play_enabled(enabled: bool) -> void:
	for button in [value0_button, value1_button, value2_button, value3_button, confirm_button]:
		if button:
			button.disabled = not enabled


func _write_input_log(result: Dictionary) -> void:
	var kernel_ok: bool = Last100ScavengeDemoState.last_applied_to_kernel
	var payload: Dictionary = {
		"gameId": "cache-crack",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": not kernel_ok,
		"appliedToKernel": kernel_ok,
		"hostMinigameId": Last100ScavengeDemoState.last_kernel_minigame_id if kernel_ok else "",
		"note": "Written by the Godot cache-crack demo.",
		"gdscriptResult": {
			"score": result.get("score", 0),
			"rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""),
			"resultDigest": result.get("resultDigest", ""),
		},
	}
	var file: FileAccess = FileAccess.open("user://cache_crack_input_log.json", FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
