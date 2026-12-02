extends Control
## godot-presentation Power Balance demo loop.
## Scores offline with Last100PowerBalanceRules.
## Desktop: posts minigame-reward to the Node sidecar so host power-balance tiers
## produce fuel into the live kernel (appliedToKernel true). Android / sidecar-down stay local.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have posted kernel grants via sidecar."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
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
var _last_result: Dictionary = {}
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100PowerBalanceRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_ensure_touch_targets()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "PowerSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("power-balance")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if needle_bar:
		needle_bar.min_value = 0.0
		needle_bar.max_value = float(NEEDLE_MAX - NEEDLE_MIN)
		needle_bar.show_percentage = false
		needle_bar.custom_minimum_size = Vector2(0, 32)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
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
	_last_result = result.duplicate(true)
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(result)
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 4 else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	_set_play_enabled(false)
	_try_post_kernel_reward(result)
	_refresh()


func _try_post_kernel_reward(result: Dictionary) -> void:
	## Desktop vertical slice: score → sidecar minigame-reward → kernel produce.
	if _sidecar == null or not _sidecar.is_desktop():
		return
	var host_id: String = Last100ScavengeDemoState.host_minigame_id_for(
		str(result.get("gameId", "power-balance"))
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
	var minigame_id: String = str(detail.get("minigameId", Last100ScavengeDemoState.HOST_POWER_ID))
	var score: int = int(detail.get("score", _last_result.get("score", 0)))
	if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
		Last100ScavengeDemoState.mark_kernel_applied(minigame_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(_last_result)
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 4 else COLOR_BAD)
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
			status_label.text = "%s · Power Balance complete · greenHits %s/%s — %s" % [
				_last_outcome_line,
				str(green),
				str(limit),
				kernel_note,
			]
		else:
			status_label.text = "Power Balance complete · greenHits %s/%s — %s" % [
				str(green),
				str(limit),
				kernel_note,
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
	if hold_button:
		hold_button.text = "Hold 0"
	if up_button:
		up_button.text = "Nudge +1"
	if _finished:
		Last100PresentationJuice.clear_suggested_buttons([down_button, hold_button, up_button])
		return
	var suggested: int = _suggested_direction(drift, needle)
	Last100PresentationJuice.mark_suggested_button(down_button, suggested == -1, true)
	Last100PresentationJuice.mark_suggested_button(hold_button, suggested == 0, true)
	Last100PresentationJuice.mark_suggested_button(up_button, suggested == 1, true)
	match suggested:
		-1:
			if down_button:
				down_button.text = "→ Nudge −1 ★"
				down_button.tooltip_text = "Suggested: nudge down against next drift %+d." % drift
		0:
			if hold_button:
				hold_button.text = "→ Hold 0 ★"
				hold_button.tooltip_text = "Suggested: hold; next drift %+d keeps the needle nearer green." % drift
		1:
			if up_button:
				up_button.text = "→ Nudge +1 ★"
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
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, kind)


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
	var kernel_ok: bool = Last100ScavengeDemoState.last_applied_to_kernel
	var payload: Dictionary = {
		"gameId": "power-balance",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": not kernel_ok,
		"appliedToKernel": kernel_ok,
		"hostMinigameId": Last100ScavengeDemoState.last_kernel_minigame_id if kernel_ok else "",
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
