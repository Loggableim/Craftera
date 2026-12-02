extends Control
## godot-presentation Raid Hold demo loop.
## Scores offline with Last100RaidHoldRules.
## Desktop: posts minigame-reward to the Node sidecar so host raid tiers produce
## into the live kernel (appliedToKernel true). Android / sidecar-down stay local.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const SCENE_VICTORY := "res://scenes/victory.tscn"
const SCENE_GAME_OVER := "res://scenes/game_over.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have posted kernel grants via sidecar."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const COLOR_WARN := Last100ThemeTokens.FEEDBACK_HAZARD
## Presentation win gate matching Victory / Game over stub unlock.
const HOLD_THRESHOLD := 50

@onready var status_label: Label = $Margin/Column/Status
@onready var progress_label: Label = $Margin/Column/Progress
@onready var reward_label: Label = $Margin/Column/Reward
@onready var turret_button: Button = $Margin/Column/ActionRow/TurretButton
@onready var reinforce_button: Button = $Margin/Column/ActionRow/ReinforceButton
@onready var hold_button: Button = $Margin/Column/ActionRow/HoldFireButton
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton
@onready var victory_button: Button = $Margin/Column/CloseBar/VictoryButton
@onready var game_over_button: Button = $Margin/Column/CloseBar/GameOverButton

var _state: Dictionary = {}
var _finished: bool = false
var _seed: String = DEFAULT_SEED
var _last_flash: String = "neutral"
var _last_outcome_line: String = ""
var _last_result: Dictionary = {}
var flash_rect: ColorRect
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100RaidHoldRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "RaidSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("raid-hold")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if victory_button:
		victory_button.visible = false
		victory_button.disabled = true
	if game_over_button:
		game_over_button.visible = false
		game_over_button.disabled = true
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_set_play_enabled(true)
	_refresh()


func _disable_auto_translate() -> void:
	for node in [
		status_label, progress_label, reward_label,
		turret_button, reinforce_button, hold_button,
		close_button, victory_button, game_over_button,
	]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if turret_button:
		turret_button.text = "Place turret"
		turret_button.tooltip_text = "Best vs rush (pressure 3). Spends ammo focus."
	if reinforce_button:
		reinforce_button.text = "Reinforce"
		reinforce_button.tooltip_text = "Best vs sustained (pressure 2). Spends scrap focus."
	if hold_button:
		hold_button.text = "Hold fire"
		hold_button.tooltip_text = "Conserve vs light (pressure 1). Breach risk on rush."
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP
	if victory_button:
		victory_button.text = "Victory"
		victory_button.tooltip_text = "Presentation stub after a held ridge (score ≥%s). Not a kernel outcome." % str(HOLD_THRESHOLD)
	if game_over_button:
		game_over_button.text = "Game over"
		game_over_button.tooltip_text = "Presentation stub after a breach (score <%s). Not a kernel outcome." % str(HOLD_THRESHOLD)


func _on_turret_pressed() -> void:
	_submit_choice("place_turret")


func _on_reinforce_pressed() -> void:
	_submit_choice("reinforce")


func _on_hold_fire_pressed() -> void:
	_submit_choice("hold_fire")


func _on_close_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_BUNKER)


func _on_victory_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_VICTORY)


func _on_game_over_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_GAME_OVER)


func _submit_choice(choice: String) -> void:
	var step: int = int(_state.get("step", 0))
	_submit({"type": choice, "wave": step, "step": step})


func _submit(input: Dictionary) -> void:
	if _finished:
		return
	_state = Last100RaidHoldRules.apply_input(_state, input)
	_last_flash = _flash_from_last_resolution()
	_last_outcome_line = _outcome_line_from_last_resolution()
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, _last_flash if _last_flash != "neutral" else "")
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 5)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100RaidHoldRules.finish(_state)
	_last_result = result.duplicate(true)
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	var score: int = int(result.get("score", 0))
	var held: bool = score >= HOLD_THRESHOLD
	if reward_label:
		var gate: String = "HELD ridge (score %s ≥ %s)" % [str(score), str(HOLD_THRESHOLD)] if held else "BREACHED (score %s < %s)" % [str(score), str(HOLD_THRESHOLD)]
		reward_label.text = "%s — %s" % [gate, Last100ScavengeDemoState.reward_summary(result)]
		reward_label.add_theme_color_override("font_color", COLOR_OK if held else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, "ok" if held else "bad")
	_set_play_enabled(false)
	if victory_button:
		victory_button.visible = held
		victory_button.disabled = not held
		if held:
			victory_button.text = "Victory — held ≥%s" % str(HOLD_THRESHOLD)
	if game_over_button:
		game_over_button.visible = not held
		game_over_button.disabled = held
		if not held:
			game_over_button.text = "Game over — below %s" % str(HOLD_THRESHOLD)
	_try_post_kernel_reward(result)
	_refresh()


func _try_post_kernel_reward(result: Dictionary) -> void:
	## Desktop vertical slice: score → sidecar minigame-reward → kernel produce.
	if _sidecar == null or not _sidecar.is_desktop():
		return
	var host_id: String = Last100ScavengeDemoState.host_minigame_id_for(
		str(result.get("gameId", "raid-hold"))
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
	var minigame_id: String = str(detail.get("minigameId", Last100ScavengeDemoState.HOST_RAID_ID))
	var score: int = int(detail.get("score", _last_result.get("score", 0)))
	if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
		Last100ScavengeDemoState.mark_kernel_applied(minigame_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		var held: bool = score >= HOLD_THRESHOLD
		var gate: String = (
			"HELD ridge (score %s ≥ %s)" % [str(score), str(HOLD_THRESHOLD)]
			if held
			else "BREACHED (score %s < %s)" % [str(score), str(HOLD_THRESHOLD)]
		)
		reward_label.text = "%s — %s" % [gate, Last100ScavengeDemoState.reward_summary(_last_result)]
		reward_label.add_theme_color_override("font_color", COLOR_OK if held else COLOR_BAD)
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
		var score: int = _running_score()
		var held: bool = score >= HOLD_THRESHOLD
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
		if held:
			status_label.text = "%sRaid Hold complete · HELD (score %s ≥ %s). Victory stub unlocked — %s" % [
				prefix,
				str(score),
				str(HOLD_THRESHOLD),
				kernel_note,
			]
		else:
			status_label.text = "%sRaid Hold complete · BREACHED (score %s < %s). Game over stub unlocked — %s" % [
				prefix,
				str(score),
				str(HOLD_THRESHOLD),
				kernel_note,
			]
		Last100PresentationJuice.clear_suggested_buttons([turret_button, reinforce_button, hold_button])
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 5))
	var remaining: int = maxi(limit - step, 0)
	var wave: Dictionary = Last100RaidHoldRules.current_wave(_state)
	var pressure: int = int(wave.get("pressure", 1))
	var pressure_name: String = _pressure_name(pressure)
	var score: int = _running_score()
	var need: int = maxi(HOLD_THRESHOLD - score, 0)
	var gate_hint: String = "on pace for hold" if score >= _pace_floor(step, limit) else ("need +%s by end to hold (≥%s)" % [str(need), str(HOLD_THRESHOLD)])
	var body: String = "Wave %s/%s · %s left — pressure %s (%s). Match the wave. Hold gate ≥%s · %s." % [
		str(step + 1),
		str(limit),
		str(remaining),
		str(pressure),
		pressure_name,
		str(HOLD_THRESHOLD),
		gate_hint,
	]
	if _last_outcome_line != "":
		status_label.text = "%s · %s" % [_last_outcome_line, body]
	else:
		status_label.text = body
	_hint_buttons(pressure)


func _pressure_name(pressure: int) -> String:
	match pressure:
		3:
			return "RUSH — Place turret"
		2:
			return "SUSTAINED — Reinforce"
		_:
			return "LIGHT — Hold fire"


func _pace_floor(step: int, limit: int) -> int:
	## Rough mid-run pace so the hold gate is visible before the last wave.
	if limit <= 0:
		return HOLD_THRESHOLD
	return int(floor(float(HOLD_THRESHOLD) * float(step) / float(limit)))


func _hint_buttons(pressure: int) -> void:
	if turret_button:
		turret_button.text = "Place turret"
	if reinforce_button:
		reinforce_button.text = "Reinforce"
	if hold_button:
		hold_button.text = "Hold fire"
	Last100PresentationJuice.mark_suggested_button(turret_button, pressure == 3, true)
	Last100PresentationJuice.mark_suggested_button(reinforce_button, pressure == 2, true)
	Last100PresentationJuice.mark_suggested_button(hold_button, pressure == 1, true)
	match pressure:
		3:
			if turret_button:
				turret_button.text = "→ Place turret ★"
				turret_button.tooltip_text = "Suggested vs rush (pressure 3)."
		2:
			if reinforce_button:
				reinforce_button.text = "→ Reinforce ★"
				reinforce_button.tooltip_text = "Suggested vs sustained (pressure 2)."
		_:
			if hold_button:
				hold_button.text = "→ Hold fire ★"
				hold_button.tooltip_text = "Suggested vs light (pressure 1)."


func _running_score() -> int:
	var score: int = 0
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	for row_item in resolutions:
		if typeof(row_item) != TYPE_DICTIONARY:
			continue
		score += int((row_item as Dictionary).get("points", 0))
	return clampi(score, 0, 100)


func _update_progress_counts() -> void:
	if progress_label == null:
		return
	var held_waves: int = 0
	var breaches: int = 0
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
		if outcome == "breach":
			breaches += 1
		elif outcome == "held" or points >= 16:
			held_waves += 1
	score = clampi(score, 0, 100)
	var need: int = maxi(HOLD_THRESHOLD - score, 0)
	var gate: String = "HOLD locked in" if score >= HOLD_THRESHOLD else ("+%s to hold gate" % str(need))
	progress_label.text = "Held strong %s · Breaches %s · Score %s/%s · %s" % [
		str(held_waves),
		str(breaches),
		str(score),
		str(HOLD_THRESHOLD),
		gate,
	]
	if score >= HOLD_THRESHOLD:
		progress_label.add_theme_color_override("font_color", COLOR_OK)
	elif breaches > 0:
		progress_label.add_theme_color_override("font_color", COLOR_BAD)
	elif score > 0:
		progress_label.add_theme_color_override("font_color", COLOR_WARN)
	else:
		progress_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


func _flash_from_last_resolution() -> String:
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	if resolutions.is_empty():
		return "neutral"
	var last_raw: Variant = resolutions[resolutions.size() - 1]
	if typeof(last_raw) != TYPE_DICTIONARY:
		return "neutral"
	var last: Dictionary = last_raw
	if str(last.get("outcome", "")) == "breach":
		return "bad"
	if int(last.get("points", 0)) >= 16:
		return "ok"
	return "neutral"


func _outcome_line_from_last_resolution() -> String:
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	if resolutions.is_empty():
		return ""
	var last_raw: Variant = resolutions[resolutions.size() - 1]
	if typeof(last_raw) != TYPE_DICTIONARY:
		return ""
	var last: Dictionary = last_raw
	var points: int = int(last.get("points", 0))
	var outcome: String = str(last.get("outcome", ""))
	if outcome == "breach" or points < 0:
		return "BREACH %s" % str(points)
	if points >= 16:
		return "HELD +%s" % str(points)
	return "HELD WEAK +%s" % str(points)


func _apply_status_color() -> void:
	if status_label == null:
		return
	if _finished:
		status_label.add_theme_color_override(
			"font_color",
			COLOR_OK if _running_score() >= HOLD_THRESHOLD else COLOR_BAD
		)
		return
	match _last_flash:
		"ok":
			status_label.add_theme_color_override("font_color", COLOR_OK)
		"bad":
			status_label.add_theme_color_override("font_color", COLOR_BAD)
		_:
			status_label.add_theme_color_override("font_color", COLOR_NEUTRAL)


func _set_play_enabled(enabled: bool) -> void:
	for button in [turret_button, reinforce_button, hold_button]:
		if button:
			button.disabled = not enabled


func _write_input_log(result: Dictionary) -> void:
	var kernel_ok: bool = Last100ScavengeDemoState.last_applied_to_kernel
	var payload: Dictionary = {
		"gameId": "raid-hold",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": not kernel_ok,
		"appliedToKernel": kernel_ok,
		"hostMinigameId": Last100ScavengeDemoState.last_kernel_minigame_id if kernel_ok else "",
		"note": "Written by the Godot raid-hold demo.",
		"gdscriptResult": {
			"score": result.get("score", 0),
			"rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""),
			"resultDigest": result.get("resultDigest", ""),
		},
	}
	var file: FileAccess = FileAccess.open("user://raid_hold_input_log.json", FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
