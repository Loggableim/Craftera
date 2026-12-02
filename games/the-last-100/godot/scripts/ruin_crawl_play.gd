extends Control
## godot-presentation Ruin Crawl demo loop.
## Scores offline with Last100RuinCrawlRules.
## Desktop: posts minigame-reward to the Node sidecar so host ruin-crawl tiers
## produce into the live kernel (appliedToKernel true). Android / sidecar-down stay local.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have posted kernel grants via sidecar."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const COLOR_WARN := Last100ThemeTokens.FEEDBACK_HAZARD

@onready var status_label: Label = $Margin/Column/Status
@onready var progress_label: Label = $Margin/Column/Progress
@onready var reward_label: Label = $Margin/Column/Reward
@onready var enter_button: Button = $Margin/Column/ActionRow/EnterButton
@onready var skip_button: Button = $Margin/Column/ActionRow/SkipButton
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
	_state = Last100RuinCrawlRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_last_result = {}
	_kernel_post_pending = false
	_disable_auto_translate()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "RuinSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("ruin-crawl")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_set_play_enabled(true)
	_refresh()


func _disable_auto_translate() -> void:
	for node in [status_label, progress_label, reward_label, enter_button, skip_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if enter_button:
		enter_button.text = "Enter site"
		enter_button.tooltip_text = "Enter the current site. Hazard costs points."
	if skip_button:
		skip_button.text = "Skip"
		skip_button.tooltip_text = "Skip this site. Counts as zero points."
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP


func _on_enter_pressed() -> void:
	var step: int = int(_state.get("step", 0))
	_submit({"type": "enter", "site": step, "step": step})


func _on_skip_pressed() -> void:
	var step: int = int(_state.get("step", 0))
	_submit({"type": "skip", "site": step, "step": step})


func _on_close_pressed() -> void:
	var tree := get_tree()
	if tree:
		tree.change_scene_to_file(SCENE_BUNKER)


func _submit(input: Dictionary) -> void:
	if _finished:
		return
	_state = Last100RuinCrawlRules.apply_input(_state, input)
	_last_flash = _flash_from_last_resolution()
	_last_outcome_line = _outcome_line_from_last_resolution()
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, _last_flash if _last_flash != "neutral" else "")
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 6)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100RuinCrawlRules.finish(_state)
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
		str(result.get("gameId", "ruin-crawl"))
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
	var minigame_id: String = str(detail.get("minigameId", Last100ScavengeDemoState.HOST_RUIN_ID))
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
		status_label.text = "%sRuin Crawl complete · 0 sites remaining — %s" % [prefix, kernel_note]
		Last100PresentationJuice.clear_suggested_buttons([enter_button, skip_button])
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 6))
	var remaining: int = maxi(limit - step, 0)
	var site: Dictionary = Last100RuinCrawlRules.current_site(_state)
	var kind: String = str(site.get("kind", "?"))
	var body: String = "Site %s/%s · %s remaining — %s. Enter for loot or Skip." % [
		str(step + 1),
		str(limit),
		str(remaining),
		kind,
	]
	if _last_outcome_line != "":
		status_label.text = "%s · %s" % [_last_outcome_line, body]
	else:
		status_label.text = body
	_hint_site_actions(kind)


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
		var outcome: String = str(row.get("outcome", ""))
		if outcome == "skip" or outcome == "hazard" or outcome == "empty" or points <= 0:
			misses += 1
		else:
			hits += 1
	progress_label.text = "Loot hits %s · Skips/hazards %s · Running score %s" % [
		str(hits),
		str(misses),
		str(score),
	]


func _hint_site_actions(kind: String) -> void:
	## Suggest Skip on hazard, Enter on loot sites — presentation hint only.
	var prefer_skip: bool = kind == "hazard"
	if enter_button:
		if prefer_skip:
			enter_button.text = "Enter hazard"
			Last100PresentationJuice.mark_suggested_button(enter_button, false, true)
			enter_button.modulate = COLOR_BAD
		elif kind == "empty":
			enter_button.text = "Enter empty"
			Last100PresentationJuice.mark_suggested_button(enter_button, false, true)
			enter_button.modulate = COLOR_WARN
		else:
			enter_button.text = "→ Enter %s ★" % kind
			enter_button.tooltip_text = "Suggested: enter for %s loot. Presentation scoring only." % kind
			Last100PresentationJuice.mark_suggested_button(enter_button, true, false)
	if skip_button:
		if prefer_skip:
			skip_button.text = "→ Skip hazard ★"
			skip_button.tooltip_text = "Suggested: skip hazard. Presentation scoring only."
			Last100PresentationJuice.mark_suggested_button(skip_button, true, false)
		else:
			skip_button.text = "Skip"
			Last100PresentationJuice.mark_suggested_button(skip_button, false, true)


func _flash_from_last_resolution() -> String:
	var resolutions_raw: Variant = _state.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	if resolutions.is_empty():
		return "neutral"
	var last_raw: Variant = resolutions[resolutions.size() - 1]
	if typeof(last_raw) != TYPE_DICTIONARY:
		return "neutral"
	var last: Dictionary = last_raw
	var points: int = int(last.get("points", 0))
	if points > 0:
		return "ok"
	if str(last.get("outcome", "")) == "hazard":
		return "bad"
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
	var outcome: String = str(last.get("outcome", ""))
	var points: int = int(last.get("points", 0))
	if points > 0:
		return "LOOT +%s" % str(points)
	if outcome == "hazard":
		return "HAZARD"
	if outcome == "skip":
		return "SKIP"
	return "EMPTY"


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
	for button in [enter_button, skip_button]:
		if button:
			button.disabled = not enabled


func _write_input_log(result: Dictionary) -> void:
	var kernel_ok: bool = Last100ScavengeDemoState.last_applied_to_kernel
	var payload: Dictionary = {
		"gameId": "ruin-crawl",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": not kernel_ok,
		"appliedToKernel": kernel_ok,
		"hostMinigameId": Last100ScavengeDemoState.last_kernel_minigame_id if kernel_ok else "",
		"note": "Written by the Godot ruin-crawl demo.",
		"gdscriptResult": {
			"score": result.get("score", 0),
			"rewards": result.get("rewards", []),
			"transcriptDigest": result.get("transcriptDigest", ""),
			"resultDigest": result.get("resultDigest", ""),
		},
	}
	var file: FileAccess = FileAccess.open("user://ruin_crawl_input_log.json", FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()
