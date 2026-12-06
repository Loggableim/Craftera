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
const WORKSHOP_BG_ART := "res://assets/ui/generated/workshop/workshop_bg_aaa.png"

@onready var workbench := $Workbench

@onready var status_label: Label = $Margin/Column/Status
@onready var progress_label: Label = $Margin/Column/Progress
@onready var reward_label: Label = $Margin/Column/Reward
@onready var value0_button: Button = $Margin/Column/ActionRow/Value0Button
@onready var value1_button: Button = $Margin/Column/ActionRow/Value1Button
@onready var value2_button: Button = $Margin/Column/ActionRow/Value2Button
@onready var value3_button: Button = $Margin/Column/ActionRow/Value3Button
@onready var confirm_button: Button = $Margin/Column/CloseBar/ConfirmButton
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton

var _mobile_copy: bool = OS.has_feature("android")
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
var flash_rect: ColorRect
var _run_id := ""
var _save_error_phase := ""
var _committed_receipt: Dictionary = {}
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
	_install_backdrop_art()
	var title := get_node_or_null("Margin/Column/Title") as Label
	if title and ResourceLoader.exists("res://assets/fonts/SairaStencilOne-Regular.ttf", "FontFile"):
		title.add_theme_font_override("font", load("res://assets/fonts/SairaStencilOne-Regular.ttf") as Font)
	if progress_label and ResourceLoader.exists("res://assets/fonts/ShareTechMono-Regular.ttf", "FontFile"):
		progress_label.add_theme_font_override("font", load("res://assets/fonts/ShareTechMono-Regular.ttf") as Font)
	resized.connect(_fit_physical_controls)
	get_viewport().size_changed.connect(_fit_physical_controls)
	_fit_physical_controls()
	_seed = _resolve_run_seed()
	_state = Last100CacheCrackRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "CacheSidecarClient"
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	_reward_initial_pending = not _mobile_copy and _sidecar._is_desktop()
	add_child(_sidecar)
	if reward_label:
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_set_play_enabled(true)
	if _mobile_copy:
		_start_offline_run()
	_refresh()


func _install_backdrop_art() -> void:
	var margin := get_node_or_null("Margin") as Control
	var insert_at := margin.get_index() if margin != null else 1
	var tex: Texture2D = load(WORKSHOP_BG_ART) as Texture2D if ResourceLoader.exists(WORKSHOP_BG_ART, "Texture2D") else null
	if tex == null and FileAccess.file_exists(WORKSHOP_BG_ART):
		var img := Image.load_from_file(WORKSHOP_BG_ART)
		if img != null and not img.is_empty():
			tex = ImageTexture.create_from_image(img)
	if tex == null:
		return
	var bg := TextureRect.new()
	bg.name = "CacheBgArt"
	bg.texture = tex
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	bg.modulate = Color(1, 1, 1, 0.42)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)
	move_child(bg, insert_at)
	var scrim := ColorRect.new()
	scrim.name = "CacheBgScrim"
	scrim.color = Color(0.03, 0.04, 0.05, 0.65)
	scrim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(scrim)
	move_child(scrim, insert_at + 1)


func _fit_physical_controls() -> void:
	var visible_height := get_viewport().get_visible_rect().size.y
	var physical_height := float(get_window().size.y)
	var pixel_scale := physical_height / visible_height if visible_height > 0.0 and physical_height > 0.0 else 1.0
	# A detached SubViewport has no physical window scale; its caller controls that mapping.
	if get_viewport() is SubViewport:
		pixel_scale = 1.0
	var touch_size := maxf(72.0, ceil(48.0 / pixel_scale))
	var readable_size := int(clampf(ceil(14.0 / pixel_scale), 21, 30))
	for button in [value0_button, value1_button, value2_button, value3_button, confirm_button, close_button]:
		if button:
			button.custom_minimum_size = Vector2(touch_size, touch_size)
			button.add_theme_font_size_override("font_size", readable_size)
	for label in [$Margin/Column/Title, status_label, progress_label, reward_label]:
		if label:
			label.add_theme_font_size_override("font_size", readable_size)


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
		confirm_button.text = "Finish early" if _mobile_copy else "Confirm early"
		confirm_button.tooltip_text = "Leave the remaining dials unmatched and finish." if _mobile_copy else "Lock unset dials as misses and finish."
	if close_button:
		close_button.text = "Back to bunker" if _mobile_copy else CLOSE_LABEL
		close_button.tooltip_text = "Return to the bunker." if _mobile_copy else CLOSE_TIP


func _bind_value_caption(button: Button, value: int) -> void:
	if button == null:
		return
	button.text = "Set %s" % str(value)
	button.tooltip_text = ("Set this dial to %s.") % str(value)


func _on_value0_pressed() -> void:
	_submit_set(0)


func _on_value1_pressed() -> void:
	_submit_set(1)


func _on_value2_pressed() -> void:
	_submit_set(2)


func _on_value3_pressed() -> void:
	_submit_set(3)


func _on_confirm_pressed() -> void:
	if _reward_initial_pending:
		status_label.text = "Checking bunker connection…"
		return
	if _mobile_copy and not _save_error_phase.is_empty():
		_retry_save()
		return
	if _finished:
		return
	_state = Last100CacheCrackRules.apply_input(_state, {"type": "confirm"})
	_finish_round()


func _on_close_pressed() -> void:
	Last100PresentationJuice.change_scene(SCENE_BUNKER)


func _submit_set(value: int) -> void:
	var step: int = int(_state.get("step", 0))
	_submit({"type": "set", "dial": step, "value": value, "step": step})


func _submit(input: Dictionary) -> void:
	if _reward_initial_pending:
		status_label.text = "Checking bunker connection…"
		return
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
	if _mobile_copy:
		_commit_offline_finish()
		return
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	if reward_label:
		reward_label.text = _recovered_summary()
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 20 else COLOR_BAD)
		var audio := get_node_or_null("/root/Last100Audio")
		if audio and audio.has_method("reward"):
			audio.call("reward")
	_set_play_enabled(false)
	_try_post_kernel_reward(result)
	_refresh()


func _start_offline_run() -> void:
	if _run_id.is_empty():
		var bytes := Crypto.new().generate_random_bytes(16)
		if bytes.size() != 16:
			_show_save_error("id")
			return
		_run_id = "cache-" + bytes.hex_encode()
	var opened: Dictionary = Last100RunState.begin_cache_run(_run_id, _seed)
	if not bool(opened.get("ok", false)) or bool(opened.get("duplicate", false)):
		_show_save_error("start")
		return
	_save_error_phase = ""
	_finished = false
	_set_play_enabled(true)
	_disable_auto_translate()


func _show_save_error(phase: String) -> void:
	_save_error_phase = phase
	_finished = true
	_set_play_enabled(false)
	confirm_button.disabled = false
	confirm_button.text = "Retry saving"
	close_button.text = "Abandon and return" if phase == "finish" else "Back to bunker"
	reward_label.text = "No supplies were awarded. Retry saving or return to the bunker." if phase == "finish" else "Could not start: check storage and retry saving."
	reward_label.add_theme_color_override("font_color", COLOR_BAD)


func _retry_save() -> void:
	if _save_error_phase == "finish":
		_commit_offline_finish()
	else:
		_start_offline_run()
	_refresh()


func _commit_offline_finish() -> void:
	var committed: Dictionary = Last100RunState.commit_cache_run(_run_id, _last_result, _state.get("inputs", []))
	if not bool(committed.get("ok", false)):
		_show_save_error("finish")
		_refresh()
		return
	_committed_receipt = committed.get("receipt", {}).duplicate(true)
	_last_result = _committed_receipt.get("result", _last_result).duplicate(true)
	_save_error_phase = ""
	_set_play_enabled(false)
	close_button.text = "Back to bunker"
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
				"fuel": Last100ScavengeDemoState.presentation_fuel_bonus += int(reward.get("amount", 0))
		_write_input_log(_last_result)
		var audio := get_node_or_null("/root/Last100Audio")
		if audio and audio.has_method("reward"):
			audio.call("reward")
	var supplies: Array[String] = []
	for reward: Dictionary in _last_result.get("rewards", []):
		if int(reward.get("amount", 0)) > 0:
			supplies.append("%d %s" % [int(reward["amount"]), str(reward.get("resource", "")).replace("-", " ")])
	reward_label.text = "Recovered to local bag: " + " · ".join(supplies) if not supplies.is_empty() else "No supplies recovered this time."
	var deltas: Variant = _committed_receipt.get("chipDeltas")
	if deltas is Dictionary:
		var changes: Array[String] = []
		for key in Last100RunState.SURVIVAL_CHIP_KEYS:
			var amount := int(deltas.get(key, 0))
			if amount != 0:
				changes.append("%s %s%d" % [key, "+" if amount > 0 else "", amount])
		if not changes.is_empty():
			reward_label.text += "\nApplied to bunker: " + " · ".join(changes)
	else:
		reward_label.text += "\nBunker change: not recorded."
	reward_label.add_theme_color_override("font_color", COLOR_OK if int(_last_result.get("score", 0)) >= 20 else COLOR_BAD)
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
	if not bool(_reward_binding.get("valid", false)):
		if reward_label:
			reward_label.text = _recovered_summary() + " Bunker delivery unconfirmed."
		return
	_kernel_post_pending = true
	if reward_label:
		reward_label.text = "Waiting for bunker delivery confirmation…"
	if not _sidecar.apply_minigame_reward(host_id, int(result.get("score", 0)), _reward_binding):
		_kernel_post_pending = false
		if reward_label:
			reward_label.text = _recovered_summary() + " Bunker delivery unconfirmed."


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if _reward_initial_pending:
		_reward_binding = _sidecar.reward_binding(snapshot)
		_reward_initial_pending = false
		return
	if not _kernel_post_pending:
		return
	var cmd_raw: Variant = snapshot.get("command", {})
	var cmd: Dictionary = cmd_raw if cmd_raw is Dictionary else {}
	_kernel_post_pending = false
	var detail_raw: Variant = cmd.get("detail", {})
	var detail: Dictionary = detail_raw if detail_raw is Dictionary else {}
	var rewards_raw: Variant = detail.get("rewards", {})
	var rewards: Dictionary = rewards_raw if rewards_raw is Dictionary else {}
	var minigame_id: String = str(detail.get("minigameId", ""))
	var score: int = int(detail.get("score", -1))
	var confirmed: bool = _sidecar.reward_confirmed(snapshot, _reward_binding, Last100ScavengeDemoState.HOST_CACHE_ID, int(_last_result.get("score", -2)))
	if confirmed:
		Last100ScavengeDemoState.mark_kernel_applied(minigame_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = workbench.delivery_summary(rewards, true) if confirmed else _recovered_summary() + " Bunker delivery unconfirmed."
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 20 else COLOR_BAD)
	_refresh()


func _on_sidecar_unavailable(_message: String) -> void:
	_reward_initial_pending = false
	if _kernel_post_pending and reward_label:
		reward_label.text = _recovered_summary() + " Bunker delivery unconfirmed."
	_kernel_post_pending = false


func _on_sidecar_command_failed(_message: String) -> void:
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	if reward_label:
		reward_label.text = _recovered_summary() + " Bunker delivery unconfirmed."
		reward_label.add_theme_color_override("font_color", COLOR_BAD)


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	_update_progress_counts()
	_show_lock()
	if not _finished and reward_label:
		reward_label.text = "Match each dial for supplies; finishing early leaves the rest unmatched."
	if _finished:
		status_label.text = "Could not save this cache run." if _mobile_copy and not _save_error_phase.is_empty() else "Cache checked. Return to the bunker."
		_clear_value_highlight()
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 5))
	var target: int = Last100CacheCrackRules.current_target(_state)
	var outcome := "" if _last_outcome_line == "" else ("Match! " if _last_flash == "ok" else "No match. ")
	if step == 0:
		status_label.text = "%sDial 1/%d: choose %d ★." % [outcome, limit, target]
		_highlight_suggested_value(target)
	else:
		status_label.text = "%sDial %d/%d: match the notch on the tumbler." % [outcome, step + 1, limit]
		_clear_value_highlight()


func _show_lock() -> void:
	var states: Array[String] = []
	var values: Array[String] = []
	var resolutions: Array = _state.get("resolutions", [])
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 5))
	for i in range(limit):
		if i < resolutions.size():
			var resolution: Dictionary = resolutions[i]
			states.append("joined" if resolution.get("hit", false) else "missed")
			values.append(str(resolution["value"]))
		else:
			states.append("missed" if _finished else "next" if i == step else "unset")
			values.append("—")
	workbench.show_lock(-1 if _finished else Last100CacheCrackRules.current_target(_state), states, values)


func _update_progress_counts() -> void:
	if progress_label == null:
		return
	var hits: int = 0
	var misses: int = 0
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	for row_item in resolutions:
		if typeof(row_item) != TYPE_DICTIONARY:
			continue
		var row: Dictionary = row_item
		if bool(row.get("hit", false)):
			hits += 1
		else:
			misses += 1
	progress_label.text = "Matched %d · Unmatched %d" % [hits, misses]


func _recovered_summary() -> String:
	var supplies: Array[String] = []
	for key in Last100RunState.MATERIAL_KEYS:
		var count := int(Last100RunState.last_mats_gained.get(key, 0))
		if count > 0:
			supplies.append("%d %s" % [count, str(key).replace("-", " ")])
	return "Recovered to local bag: " + " · ".join(supplies) if not supplies.is_empty() else "No supplies recovered this time."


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
			button.tooltip_text = "Choose the shown number %s." % str(i)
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
		status_label.add_theme_color_override("font_color", COLOR_BAD if _mobile_copy and not _save_error_phase.is_empty() else (COLOR_OK if _last_flash != "bad" else COLOR_BAD))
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
