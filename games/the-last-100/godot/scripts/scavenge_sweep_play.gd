extends Control
## godot-presentation Scavenge Sweep demo loop.
## Scores offline with Last100ScavengeSweepRules (JS createGame/applyInput/finish port).
## Also writes an input log under user:// for node scripts/score-last100-minigame.js.
## Desktop: posts minigame-reward to the Node sidecar so host tiers produce into the
## live kernel (appliedToKernel true). Android / sidecar-down stay presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const SCAVENGE_V2 := preload("res://scripts/scavenge_sweep_rules_v2.gd")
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
var _reward_binding: Dictionary = {}
var _reward_initial_pending := false
var _offline_copy: bool = OS.has_feature("android")
var _risk_button: Button
var _input_pending := false
var _run_id := ""
var _save_error_phase := ""
var _retry_save_button: Button
var _resume_button: Button
var _abandon_button: Button
var _pending_input: Dictionary = {}
static var _run_seq := 0


static func _resolve_run_seed() -> String:
	var env_seed := OS.get_environment("LAST100_MINIGAME_SEED").strip_edges()
	if env_seed != "":
		return env_seed
	if DisplayServer.get_name() == "headless":
		return DEFAULT_SEED
	_run_seq += 1
	return "%d-%d" % [Time.get_ticks_usec() % 100000, _run_seq]


func _ready() -> void:
	_seed = _resolve_run_seed()
	_state = SCAVENGE_V2.create_game(_seed) if _offline_copy else Last100ScavengeSweepRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_ensure_touch_targets()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "ScavengeSidecarClient"
	_reward_initial_pending = not _offline_copy and _sidecar._is_desktop()
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	add_child(_sidecar)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("scavenge-sweep")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if _offline_copy:
		var mission := $Margin/Column/Mission as Label
		mission.text = "8 searches. Two expedition tool charges, separate from bunker stock. Safe: +10 food / +15 parts. Risk: 1 charge, 50% +25 or −5."
		_risk_button = Button.new()
		_risk_button.name = "RiskButton"
		_risk_button.text = "Risk · 50%"
		_risk_button.custom_minimum_size = Vector2(48, 56)
		_risk_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_risk_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		$Margin/Column/ActionRow.add_child(_risk_button)
		_risk_button.pressed.connect(_on_risk_pressed)
		reward_label.text = "Haul: 20 points = 1 spare part; 50 = 1 part + 1 food; 80 = 2 of each."
		close_button.text = "Return to bunker"
		close_button.tooltip_text = "Return to the bunker."
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	if _offline_copy:
		_retry_save_button = Button.new()
		_retry_save_button.name = "RetrySaveButton"
		_retry_save_button.text = "Retry saving"
		_retry_save_button.custom_minimum_size = Vector2(48, 48)
		_retry_save_button.visible = false
		_retry_save_button.pressed.connect(_retry_save)
		$Margin/Column/CloseBar.add_child(_retry_save_button)
		_resume_button = Button.new()
		_resume_button.name = "ResumeExpeditionButton"
		_resume_button.text = "Resume expedition"
		_resume_button.custom_minimum_size = Vector2(48, 48)
		_resume_button.visible = false
		_resume_button.pressed.connect(_resume_expedition)
		$Margin/Column/CloseBar.add_child(_resume_button)
		_abandon_button = Button.new()
		_abandon_button.name = "AbandonExpeditionButton"
		_abandon_button.text = "Abandon expedition"
		_abandon_button.custom_minimum_size = Vector2(48, 48)
		_abandon_button.visible = false
		_abandon_button.pressed.connect(_abandon_expedition)
		$Margin/Column/CloseBar.add_child(_abandon_button)
		var existing: Dictionary = Last100RunState.find_open_scavenge_run()
		if not existing.is_empty():
			_offer_resume(existing)
			return
		if not _start_new_expedition():
			return
	_set_play_enabled(not _reward_initial_pending)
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


func _on_risk_pressed() -> void:
	if _finished or not _offline_copy:
		return
	var spawn: Dictionary = SCAVENGE_V2.current_spawn(_state)
	if int(_state.get("toolsRemaining", 0)) <= 0 or str(spawn.get("kind", "")) == "hazard":
		return
	_submit({"type": "risk", "lane": int(spawn.get("lane", -1)), "step": int(_state.get("step", 0))})


func _on_close_pressed() -> void:
	## Soft return so bunker-entry loot toast/burst + chip bump can land.
	Last100PresentationJuice.change_scene(SCENE_BUNKER)


func _submit_sweep(lane: int) -> void:
	_submit({"type": "sweep", "lane": lane, "step": int(_state.get("step", 0))})


func _submit(input: Dictionary) -> void:
	if _finished or _reward_initial_pending or (_offline_copy and _input_pending):
		return
	if _offline_copy:
		_input_pending = true
		call_deferred("_release_input_guard")
	if _offline_copy:
		var persisted: Dictionary = Last100RunState.append_scavenge_input(_run_id, input)
		if not bool(persisted.get("ok", false)):
			_pending_input = input.duplicate(true)
			_show_save_error("step")
			return
		_state = persisted.get("state", {})
	else:
		_state = Last100ScavengeSweepRules.apply_input(_state, input)
	_last_flash = _flash_from_last_resolution()
	_last_outcome_line = _outcome_line_from_last_resolution()
	_play_flash(_last_flash)
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 8)):
		_finish_round()
	else:
		_refresh()


func _release_input_guard() -> void:
	_input_pending = false


func _finish_round() -> void:
	if _offline_copy:
		_commit_offline_finish()
		return
	_finished = true
	var result: Dictionary = SCAVENGE_V2.finish(_state) if _offline_copy else Last100ScavengeSweepRules.finish(_state)
	_last_result = result.duplicate(true)
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	if reward_label:
		reward_label.text = _offline_haul_text(result) if _offline_copy else Last100ScavengeDemoState.reward_summary(result)
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 20 else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	_set_play_enabled(false)
	_try_post_kernel_reward(result)
	_refresh()


func _start_new_expedition() -> bool:
	var bytes := Crypto.new().generate_random_bytes(16)
	if bytes.size() != 16:
		_show_save_error("id")
		return false
	_run_id = "scavenge-" + bytes.hex_encode()
	_seed = _resolve_run_seed()
	_state = SCAVENGE_V2.create_game(_seed)
	if not _begin_unique_offline_run():
		_show_save_error("start")
		return false
	_finished = false
	return true


func _offer_resume(entry: Dictionary) -> void:
	_run_id = str(entry.get("runId", ""))
	_finished = true
	_set_play_enabled(false)
	_resume_button.visible = true
	_abandon_button.visible = true
	var inputs: Array = entry.get("inputs", [])
	status_label.text = "An expedition is waiting: %d / 8 searches saved." % inputs.size()
	reward_label.text = "Resume saved progress and tools, or abandon without supplies."


func _resume_expedition() -> void:
	var restored: Dictionary = Last100RunState.resume_scavenge_run(_run_id)
	if not bool(restored.get("ok", false)):
		status_label.text = "Could not restore this expedition. You can abandon it."
		return
	_state = restored.get("state", {})
	_seed = str(_state.get("seed", DEFAULT_SEED))
	_resume_button.visible = false
	_abandon_button.visible = false
	_finished = false
	_last_flash = _flash_from_last_resolution()
	_last_outcome_line = _outcome_line_from_last_resolution()
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 8)):
		_commit_offline_finish()
	else:
		_set_play_enabled(true)
		_refresh()


func _abandon_expedition() -> void:
	var cancelled: Dictionary = Last100RunState.cancel_scavenge_run(_run_id)
	if not bool(cancelled.get("ok", false)):
		status_label.text = "Could not save the cancellation. Retry or return to the bunker."
		return
	_resume_button.visible = false
	_abandon_button.visible = false
	var another: Dictionary = Last100RunState.find_open_scavenge_run()
	if not another.is_empty():
		_offer_resume(another)
		return
	_last_flash = "neutral"
	_last_outcome_line = ""
	if _start_new_expedition():
		_set_play_enabled(true)
		_refresh()


func _begin_unique_offline_run() -> bool:
	var started: Dictionary = Last100RunState.begin_scavenge_run(_run_id, _seed)
	return bool(started.get("ok", false)) and not bool(started.get("duplicate", false))


func _show_save_error(phase: String) -> void:
	_save_error_phase = phase
	_finished = true
	_set_play_enabled(false)
	if _retry_save_button:
		_retry_save_button.visible = phase != "id"
	status_label.text = "Could not save this expedition. No supplies were awarded."
	reward_label.text = "Check available storage and retry saving." if phase != "id" else "Could not create an expedition ID. Return and try again."
	reward_label.add_theme_color_override("font_color", COLOR_BAD)


func _retry_save() -> void:
	if _save_error_phase == "start":
		if not _begin_unique_offline_run():
			_show_save_error("start")
			return
		_save_error_phase = ""
		_finished = false
		_retry_save_button.visible = false
		_set_play_enabled(true)
		_refresh()
	elif _save_error_phase == "step":
		var input := _pending_input.duplicate(true)
		_pending_input = {}
		_save_error_phase = ""
		_finished = false
		_input_pending = false
		_retry_save_button.visible = false
		_set_play_enabled(true)
		_submit(input)
	elif _save_error_phase == "finish":
		_commit_offline_finish()


func _commit_offline_finish() -> void:
	_finished = true
	_set_play_enabled(false)
	var result: Dictionary = SCAVENGE_V2.finish(_state)
	var committed: Dictionary = Last100RunState.commit_scavenge_run(_run_id, result, _state.get("inputs", []))
	if not bool(committed.get("ok", false)):
		_show_save_error("finish")
		return
	_save_error_phase = ""
	if _retry_save_button:
		_retry_save_button.visible = false
	var receipt: Dictionary = Last100RunState.get_scavenge_receipt(_run_id)
	_last_result = (receipt.get("result", {}) as Dictionary).duplicate(true)
	# Only update transient presentation state after the durable commit succeeds.
	Last100ScavengeDemoState.last_result = _last_result.duplicate(true)
	Last100ScavengeDemoState.has_result = true
	Last100ScavengeDemoState.last_applied_to_kernel = false
	Last100ScavengeDemoState.last_kernel_minigame_id = ""
	Last100ScavengeDemoState.last_kernel_rewards = {}
	if not bool(committed.get("duplicate", false)):
		for reward: Dictionary in _last_result.get("rewards", []):
			match str(reward.get("resource", "")):
				"food": Last100ScavengeDemoState.presentation_food_bonus += int(reward.get("amount", 0))
				"spare-parts": Last100ScavengeDemoState.presentation_scrap_bonus += int(reward.get("amount", 0))
		_export_offline_receipt(receipt)
	# Keep the confirmed receipt legible on small physical landscape screens.
	var viewport_size := get_viewport().get_visible_rect().size
	var window_size := get_window().size
	var physical_scale := minf(float(window_size.x) / viewport_size.x, float(window_size.y) / viewport_size.y)
	reward_label.add_theme_font_size_override("font_size", clampi(ceili(14.0 / maxf(physical_scale, 0.01)), 22, 32))
	reward_label.text = _offline_haul_text(_last_result, receipt)
	reward_label.add_theme_color_override("font_color", COLOR_OK if int(_last_result.get("score", 0)) >= 20 else COLOR_BAD)
	if not bool(committed.get("duplicate", false)):
		Last100PresentationJuice.play_reward_sting(self, reward_label, _last_result)
	_refresh()


func _export_offline_receipt(receipt: Dictionary) -> void:
	# This export is derived from the committed receipt and never grants rewards.
	var result: Dictionary = receipt.get("result", {})
	var payload := {
		"gameId": "scavenge-sweep", "rulesVersion": 2,
		"runId": receipt.get("runId", ""), "seed": receipt.get("seed", ""),
		"inputs": receipt.get("inputs", []), "presentationOnly": true, "appliedToKernel": false,
		"gdscriptResult": {"score": result.get("score", 0), "rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""), "resultDigest": result.get("resultDigest", "")},
	}
	var file := FileAccess.open("user://scavenge_input_log.json", FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()


func _try_post_kernel_reward(result: Dictionary) -> void:
	## Desktop vertical slice: score → sidecar minigame-reward → kernel produce.
	if _offline_copy or _sidecar == null or not _sidecar.is_desktop():
		return
	var host_id: String = Last100ScavengeDemoState.host_minigame_id_for(
		str(result.get("gameId", "scavenge-sweep"))
	)
	if host_id == "":
		return
	if _reward_binding.get("valid") != true:
		if reward_label:
			reward_label.text = "Bunker delivery unconfirmed."
		return
	_kernel_post_pending = true
	if reward_label:
		reward_label.text = (
			Last100ScavengeDemoState.reward_summary(result)
			+ " Posting host grant to desktop sidecar…"
		)
	if not _sidecar.apply_minigame_reward(host_id, int(result.get("score", 0)), _reward_binding):
		_kernel_post_pending = false
		if reward_label:
			reward_label.text = "Bunker delivery unconfirmed."


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if _reward_initial_pending:
		_reward_binding = _sidecar.reward_binding(snapshot)
		_reward_initial_pending = false
		_set_play_enabled(true)
		return
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	var score := int(_last_result.get("score", 0))
	var host_id := Last100ScavengeDemoState.HOST_SCAVENGE_ID
	var confirmed := _sidecar.reward_confirmed(snapshot, _reward_binding, host_id, score)
	var command: Variant = snapshot.get("command")
	var detail: Variant = command.get("detail") if command is Dictionary else null
	var rewards: Dictionary = detail.get("rewards", {}) if detail is Dictionary and detail.get("rewards") is Dictionary else {}
	if confirmed:
		Last100ScavengeDemoState.mark_kernel_applied(host_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(_last_result) + ("" if confirmed else " Bunker delivery unconfirmed.")
		reward_label.add_theme_color_override("font_color", COLOR_OK if confirmed else COLOR_BAD)


func _on_sidecar_unavailable(_message: String) -> void:
	if _reward_initial_pending:
		_reward_initial_pending = false
		_set_play_enabled(true)
	if _kernel_post_pending and reward_label:
		reward_label.text = "Bunker delivery unconfirmed."
		reward_label.add_theme_color_override("font_color", COLOR_BAD)
	_kernel_post_pending = false


func _on_sidecar_command_failed(message: String) -> void:
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	if reward_label:
		reward_label.text = (
			Last100ScavengeDemoState.reward_summary(_last_result)
			+ " Bunker delivery unconfirmed."
		)
		reward_label.add_theme_color_override("font_color", COLOR_BAD)


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	if _offline_copy:
		_refresh_offline()
		return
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


func _refresh_offline() -> void:
	_update_progress_counts()
	if _finished:
		status_label.text = "%s  Search complete. Return to the bunker with your haul." % _offline_outcome()
		_clear_lane_highlight()
		return
	var step := int(_state.get("step", 0))
	var remaining := int(_state.get("timeLimit", 8)) - step
	var spawn := SCAVENGE_V2.current_spawn(_state)
	var lane := int(spawn.get("lane", 0))
	var kind := str(spawn.get("kind", ""))
	var locations := ["Left", "Center", "Right"]
	var find := "food" if kind == "food" else ("spare parts" if kind == "spare-parts" else "unstable debris")
	var risk := "Sweeping debris costs 5 points; passing gains nothing." if kind == "hazard" else "A matching search adds %d points; other lanes and passing add none." % (10 if kind == "food" else 15)
	var tutorial := "TRAINING: Pass this hazard." if kind == "hazard" else "TRAINING: Search safely or spend a tool for a risky 50/50 attempt."
	var lead := tutorial if step == 0 else _offline_outcome()
	status_label.text = "%s  %d searches left · %s: %s. %s" % [lead, remaining, locations[lane], find, risk]
	progress_label.text += " · Tools %d/2" % int(_state.get("toolsRemaining", 0))
	if _risk_button:
		_risk_button.disabled = int(_state.get("toolsRemaining", 0)) <= 0 or kind == "hazard"
		_risk_button.tooltip_text = "Spend 1 expedition tool: 50% chance +25, otherwise −5."
	var buttons: Array[Button] = [lane0_button, lane1_button, lane2_button]
	for i in range(buttons.size()):
		buttons[i].text = locations[i] + (" · " + find if i == lane else " · clear")
		buttons[i].tooltip_text = "Search the %s lane." % locations[i].to_lower()
		Last100PresentationJuice.mark_suggested_button(buttons[i], step == 0 and i == lane and kind != "hazard", true)
	pass_button.text = "Pass"
	pass_button.tooltip_text = "Skip this search."
	Last100PresentationJuice.mark_suggested_button(pass_button, step == 0 and kind == "hazard", true)


func _offline_outcome() -> String:
	var resolutions: Array = _state.get("resolutions", [])
	if resolutions.is_empty():
		return ""
	var last: Dictionary = resolutions.back()
	if str(last.get("type", "")) == "risk":
		return "Risky search: +25 points." if int(last.get("points", 0)) > 0 else "Risky search failed: −5 points."
	match str(last.get("outcome", "")):
		"food": return "Food located: +10 toward the haul."
		"spare-parts": return "Spare parts located: +15 toward the haul."
		"hazard": return "Debris slowed the crew: −5 points."
		_: return "No find this search."


func _offline_haul_text(result: Dictionary, receipt: Dictionary = {}) -> String:
	var parts: Array[String] = []
	for reward in result.get("rewards", []):
		if reward is Dictionary and str(reward.get("kind", "")) == "resource":
			var name := "spare parts" if str(reward.get("resource", "")) == "spare-parts" else str(reward.get("resource", ""))
			parts.append("%s %s" % [str(reward.get("amount", 0)), name])
	var haul := ", ".join(parts) if not parts.is_empty() else "no supplies"
	var line := "Haul: %s · Score %s." % [haul, str(result.get("score", 0))]
	if str(receipt.get("status", "")) == "local_applied":
		var applied: Variant = receipt.get("chipDeltas")
		if applied is Dictionary:
			var changes: Array[String] = []
			for key in ["food", "water", "air", "power", "gold"]:
				var value: Variant = applied.get(key, 0)
				if value is int or value is float:
					var amount := int(value)
					if amount != 0:
						changes.append("%s %s%d" % [key, "+" if amount > 0 else "", amount])
			line += "\nApplied to bunker: " + (" · ".join(changes) if not changes.is_empty() else "no stock change") + "."
		else:
			line += "\nBunker change: not recorded."
	return line + " Field note: the crates still outnumber their lids."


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
	for button in [lane0_button, lane1_button, lane2_button, pass_button, _risk_button]:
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
	if _offline_copy:
		payload["rulesVersion"] = 2
	if kernel_ok and not Last100ScavengeDemoState.last_kernel_rewards.is_empty():
		payload["hostRewards"] = Last100ScavengeDemoState.last_kernel_rewards.duplicate(true)
	var path: String = "user://scavenge_input_log.json"
	var file: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
