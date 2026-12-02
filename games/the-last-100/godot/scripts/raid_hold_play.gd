extends Control
## godot-presentation Raid Hold demo loop.
## Scores offline with Last100RaidHoldRules. Rewards are presentation-only.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const SCENE_VICTORY := "res://scenes/victory.tscn"
const SCENE_GAME_OVER := "res://scenes/game_over.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Does not write the kernel."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Color(0.45, 0.78, 0.45, 1)
const COLOR_BAD := Color(0.85, 0.4, 0.35, 1)
const COLOR_WARN := Color(0.95, 0.82, 0.35, 1)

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


func _ready() -> void:
	_seed = DEFAULT_SEED
	_state = Last100RaidHoldRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_disable_auto_translate()
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_preview("raid-hold")
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if victory_button:
		victory_button.visible = false
		victory_button.disabled = true
	if game_over_button:
		game_over_button.visible = false
		game_over_button.disabled = true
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
		victory_button.tooltip_text = "Presentation stub after a held ridge. Not a kernel outcome."
	if game_over_button:
		game_over_button.text = "Game over"
		game_over_button.tooltip_text = "Presentation stub after a breach. Not a kernel outcome."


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
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 5)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100RaidHoldRules.finish(_state)
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	var score: int = int(result.get("score", 0))
	if reward_label:
		reward_label.text = Last100ScavengeDemoState.reward_summary(result)
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 50 else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	_set_play_enabled(false)
	if victory_button:
		victory_button.visible = score >= 50
		victory_button.disabled = score < 50
	if game_over_button:
		game_over_button.visible = score < 50
		game_over_button.disabled = score >= 50
	_refresh()


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	_update_progress_counts()
	if _finished:
		var score_hint: String = "held"
		var resolutions_raw: Variant = _state.get("resolutions", [])
		var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
		for row_item in resolutions:
			if typeof(row_item) == TYPE_DICTIONARY and str((row_item as Dictionary).get("outcome", "")) == "breach":
				score_hint = "breached"
				break
		status_label.text = "Raid Hold complete · ridge %s. Close, Victory, or Game over are presentation only." % score_hint
		return
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 5))
	var remaining: int = maxi(limit - step, 0)
	var wave: Dictionary = Last100RaidHoldRules.current_wave(_state)
	var pressure: int = int(wave.get("pressure", 1))
	status_label.text = "Wave %s/%s · %s remaining — pressure %s. Place turret, Reinforce, or Hold fire." % [
		str(step + 1),
		str(limit),
		str(remaining),
		str(pressure),
	]
	_hint_buttons(pressure)


func _hint_buttons(pressure: int) -> void:
	if turret_button:
		turret_button.modulate = COLOR_OK if pressure == 3 else COLOR_NEUTRAL
	if reinforce_button:
		reinforce_button.modulate = COLOR_OK if pressure == 2 else COLOR_NEUTRAL
	if hold_button:
		hold_button.modulate = COLOR_WARN if pressure == 1 else (COLOR_BAD if pressure == 3 else COLOR_NEUTRAL)


func _update_progress_counts() -> void:
	if progress_label == null:
		return
	var held: int = 0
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
			held += 1
	progress_label.text = "Held strong %s · Breaches %s · Running score %s" % [
		str(held),
		str(breaches),
		str(clampi(score, 0, 100)),
	]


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
	for button in [turret_button, reinforce_button, hold_button]:
		if button:
			button.disabled = not enabled


func _write_input_log(result: Dictionary) -> void:
	var payload: Dictionary = {
		"gameId": "raid-hold",
		"seed": _seed,
		"inputs": _state.get("inputs", []),
		"presentationOnly": true,
		"appliedToKernel": false,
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
