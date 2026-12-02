extends Control
## godot-presentation Ruin Crawl demo loop.
## Scores offline with Last100RuinCrawlRules. Rewards are presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Does not write the kernel."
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
var flash_rect: ColorRect


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100RuinCrawlRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_outcome_line = ""
	_disable_auto_translate()
	if reward_label:
		reward_label.text = "6 sites. Enter loot, skip hazards. Construction rewards are presentation-only — appliedToKernel false."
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
	_update_progress_counts()
	if _finished:
		var prefix: String = ("%s · " % _last_outcome_line) if _last_outcome_line != "" else ""
		status_label.text = "%sRuin Crawl complete · 0 sites remaining. Close returns to the bunker cutaway." % prefix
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
	var payload: Dictionary = {
		"gameId": "ruin-crawl",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": true,
		"appliedToKernel": false,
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
