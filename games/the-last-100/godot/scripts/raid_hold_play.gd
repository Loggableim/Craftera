extends Control
## godot-presentation Raid Hold demo loop.
## Android scores locally with Last100RaidHoldRules.
## Desktop submits five inputs to the sidecar and waits for its defense result.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const SCENE_VICTORY := "res://scenes/victory.tscn"
const SCENE_GAME_OVER := "res://scenes/game_over.tscn"
const DEFAULT_SEED := "11"
const OFFLINE_GUIDANCE := "Reach 50 points to hold the ridge. Leaving now discards this defense. A breach causes more damage and lowers morale."
const DESKTOP_OUTBOX := "user://desktop_defense_outbox.json"
const DESKTOP_WAITING := "user://desktop_defense_waiting.json"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have posted kernel grants via sidecar."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const COLOR_WARN := Last100ThemeTokens.FEEDBACK_HAZARD
## Presentation win gate matching Victory / Game over stub unlock.
const HOLD_THRESHOLD := 50
const RAID_ICONS := {
	"threat": "res://assets/characters/kenney/platformer/soldier_idle.png",
	"place_turret": "res://assets/loot/items/weapons/turret_barrel.png",
	"reinforce": "res://assets/loot/items/weapons/door_shield_ram.png",
	"hold_fire": "res://assets/loot/items/gear/gas_mask.png",
}
const RAID_STAGE_ART := {
	1: "res://assets/ui/generated/raid/pressure_1_scouts.png",
	2: "res://assets/ui/generated/raid/pressure_2_barricade.png",
	3: "res://assets/ui/generated/raid/pressure_3_breach.png",
}

@onready var status_label: Label = $Margin/Column/Status
@onready var pressure_meter: ProgressBar = $Margin/Column/PressureMeter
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
var _offline_display: bool = false
var _offline_copy: bool = OS.has_feature("android")
var _run_id := ""
var _save_error_phase := ""
var _committed_receipt: Dictionary = {}
var _pressure_fill: StyleBoxFlat
var _desktop_mode := false
var _desktop_phase := "connecting"
var _desktop_error_stage := "connecting"
var _desktop_wave_id := ""
var _desktop_request_id := ""
var _desktop_result: Dictionary = {}
var _desktop_bunker_id := ""
var _desktop_session_epoch := ""
var _desktop_epoch_bound := false
var _desktop_needs_choice := false
var _discard_defense_button: Button
var _discard_defense_confirmation: ConfirmationDialog
var _receipt_button: Button
var _receipt_request: HTTPRequest
var _receipt_checking_snapshot := false
var _receipt_busy := false
var _receipt_stale := false
var _receipt_epoch := ""
var _receipt_outbox: Dictionary = {}
var _receipt_hash := ""
var _desktop_outbox: Dictionary = {}
var _leave_confirmation: Control
var _battle_stage: PanelContainer
var _battle_stage_art: TextureRect
var _battle_threat: Label
var _battle_result: Label
var _battle_response_icon: TextureRect
var _battle_threat_icon: TextureRect
var _offline_ammo_boost_pending := false
var _offline_ammo_boost_applied := false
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
	var title := get_node_or_null("Margin/Column/Title") as Label
	if title and ResourceLoader.exists("res://assets/fonts/SairaStencilOne-Regular.ttf", "FontFile"):
		title.add_theme_font_override("font", load("res://assets/fonts/SairaStencilOne-Regular.ttf") as Font)
	if progress_label and ResourceLoader.exists("res://assets/fonts/ShareTechMono-Regular.ttf", "FontFile"):
		progress_label.add_theme_font_override("font", load("res://assets/fonts/ShareTechMono-Regular.ttf") as Font)
	if victory_button:
		victory_button.visible = false
		victory_button.disabled = true
	if game_over_button:
		game_over_button.visible = false
		game_over_button.disabled = true
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_set_play_enabled(true)
	if _offline_copy:
		_enable_offline_display()
	else:
		_desktop_mode = true
		_desktop_needs_choice = FileAccess.file_exists(DESKTOP_WAITING)
		_setup_defense_discard()
		_setup_offline_stage()
		_setup_pressure_meter()
		if _battle_stage:
			_battle_stage.visible = false
		_desktop_request_id = "raid_" + Crypto.new().generate_random_bytes(16).hex_encode()
		_desktop_phase = "connecting"
		_set_play_enabled(false)
		_desktop_render()


func _setup_pressure_meter() -> void:
	if _pressure_fill != null:
		return
	_pressure_fill = StyleBoxFlat.new()
	pressure_meter.add_theme_stylebox_override("fill", _pressure_fill)
	var track := StyleBoxFlat.new()
	track.bg_color = Color("30363b")
	pressure_meter.add_theme_stylebox_override("background", track)


func _enable_offline_display() -> void:
	_desktop_mode = false
	_offline_display = true
	_setup_offline_stage()
	if _battle_stage:
		_battle_stage.visible = true
	_layout_offline_actions()
	if not get_viewport().size_changed.is_connected(_layout_offline_actions):
		get_viewport().size_changed.connect(_layout_offline_actions)
	_set_play_enabled(true)
	_setup_pressure_meter()
	status_label.add_theme_font_size_override("font_size", 19)
	progress_label.visible = true
	close_button.visible = true
	close_button.disabled = false
	close_button.text = "Leave defense"
	close_button.tooltip_text = "Return to the bunker. An unfinished defense is not saved."
	reward_label.text = OFFLINE_GUIDANCE
	_layout_offline_actions()
	_start_offline_run()
	_refresh()


func _raid_icon(path: String) -> Texture2D:
	if ResourceLoader.exists(path):
		return load(path) as Texture2D
	if FileAccess.file_exists(path):
		var img := Image.load_from_file(ProjectSettings.globalize_path(path))
		if img and not img.is_empty():
			return ImageTexture.create_from_image(img)
	return null


func _setup_offline_stage() -> void:
	if _battle_stage != null:
		return
	var column := $Margin/Column as VBoxContainer
	var row := turret_button.get_parent() as HBoxContainer
	row.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	reward_label.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	_battle_stage = PanelContainer.new()
	_battle_stage.name = "BattleStage"
	_battle_stage.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_battle_stage.custom_minimum_size.y = 96.0
	var frame := StyleBoxFlat.new()
	frame.bg_color = Color(0.05, 0.06, 0.07, 1.0)
	frame.border_color = Color("866c42")
	frame.set_border_width_all(2)
	frame.set_corner_radius_all(6)
	frame.set_content_margin_all(2.0)
	_battle_stage.add_theme_stylebox_override("panel", frame)
	column.add_child(_battle_stage)
	column.move_child(_battle_stage, row.get_index())
	var stage_layers := Control.new()
	stage_layers.name = "StageLayers"
	stage_layers.clip_contents = true
	stage_layers.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_battle_stage.add_child(stage_layers)
	_battle_stage_art = TextureRect.new()
	_battle_stage_art.name = "StageArt"
	_battle_stage_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_battle_stage_art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_battle_stage_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_battle_stage_art.texture = _raid_icon(str(RAID_STAGE_ART[1]))
	stage_layers.add_child(_battle_stage_art)
	_battle_stage_art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var scrim := PanelContainer.new()
	scrim.name = "StageScrim"
	scrim.anchor_left = 0.0
	scrim.anchor_top = 1.0
	scrim.anchor_right = 1.0
	scrim.anchor_bottom = 1.0
	scrim.offset_top = -104.0
	scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var scrim_box := StyleBoxFlat.new()
	scrim_box.bg_color = Color(0.03, 0.05, 0.06, 0.80)
	scrim_box.content_margin_left = 16.0
	scrim_box.content_margin_right = 16.0
	scrim_box.content_margin_top = 10.0
	scrim_box.content_margin_bottom = 10.0
	scrim.add_theme_stylebox_override("panel", scrim_box)
	stage_layers.add_child(scrim)
	var content := HBoxContainer.new()
	content.add_theme_constant_override("separation", 14)
	scrim.add_child(content)
	_battle_threat_icon = TextureRect.new()
	_battle_threat_icon.name = "ThreatIcon"
	_battle_threat_icon.custom_minimum_size = Vector2(72, 72)
	_battle_threat_icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_battle_threat_icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_battle_threat_icon.texture = _raid_icon(RAID_ICONS["threat"])
	_battle_threat_icon.visible = _battle_stage_art.texture == null
	content.add_child(_battle_threat_icon)
	var words := VBoxContainer.new()
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	words.alignment = BoxContainer.ALIGNMENT_CENTER
	content.add_child(words)
	_battle_threat = Label.new()
	_battle_threat.name = "BattleThreat"
	_battle_threat.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_battle_threat.add_theme_color_override("font_color", Color("ffd18a"))
	words.add_child(_battle_threat)
	_battle_result = Label.new()
	_battle_result.name = "BattleResult"
	_battle_result.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_battle_result.add_theme_color_override("font_color", Color("f4f0e2"))
	words.add_child(_battle_result)
	_battle_response_icon = TextureRect.new()
	_battle_response_icon.name = "ResponseIcon"
	_battle_response_icon.custom_minimum_size = Vector2(76, 76)
	_battle_response_icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_battle_response_icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	content.add_child(_battle_response_icon)
	for pair in [[turret_button, "place_turret"], [reinforce_button, "reinforce"], [hold_button, "hold_fire"]]:
		var button: Button = pair[0]
		button.icon = _raid_icon(RAID_ICONS[pair[1]])
		button.expand_icon = true
		button.add_theme_constant_override("icon_max_width", 52)
		button.icon_alignment = HORIZONTAL_ALIGNMENT_LEFT
		button.tooltip_text = "Choose this response to the current wave."


func _layout_offline_actions() -> void:
	if not _offline_display:
		return
	var window := get_window()
	var logical_y := get_viewport().get_visible_rect().size.y
	var physical_y := float(window.size.y) if window and window.size.y > 0 else logical_y
	var scale := logical_y / maxf(physical_y, 1.0)
	var touch := maxf(64.0, ceilf(48.0 * scale))
	var font := maxi(18, ceili(13.0 * scale))
	for button in [turret_button, reinforce_button, hold_button, close_button]:
		button.custom_minimum_size.y = touch
		button.add_theme_font_size_override("font_size", font)
	for label in [$Margin/Column/Title, status_label, progress_label, reward_label, _battle_threat, _battle_result]:
		if label:
			label.add_theme_font_size_override("font_size", font)


func _disable_auto_translate() -> void:
	for node in [
		status_label, progress_label, reward_label,
		turret_button, reinforce_button, hold_button,
		close_button, victory_button, game_over_button,
	]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if turret_button:
		turret_button.text = "Place turret (P3)"
		turret_button.tooltip_text = "Best vs rush (pressure 3). Spends ammo focus."
	if reinforce_button:
		reinforce_button.text = "Reinforce (P2)"
		reinforce_button.tooltip_text = "Best vs sustained (pressure 2). Spends scrap focus."
	if hold_button:
		hold_button.text = "Hold fire (P1)"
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
	if _offline_display and not _finished:
		_show_leave_confirmation()
		return
	if _desktop_mode and _desktop_phase == "error":
		_retry_desktop()
		return
	Last100PresentationJuice.change_scene(SCENE_BUNKER)


func _show_leave_confirmation() -> void:
	if _leave_confirmation == null:
		_leave_confirmation = Control.new()
		_leave_confirmation.name = "LeaveRaidConfirmation"
		_leave_confirmation.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		_leave_confirmation.mouse_filter = Control.MOUSE_FILTER_STOP
		add_child(_leave_confirmation)
		var backdrop := ColorRect.new()
		backdrop.color = Color(0, 0, 0, 0.78)
		backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		_leave_confirmation.add_child(backdrop)
		var panel := PanelContainer.new()
		panel.set_anchors_preset(Control.PRESET_CENTER)
		panel.offset_left = -360
		panel.offset_right = 360
		panel.offset_top = -130
		panel.offset_bottom = 130
		_leave_confirmation.add_child(panel)
		var column := VBoxContainer.new()
		column.add_theme_constant_override("separation", 14)
		panel.add_child(column)
		var message := Label.new()
		message.text = "Leave this defense?\nThe current defense will be discarded."
		message.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		message.size_flags_vertical = Control.SIZE_EXPAND_FILL
		message.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		column.add_child(message)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		column.add_child(row)
		var cancel := Button.new()
		cancel.name = "CancelLeave"
		cancel.text = "Keep defending"
		cancel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(cancel)
		cancel.pressed.connect(func(): _leave_confirmation.hide())
		var confirm := Button.new()
		confirm.name = "ConfirmLeave"
		confirm.text = "Leave defense"
		confirm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(confirm)
		confirm.pressed.connect(func(): Last100PresentationJuice.change_scene(SCENE_BUNKER))
	var touch := maxf(64.0, ceilf(48.0 * get_viewport().get_visible_rect().size.y / maxf(float(get_window().size.y), 1.0)))
	for button_name in ["CancelLeave", "ConfirmLeave"]:
		var button := _leave_confirmation.find_child(button_name, true, false) as Button
		button.custom_minimum_size.y = touch
	_leave_confirmation.show()
	(_leave_confirmation.find_child("CancelLeave", true, false) as Button).grab_focus()


func _on_victory_pressed() -> void:
	if _offline_display and not _save_error_phase.is_empty():
		_retry_offline_save()
		return
	if _desktop_mode:
		if _desktop_phase in ["confirmed", "unanswered", "ready"]:
			_start_new_desktop_wave()
		else:
			Last100PresentationJuice.change_scene(SCENE_BUNKER)
		return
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
	if _finished or (_desktop_mode and _desktop_phase != "playing"):
		return
	var next_state := Last100RaidHoldRules.apply_input(_state, input)
	if _desktop_mode:
		var inputs: Array = next_state.get("inputs", [])
		if inputs.size() != int(_state.get("step", 0)) + 1:
			return
		var prior := _desktop_outbox.duplicate(true)
		_desktop_outbox["inputs"] = inputs.duplicate(true)
		_desktop_outbox["status"] = "submitting" if inputs.size() == 5 else "playing"
		if not _save_desktop_outbox():
			_desktop_outbox = prior
			_desktop_fail("connecting", "Could not save your action. Reconnect before retrying.")
			return
	_state = next_state
	if _offline_display and str(input.get("type", "")) == "place_turret" \
			and not _offline_ammo_boost_pending \
			and Last100RunState.material_amount("ammunition") > 0:
		_offline_ammo_boost_pending = true
	_last_flash = _flash_from_last_resolution()
	_last_outcome_line = _outcome_line_from_last_resolution()
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, _last_flash if _last_flash != "neutral" else "")
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 5)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	if _desktop_mode:
		_desktop_phase = "submitting"
		_set_play_enabled(false)
		_desktop_render()
		_post_desktop_finish()
		return
	var result: Dictionary = Last100RaidHoldRules.finish(_state)
	_last_result = result.duplicate(true)
	if _offline_display:
		_commit_offline_finish()
		return
	Last100RunState.ensure_loaded()
	var morale_before := Last100RunState.morale
	Last100ScavengeDemoState.record_finish(result)
	_write_input_log(result)
	var score: int = int(result.get("score", 0))
	var held: bool = score >= HOLD_THRESHOLD
	if reward_label:
		if _offline_display:
			_show_offline_rewards(morale_before)
		else:
			var gate: String = "HELD ridge (score %s ≥ %s)" % [str(score), str(HOLD_THRESHOLD)] if held else "BREACHED (score %s < %s)" % [str(score), str(HOLD_THRESHOLD)]
			reward_label.text = "%s — %s" % [gate, Last100ScavengeDemoState.reward_summary(result)]
		reward_label.add_theme_color_override("font_color", COLOR_OK if held else COLOR_BAD)
		if not _offline_display:
			Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, "ok" if held else "bad")
	_set_play_enabled(false)
	if victory_button and not _offline_display:
		victory_button.visible = held
		victory_button.disabled = not held
		if held:
			victory_button.text = "Victory — held ≥%s" % str(HOLD_THRESHOLD)
	if game_over_button and not _offline_display:
		game_over_button.visible = not held
		game_over_button.disabled = held
		if not held:
			game_over_button.text = "Game over — below %s" % str(HOLD_THRESHOLD)
	_try_post_kernel_reward(result)
	_refresh()


## A local raid is paid only after its verified result and receipt are saved.
func _start_offline_run() -> void:
	if _run_id.is_empty():
		var bytes := Crypto.new().generate_random_bytes(16)
		if bytes.size() != 16:
			_show_offline_save_error("id")
			return
		_run_id = "raid-" + bytes.hex_encode()
	var opened: Dictionary = Last100RunState.begin_raid_run(_run_id, _seed)
	if not bool(opened.get("ok", false)) or bool(opened.get("duplicate", false)):
		_show_offline_save_error("start")
		return
	_save_error_phase = ""
	_finished = false
	_offline_ammo_boost_pending = false
	_offline_ammo_boost_applied = false
	victory_button.hide()
	victory_button.disabled = true
	close_button.text = "Leave defense"
	reward_label.text = OFFLINE_GUIDANCE
	reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	_set_play_enabled(true)


func _show_offline_save_error(phase: String) -> void:
	_save_error_phase = phase
	_finished = true
	_set_play_enabled(false)
	victory_button.text = "Retry saving"
	victory_button.visible = true
	victory_button.disabled = false
	close_button.text = "Abandon and return" if phase == "finish" else "Return to bunker"
	reward_label.text = "No raid outcome or supplies were saved. Retry saving or return to the bunker." if phase == "finish" else "Could not start the raid. Check storage and retry saving."
	reward_label.add_theme_color_override("font_color", COLOR_BAD)
	_refresh()


func _retry_offline_save() -> void:
	if _save_error_phase == "finish":
		_commit_offline_finish()
	else:
		_start_offline_run()
	_refresh()


func _commit_offline_finish() -> void:
	var committed: Dictionary = Last100RunState.commit_raid_run(_run_id, _last_result, _state.get("inputs", []))
	if not bool(committed.get("ok", false)):
		_show_offline_save_error("finish")
		return
	_committed_receipt = committed.get("receipt", {}).duplicate(true)
	_last_result = _committed_receipt.get("result", {}).duplicate(true)
	_save_error_phase = ""
	victory_button.hide()
	victory_button.disabled = true
	close_button.text = "Return to bunker"
	_set_play_enabled(false)
	Last100ScavengeDemoState.last_result = _last_result.duplicate(true)
	Last100ScavengeDemoState.has_result = true
	Last100ScavengeDemoState.last_applied_to_kernel = false
	Last100ScavengeDemoState.last_kernel_minigame_id = ""
	Last100ScavengeDemoState.last_kernel_rewards = {}
	if not bool(committed.get("duplicate", false)):
		for reward: Dictionary in _last_result.get("rewards", []):
			if str(reward.get("resource", "")) == "spare-parts":
				Last100ScavengeDemoState.presentation_scrap_bonus += int(reward.get("amount", 0))
		if _offline_ammo_boost_pending:
			var before_mats := Last100RunState.materials.duplicate(true)
			var before_chips := Last100RunState.survival_chips.duplicate(true)
			var before_deltas := Last100RunState.last_chip_deltas.duplicate(true)
			var before_morale := Last100RunState.morale
			if Last100RunState.spend_materials({"ammunition": 1}):
				Last100RunState.bump_morale(2.0)
				if Last100RunState.save():
					_offline_ammo_boost_applied = true
					_offline_ammo_boost_pending = false
				else:
					Last100RunState.materials = before_mats
					Last100RunState.survival_chips = before_chips
					Last100RunState.last_chip_deltas = before_deltas
					Last100RunState.morale = before_morale
		_write_input_log(_last_result)
	_show_committed_raid_rewards()
	var held := int(_last_result.get("score", 0)) >= HOLD_THRESHOLD
	reward_label.add_theme_color_override("font_color", COLOR_OK if held else COLOR_BAD)
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, "ok" if held else "bad")
	_refresh()
	close_button.grab_focus()


func _show_committed_raid_rewards() -> void:
	var rewards := PackedStringArray()
	for row: Dictionary in _last_result.get("rewards", []):
		var resource := str(row.get("resource", ""))
		if resource == "spare-parts":
			rewards.append("Spare parts +%d" % int(row.get("amount", 0)))
		elif resource == "ammunition":
			rewards.append("Ammo +%d" % int(row.get("amount", 0)))
	var loot := "No supplies recovered" if rewards.is_empty() else " · ".join(rewards)
	var morale_delta := float(_committed_receipt.get("moraleDelta", 0)) + (2.0 if _offline_ammo_boost_applied else 0.0)
	reward_label.text = "Morale %+.0f · Bunker scar %d/%d\n%s" % [
		morale_delta, int(_committed_receipt.get("scar", 0)), Last100RunState.SCAR_MAX, loot,
	]
	if _offline_ammo_boost_applied:
		reward_label.text += "\nSpent 1 ammunition · Turret fire boost!"


func _show_offline_rewards(morale_before: float) -> void:
	var delta := Last100RunState.morale - morale_before
	var rewards := PackedStringArray()
	var parts := int(Last100RunState.last_mats_gained.get("spare-parts", 0))
	var ammo := int(Last100RunState.last_mats_gained.get("ammunition", 0))
	if parts > 0:
		rewards.append("Spare parts +%d" % parts)
	if ammo > 0:
		rewards.append("Ammo +%d" % ammo)
	var loot := "No supplies recovered" if rewards.is_empty() else " · ".join(rewards)
	reward_label.text = "Morale %+.0f · Bunker scar %d/%d\n%s" % [
		delta, Last100RunState.bunker_scar_level, Last100RunState.SCAR_MAX, loot,
	]


func _try_post_kernel_reward(_result: Dictionary) -> void:
	## Retained for callers of the legacy local flow; defense never posts score loot.
	return


func _save_desktop_outbox() -> bool:
	var path := DESKTOP_OUTBOX + ".tmp"
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return false
	var written := file.store_string(JSON.stringify(_desktop_outbox))
	file.flush()
	var error := file.get_error()
	file.close()
	if written and error == OK and DirAccess.rename_absolute(path, DESKTOP_OUTBOX) == OK:
		return true
	DirAccess.remove_absolute(path)
	return false


func _clear_desktop_outbox() -> void:
	if FileAccess.file_exists(DESKTOP_OUTBOX):
		DirAccess.remove_absolute(DESKTOP_OUTBOX)
	_desktop_outbox = {}


func _setup_defense_discard() -> void:
	_discard_defense_button = Button.new()
	_discard_defense_button.name = "DiscardDefenseRequest"
	_discard_defense_button.text = "Discard unconfirmed request…"
	_discard_defense_button.custom_minimum_size.y = 48
	_discard_defense_button.visible = false
	$Margin/Column.add_child(_discard_defense_button)
	$Margin/Column.move_child(_discard_defense_button, $Margin/Column/CloseBar.get_index())
	_discard_defense_confirmation = ConfirmationDialog.new()
	_discard_defense_confirmation.name = "ConfirmDiscardDefense"
	_discard_defense_confirmation.title = "Discard unconfirmed defense?"
	_discard_defense_confirmation.dialog_text = "The previous defense may already have affected the bunker. Discard its saved request and check the current host state before starting another."
	add_child(_discard_defense_confirmation)
	_discard_defense_button.pressed.connect(func(): _discard_defense_confirmation.popup_centered())
	_discard_defense_confirmation.confirmed.connect(_discard_defense_request)
	_receipt_button = Button.new()
	_receipt_button.name = "CheckDefenseReceipt"
	_receipt_button.text = "Check current defense record"
	_receipt_button.custom_minimum_size.y = 48
	_receipt_button.visible = false
	$Margin/Column.add_child(_receipt_button)
	$Margin/Column.move_child(_receipt_button, $Margin/Column/CloseBar.get_index())
	_receipt_button.pressed.connect(_check_defense_receipt)
	_receipt_request = HTTPRequest.new()
	_receipt_request.name = "DefenseReceiptRequest"
	_receipt_request.timeout = 5.0
	add_child(_receipt_request)
	_receipt_request.request_completed.connect(_on_defense_receipt_completed)


func _defense_input_hash(saved: Dictionary) -> String:
	var inputs: Variant = saved.get("inputs")
	if not inputs is Array or inputs.size() != 5:
		return ""
	var rows: PackedStringArray = []
	for i in range(5):
		var row: Variant = inputs[i]
		if not row is Dictionary or str(row.get("type", "")) not in Last100RaidHoldRules.CHOICES:
			return ""
		var step: Variant = row.get("step")
		var wave: Variant = row.get("wave")
		if not (step is int or step is float) or not (wave is int or wave is float) or step != i or wave != i:
			return ""
		rows.append("{\"type\":%s,\"step\":%d,\"wave\":%d}" % [JSON.stringify(str(row.type)), i, i])
	return ("[" + ",".join(rows) + "]").sha256_text()


func _check_defense_receipt() -> void:
	if not _desktop_mode or _desktop_phase != "error" or _desktop_error_stage != "locked" or _desktop_outbox.is_empty() or _receipt_busy or _receipt_checking_snapshot:
		return
	_receipt_outbox = _desktop_outbox.duplicate(true)
	_receipt_hash = _defense_input_hash(_receipt_outbox) if _receipt_outbox.get("status") == "submitting" else ""
	if _receipt_outbox.get("status") == "submitting" and _receipt_hash == "":
		reward_label.text = "Defense unconfirmed. Saved actions are invalid; record cannot be checked."
		return
	_receipt_checking_snapshot = true
	reward_label.text = "Checking the current bunker record…"
	_desktop_render()
	_sidecar.refresh_snapshot()


func _request_defense_receipt(snapshot: Dictionary) -> void:
	var defense: Variant = snapshot.get("defense")
	var epoch: Variant = snapshot.get("sessionEpoch")
	if not defense is Dictionary or defense.get("persistent") != true or defense.get("bunkerId") != _receipt_outbox.get("bunkerId") or not epoch is String or epoch == "" or _desktop_outbox != _receipt_outbox:
		reward_label.text = "Defense unconfirmed. Current record could not be checked."
		_desktop_render()
		return
	var request_id := str(_receipt_outbox.get("requestId", ""))
	var wave_id := str(_receipt_outbox.get("waveId", ""))
	if request_id == "":
		reward_label.text = "Defense unconfirmed. Saved request identity is unavailable."
		_desktop_render()
		return
	_receipt_epoch = epoch
	_receipt_stale = false
	_receipt_busy = true
	var url := "%s/defense-receipt?bunkerId=%s&requestId=%s" % [_sidecar.base_url, str(defense.bunkerId).uri_encode(), request_id.uri_encode()]
	if wave_id != "":
		url += "&waveId=" + wave_id.uri_encode()
	if _receipt_hash != "":
		url += "&inputHash=" + _receipt_hash.uri_encode()
	_desktop_render()
	var error := _receipt_request.request(url)
	if error != OK:
		_receipt_busy = false
		_desktop_render()
		reward_label.text = "Defense unconfirmed. Current record could not be checked."


func _on_defense_receipt_completed(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if not _receipt_busy:
		return
	_receipt_busy = false
	var data: Variant = JSON.parse_string(body.get_string_from_utf8())
	var valid: bool = result == HTTPRequest.RESULT_SUCCESS and code == 200 and data is Dictionary and data.get("ok") == true \
		and not _receipt_stale and _desktop_phase == "error" and _desktop_error_stage == "locked" \
		and _desktop_outbox == _receipt_outbox and data.get("bunkerId") == _receipt_outbox.get("bunkerId") and data.get("sessionEpoch") == _receipt_epoch
	if not valid:
		_desktop_render()
		reward_label.text = "Defense unconfirmed. Current record could not be checked."
		return
	var start: Variant = data.get("start")
	var wave := str(_receipt_outbox.get("waveId", ""))
	var start_matches: bool = start is Dictionary and start.get("requestId") == _receipt_outbox.get("requestId") and (wave == "" or start.get("waveId") == wave)
	var finish: Variant = data.get("finish")
	var outcome: Variant = finish.get("result") if finish is Dictionary else null
	if start_matches and _receipt_hash != "" and finish is Dictionary and finish.get("waveId") == wave and finish.get("inputHash") == _receipt_hash and outcome is Dictionary and outcome.get("waveId") == wave and outcome.get("inputHash") == _receipt_hash and outcome.get("reason") != "unanswered":
		if FileAccess.file_exists(DESKTOP_OUTBOX) and DirAccess.remove_absolute(ProjectSettings.globalize_path(DESKTOP_OUTBOX)) != OK:
			_desktop_render()
			reward_label.text = "Defense confirmed in the current record, but the saved request could not be cleared."
			return
		_desktop_outbox = {}
		_desktop_result = outcome.duplicate(true)
		_desktop_bunker_id = str(_receipt_outbox.get("bunkerId", ""))
		_desktop_session_epoch = _receipt_epoch
		_desktop_epoch_bound = true
		_desktop_phase = "confirmed"
		_desktop_render()
		return
	var unanswered: Variant = data.get("unanswered")
	_desktop_render()
	if start_matches and unanswered is Dictionary and unanswered.get("waveId") == wave:
		reward_label.text = "The attack struck unanswered. Your saved actions remain unconfirmed."
	elif start_matches:
		reward_label.text = "Start found in the current bunker. Saved actions remain unconfirmed."
	else:
		reward_label.text = "No matching record in the current bunker. Earlier defense remains unconfirmed."


func _discard_defense_request() -> void:
	if not _desktop_mode or _desktop_phase != "error" or _desktop_error_stage != "locked" or _receipt_busy or _receipt_checking_snapshot or not FileAccess.file_exists(DESKTOP_OUTBOX):
		return
	# Persist the explicit-choice barrier before deleting the recovery data.
	var temp := DESKTOP_WAITING + ".tmp"
	var file := FileAccess.open(temp, FileAccess.WRITE)
	if file == null:
		_desktop_fail("locked", "Could not save the defense review marker. Request retained.")
		return
	file.store_string("{\"needsChoice\":true}")
	file.flush()
	var write_error := file.get_error()
	file.close()
	if write_error != OK or DirAccess.rename_absolute(ProjectSettings.globalize_path(temp), ProjectSettings.globalize_path(DESKTOP_WAITING)) != OK:
		DirAccess.remove_absolute(ProjectSettings.globalize_path(temp))
		_desktop_fail("locked", "Could not save the defense review marker. Request retained.")
		return
	if DirAccess.remove_absolute(ProjectSettings.globalize_path(DESKTOP_OUTBOX)) != OK:
		_desktop_fail("locked", "Could not discard the saved defense. Request retained.")
		return
	_desktop_outbox = {}
	_desktop_needs_choice = true
	_desktop_epoch_bound = false
	_desktop_bunker_id = ""
	_desktop_phase = "connecting"
	_desktop_render()
	_sidecar.refresh_snapshot()


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if not _desktop_mode:
		return
	if _receipt_checking_snapshot:
		if snapshot.get("command") is Dictionary:
			return
		_receipt_checking_snapshot = false
		_request_defense_receipt(snapshot)
		return
	if _receipt_busy:
		var observed_defense: Variant = snapshot.get("defense")
		if snapshot.get("sessionEpoch") != _receipt_epoch or not observed_defense is Dictionary or observed_defense.get("bunkerId") != _receipt_outbox.get("bunkerId"):
			_receipt_stale = true
	# A late command response cannot stand in for the fresh GET after discard.
	if _desktop_needs_choice and _desktop_phase == "connecting" and snapshot.get("command") is Dictionary:
		return
	if _desktop_phase == "error" and _desktop_error_stage == "locked":
		return
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	var incoming_epoch: String = raw_epoch if raw_epoch is String else ""
	if _desktop_epoch_bound and incoming_epoch != _desktop_session_epoch:
		_desktop_fail("locked", "Bunker session changed. Defense unconfirmed; return to the bunker.")
		return
	var defense_raw: Variant = snapshot.get("defense", null)
	if not defense_raw is Dictionary or not defense_raw.has("pending"):
		_desktop_fail(_desktop_phase if _desktop_phase in ["starting", "submitting"] else "connecting", "Host defense state is incomplete.")
		return
	var defense: Dictionary = defense_raw
	var bunker_raw: Variant = defense.get("bunkerId", null)
	if not bunker_raw is String or str(bunker_raw).strip_edges() == "":
		_desktop_fail("connecting", "Host bunker identity is missing; safe recovery is unavailable.")
		return
	var bunker := str(bunker_raw)
	if defense.get("persistent", false) != true:
		_desktop_fail("locked", "A persistent host checkpoint is required for safe recovery.")
		return
	if _desktop_bunker_id != "" and bunker != _desktop_bunker_id:
		_desktop_fail("locked", "The host bunker changed; no action was sent.")
		return
	if _desktop_phase == "ready" and defense.get("pending") is Dictionary:
		_desktop_fail("locked", "An open host wave has no matching local recovery data. No new wave started.")
		return
	var cmd: Dictionary = snapshot.get("command", {}) if snapshot.get("command", {}) is Dictionary else {}
	var command_type := str(cmd.get("type", ""))
	if _desktop_phase == "error" and _desktop_error_stage == "submitting" and command_type == "":
		_show_unanswered(defense, _desktop_wave_id)
		return
	if _desktop_phase == "connecting":
		_desktop_connect(bunker, defense, incoming_epoch)
	elif _desktop_phase == "starting" and command_type == "start-defense":
		var detail: Dictionary = cmd.get("detail", {}) if cmd.get("detail", {}) is Dictionary else {}
		var pending: Variant = defense.get("pending")
		if bool(cmd.get("ok", false)) and pending is Dictionary and str(detail.get("waveId", "")) == str(pending.get("waveId", "")):
			_desktop_begin(pending)
		elif bool(cmd.get("ok", false)) and _show_existing_host_result(defense, str(detail.get("waveId", ""))):
			return
		else:
			_desktop_fail("starting", "Wave identity was not confirmed.")
	elif _desktop_phase == "submitting" and command_type == "finish-defense":
		if not bool(cmd.get("ok", false)):
			_desktop_fail("submitting", "Host did not confirm these actions.")
			return
		var result: Variant = defense.get("lastResult")
		if not result is Dictionary or str(result.get("waveId", "")) != _desktop_wave_id:
			_desktop_fail("submitting", "Host did not confirm this wave.")
			return
		if str(result.get("reason", "")) == "unanswered":
			_show_existing_host_result(defense, _desktop_wave_id)
			return
		if not (result.get("damage") is int or result.get("damage") is float) \
				or not (result.get("integrityAfter") is int or result.get("integrityAfter") is float) \
				or not (result.get("score") is int or result.get("score") is float):
			_desktop_fail("submitting", "Host result is incomplete.")
			return
		_desktop_result = result.duplicate(true)
		_clear_desktop_outbox()
		_desktop_phase = "confirmed"
		_desktop_render()


func _desktop_connect(bunker: String, defense: Dictionary, epoch: String = "") -> void:
	_desktop_bunker_id = bunker
	_desktop_session_epoch = epoch
	_desktop_epoch_bound = true
	var exists := FileAccess.file_exists(DESKTOP_OUTBOX)
	if _desktop_needs_choice:
		if exists:
			_desktop_fail("locked", "A saved defense request still needs review. No new wave started.")
		elif defense.get("pending") is Dictionary:
			_desktop_fail("locked", "An open host wave has no matching local recovery data. No new wave started.")
		else:
			_desktop_phase = "ready"
			_set_play_enabled(false)
			_desktop_render()
		return
	if exists:
		var file := FileAccess.open(DESKTOP_OUTBOX, FileAccess.READ)
		var raw: Variant = JSON.parse_string(file.get_as_text()) if file else null
		if not raw is Dictionary or int(raw.get("version", 0)) != 1:
			_desktop_fail("locked", "Saved defense recovery data is invalid.")
			return
		_desktop_outbox = raw
		var saved_epoch: Variant = raw.get("sessionEpoch")
		if (epoch != "" and (not saved_epoch is String or saved_epoch != epoch)) or (epoch == "" and raw.has("sessionEpoch")):
			_desktop_fail("locked", "Saved defense belongs to another session. Defense unconfirmed; return to the bunker.")
			return
		if str(raw.get("bunkerId", "")) != bunker:
			_desktop_fail("locked", "Saved defense belongs to another bunker.")
			return
		_desktop_request_id = str(raw.get("requestId", ""))
		if _desktop_request_id == "":
			_desktop_fail("locked", "Saved defense request is missing.")
			return
		var wave_id := str(raw.get("waveId", ""))
		if wave_id != "" and _show_unanswered(defense, wave_id):
			return
		var status := str(raw.get("status", ""))
		if status == "starting":
			_post_desktop_start()
			return
		if status not in ["playing", "submitting"] or wave_id == "" or not _restore_desktop_state(raw):
			_desktop_fail("locked", "Saved defense recovery data is invalid.")
			return
		var pending: Variant = defense.get("pending")
		var last: Variant = defense.get("lastResult")
		var matches_pending := pending is Dictionary and str(pending.get("waveId", "")) == wave_id and str(pending.get("seed", "")) == _seed
		if matches_pending and pending.get("board", null) is Dictionary:
			matches_pending = JSON.stringify(pending["board"]) == JSON.stringify(raw.get("board", null))
		var matches_last := last is Dictionary and str(last.get("waveId", "")) == wave_id
		if status == "submitting" and (matches_pending or matches_last) and (_state.get("inputs", []) as Array).size() == 5:
			_post_desktop_finish()
		elif status == "playing" and matches_pending and (_state.get("inputs", []) as Array).size() < 5:
			_desktop_phase = "playing"
			_finished = false
			_set_play_enabled(true)
			_desktop_render()
		elif matches_last:
			_show_existing_host_result(defense, wave_id)
		else:
			_desktop_fail("locked", "Host wave does not match saved defense.")
		return
	if defense.get("pending") is Dictionary:
		_desktop_fail("locked", "An open host wave has no matching local recovery data.")
		return
	var last: Variant = defense.get("lastResult")
	if last is Dictionary:
		_show_existing_host_result(defense, str(last.get("waveId", "")))
		return
	_desktop_request_id = "raid_" + Crypto.new().generate_random_bytes(16).hex_encode()
	_desktop_outbox = {"version": 1, "bunkerId": bunker, "requestId": _desktop_request_id, "waveId": "", "status": "starting", "inputs": []}
	if _desktop_session_epoch != "":
		_desktop_outbox["sessionEpoch"] = _desktop_session_epoch
	if not _save_desktop_outbox():
		_desktop_fail("connecting", "Could not save defense request.")
		return
	_post_desktop_start()


func _start_new_desktop_wave() -> void:
	if _desktop_phase not in ["confirmed", "unanswered", "ready"] or _desktop_bunker_id == "":
		return
	_desktop_request_id = "raid_" + Crypto.new().generate_random_bytes(16).hex_encode()
	_desktop_outbox = {"version": 1, "bunkerId": _desktop_bunker_id, "requestId": _desktop_request_id, "waveId": "", "status": "starting", "inputs": []}
	if _desktop_session_epoch != "":
		_desktop_outbox["sessionEpoch"] = _desktop_session_epoch
	if not _save_desktop_outbox():
		_desktop_fail("connecting", "Could not save defense request.")
		return
	if _desktop_needs_choice:
		if DirAccess.remove_absolute(ProjectSettings.globalize_path(DESKTOP_WAITING)) != OK:
			_desktop_fail("locked", "Could not clear the defense review marker. No new wave was sent.")
			return
		_desktop_needs_choice = false
	_post_desktop_start()


func _post_desktop_start() -> void:
	_desktop_phase = "starting"
	_desktop_render()
	var payload := {"requestId": _desktop_request_id, "expectedBunkerId": _desktop_bunker_id}
	if _desktop_session_epoch != "":
		payload["expectedSessionEpoch"] = _desktop_session_epoch
	_sidecar.post_command("start-defense", payload)


func _post_desktop_finish() -> void:
	_desktop_phase = "submitting"
	_set_play_enabled(false)
	_desktop_render()
	var payload := {"waveId": _desktop_wave_id, "expectedBunkerId": _desktop_bunker_id, "inputs": (_state.get("inputs", []) as Array).duplicate(true)}
	if _desktop_session_epoch != "":
		payload["expectedSessionEpoch"] = _desktop_session_epoch
	_sidecar.post_command("finish-defense", payload)


func _restore_desktop_state(saved: Dictionary) -> bool:
	var seed := str(saved.get("seed", ""))
	var wave_id := str(saved.get("waveId", ""))
	var inputs: Variant = saved.get("inputs", null)
	if seed == "" or wave_id == "" or not inputs is Array or inputs.size() > 5:
		return false
	var options := {}
	var board: Variant = saved.get("board", null)
	if board is Dictionary:
		var waves: Variant = board.get("waves", null)
		if not waves is Array or waves.size() != 5:
			return false
		for row in waves:
			if not row is Dictionary or int(row.get("pressure", 0)) < 1 or int(row.get("pressure", 0)) > 3:
				return false
		options["waves"] = waves
	var replay := Last100RaidHoldRules.create_game(seed, options)
	for i in range(inputs.size()):
		var row: Variant = inputs[i]
		if not row is Dictionary or str(row.get("type", "")) not in Last100RaidHoldRules.CHOICES or int(row.get("step", -1)) != i or int(row.get("wave", -1)) != i:
			return false
		replay = Last100RaidHoldRules.apply_input(replay, {"type": str(row["type"]), "step": i, "wave": i})
	_seed = seed
	_desktop_wave_id = wave_id
	_state = replay
	return true


func _show_unanswered(defense: Dictionary, wave_id: String) -> bool:
	var last: Variant = defense.get("lastResult")
	if last is Dictionary and str(last.get("waveId", "")) == wave_id and str(last.get("reason", "")) == "unanswered":
		return _show_existing_host_result(defense, wave_id)
	return false


func _show_existing_host_result(defense: Dictionary, wave_id: String) -> bool:
	var last: Variant = defense.get("lastResult")
	if wave_id == "" or not last is Dictionary or str(last.get("waveId", "")) != wave_id or not last.has("damage") or not last.has("integrityAfter"):
		return false
	_desktop_result = last.duplicate(true)
	_clear_desktop_outbox()
	_desktop_phase = "unanswered" if str(last.get("reason", "")) == "unanswered" else "confirmed"
	_set_play_enabled(false)
	_desktop_render()
	return true


func _desktop_begin(pending: Dictionary) -> void:
	var wave_id := str(pending.get("waveId", "")).strip_edges()
	var seed := str(pending.get("seed", "")).strip_edges()
	if wave_id == "" or seed == "":
		_desktop_fail("starting", "Wave details missing.")
		return
	_desktop_outbox["waveId"] = wave_id
	_desktop_outbox["seed"] = seed
	_desktop_outbox["board"] = pending.get("board", null)
	_desktop_outbox["inputs"] = []
	_desktop_outbox["status"] = "playing"
	if not _restore_desktop_state(_desktop_outbox) or not _save_desktop_outbox():
		_desktop_fail("starting", "Could not save the confirmed wave.")
		return
	_finished = false
	_desktop_phase = "playing"
	_set_play_enabled(true)
	_desktop_render()


func _desktop_fail(stage: String, message: String) -> void:
	_desktop_error_stage = stage
	_desktop_phase = "error"
	_set_play_enabled(false)
	_desktop_render()
	if reward_label:
		reward_label.text = message + " No host result confirmed. An open raid may still strike."


func _retry_desktop() -> void:
	if not _desktop_mode or _desktop_phase != "error":
		return
	if _desktop_error_stage == "submitting":
		_post_desktop_finish()
	elif _desktop_error_stage == "starting":
		_post_desktop_start()
	elif _desktop_error_stage == "locked":
		return
	else:
		_desktop_phase = "connecting"
		_desktop_render()
		_sidecar.refresh_snapshot()


func _on_sidecar_unavailable(message: String) -> void:
	if _receipt_checking_snapshot or _receipt_busy:
		_receipt_checking_snapshot = false
		_receipt_stale = true
		if reward_label:
			reward_label.text = "Defense unconfirmed. Current record could not be checked."
		if _receipt_button:
			_receipt_button.disabled = _receipt_busy
	if _desktop_mode and _desktop_phase == "error" and _desktop_error_stage == "locked":
		return
	if _desktop_mode and _desktop_phase != "confirmed":
		_desktop_fail(_desktop_phase if _desktop_phase in ["starting", "submitting"] else "connecting", message)


func _on_sidecar_command_failed(message: String) -> void:
	if _desktop_mode and _desktop_phase in ["starting", "submitting"]:
		if message.contains("[session-epoch-mismatch]") or message.contains("[defense-bunker-mismatch]"):
			_desktop_fail("locked", "Bunker session changed. Defense unconfirmed; return to the bunker.")
			return
		var was_submitting := _desktop_phase == "submitting"
		_desktop_fail(_desktop_phase, message)
		# A day boundary may have struck this wave while the reply was lost.
		if was_submitting and (message.contains("[raid-conflict]") or message.contains("[raid-already-struck]")):
			_sidecar.refresh_snapshot()


func _desktop_render() -> void:
	if not _desktop_mode or status_label == null:
		return
	var playing := _desktop_phase == "playing"
	if _discard_defense_button:
		_discard_defense_button.visible = _desktop_phase == "error" and _desktop_error_stage == "locked" and FileAccess.file_exists(DESKTOP_OUTBOX)
		_discard_defense_button.disabled = _receipt_busy or _receipt_checking_snapshot
	if _receipt_button:
		_receipt_button.visible = _desktop_phase == "error" and _desktop_error_stage == "locked" and not _desktop_outbox.is_empty() and FileAccess.file_exists(DESKTOP_OUTBOX)
		_receipt_button.disabled = _receipt_busy or _receipt_checking_snapshot
	if turret_button:
		turret_button.get_parent().visible = playing
	if pressure_meter:
		pressure_meter.visible = playing
	if _battle_stage:
		_battle_stage.visible = playing or _desktop_phase in ["confirmed", "unanswered"]
	if progress_label:
		progress_label.visible = playing or _desktop_phase == "confirmed"
	if victory_button:
		victory_button.visible = _desktop_phase in ["error", "confirmed", "unanswered", "ready"]
		victory_button.disabled = not victory_button.visible
		victory_button.text = "Back to bunker" if _desktop_phase == "error" else "Start new defense"
		victory_button.tooltip_text = "Return to the bunker." if _desktop_phase == "error" else "Start a new defense with the bunker host."
	if game_over_button:
		game_over_button.visible = false
		game_over_button.disabled = true
	if close_button:
		close_button.visible = _desktop_phase in ["confirmed", "unanswered", "ready", "error"]
		close_button.disabled = not close_button.visible or (_desktop_phase == "error" and _desktop_error_stage == "locked")
		close_button.text = "Retry" if _desktop_phase == "error" else "Back to bunker"
		close_button.tooltip_text = "Retry the unconfirmed defense request." if _desktop_phase == "error" else "Return to the bunker with the confirmed defense result."
	if _desktop_phase == "playing":
		var step := int(_state.get("step", 0))
		var pressure := int(Last100RaidHoldRules.current_wave(_state).get("pressure", 1))
		var cue := _apply_pressure_visuals(pressure)
		status_label.text = "Wave %d/5 · %s · pressure %d/3" % [step + 1, cue, pressure]
		reward_label.text = "Choose a defense. The host resolves the result."
		if progress_label:
			progress_label.text = "Decisions %d/5 · provisional score %d" % [step, _running_score()]
		_update_battle_stage_feedback(step, cue, false)
		if step == 0:
			_hint_buttons(pressure)
		else:
			_clear_button_hints()
	elif _desktop_phase == "ready":
		status_label.text = "Current bunker checked"
		reward_label.text = "The previous request was discarded. Start a new defense only when ready."
	elif _desktop_phase in ["confirmed", "unanswered"]:
		status_label.text = "Raid struck unanswered" if _desktop_phase == "unanswered" else "Defense confirmed by host"
		reward_label.text = "Blocked %s · Damage %s\nIntegrity %s → %s" % [_desktop_result_value("blocked"), _desktop_result_value("damage"), _desktop_result_value("integrityBefore"), _desktop_result_value("integrityAfter")]
		if _desktop_phase == "confirmed" and progress_label:
			var score := _desktop_result_value("score")
			progress_label.text = "Final score unavailable" if score == "?" else "Decisions 5/5 · final score %s" % score
		_update_battle_stage_feedback(int(_state.get("step", 0)), "", true)
		if _battle_threat:
			_battle_threat.text = "RAID UNANSWERED" if _desktop_phase == "unanswered" else "DEFENSE COMPLETE"
	elif _desktop_phase == "error":
		status_label.text = "Defense not confirmed"
	else:
		status_label.text = {"connecting": "Connecting to defense…", "starting": "Starting defense…", "submitting": "Sending five actions…"}[_desktop_phase]
		reward_label.text = "Waiting for host confirmation."


func _desktop_result_value(key: String) -> String:
	var value: Variant = _desktop_result.get(key)
	if not (value is int or value is float) or not is_finite(float(value)) or float(value) < 0 or floor(float(value)) != float(value):
		return "?"
	return str(int(value))


func _refresh() -> void:
	if status_label == null:
		return
	if _desktop_mode:
		_desktop_render()
		return
	_apply_status_color()
	_update_progress_counts()
	if _offline_display:
		_refresh_offline_wave()
		return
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
	if step == 0:
		_hint_buttons(pressure)
	else:
		_clear_button_hints()


func _apply_pressure_visuals(pressure: int) -> String:
	var cue: String
	var color: Color
	match pressure:
		3:
			cue = "Raiders charge the gate"
			color = COLOR_BAD
		2:
			cue = "Steady fire hits the barricade"
			color = COLOR_WARN
		_:
			cue = "Scouts probe the hatch"
			color = COLOR_OK
	if _pressure_fill:
		_pressure_fill.bg_color = color
	if _battle_stage_art:
		var stage_tex := _raid_icon(str(RAID_STAGE_ART.get(pressure, RAID_STAGE_ART[1])))
		if stage_tex:
			_battle_stage_art.texture = stage_tex
		if _battle_threat_icon:
			_battle_threat_icon.visible = _battle_stage_art.texture == null
	if _battle_stage:
		var frame := _battle_stage.get_theme_stylebox("panel") as StyleBoxFlat
		if frame:
			frame.bg_color = Color(0.05, 0.06, 0.07, 1.0)
			frame.border_color = color
	if pressure_meter:
		pressure_meter.value = pressure
	return cue


func _update_battle_stage_feedback(step: int, cue: String, is_finished: bool) -> void:
	if _battle_stage == null:
		return
	var resolutions: Array = _state.get("resolutions", [])
	var last: Dictionary = resolutions.back() if not resolutions.is_empty() else {}
	var response := str(last.get("type", ""))
	var names := {"place_turret": "Turret", "reinforce": "Reinforced", "hold_fire": "Held fire"}
	if _battle_response_icon:
		_battle_response_icon.texture = _raid_icon(str(RAID_ICONS.get(response, ""))) if response != "" else null
	if is_finished:
		if _battle_result:
			if response != "" and _last_outcome_line != "":
				_battle_result.text = "%s · %s" % [str(names.get(response, "Response")), _last_outcome_line]
			else:
				_battle_result.text = "Blocked %s · Damage %s" % [_desktop_result_value("blocked"), _desktop_result_value("damage")]
		return
	if _battle_threat:
		_battle_threat.text = cue.to_upper()
	if _battle_result:
		if step == 0:
			_battle_result.text = "Read the threat, then choose a response."
			if _battle_response_icon:
				_battle_response_icon.texture = null
		else:
			_battle_result.text = "%s · %s" % [str(names.get(response, "Response")), _last_outcome_line]


func _refresh_offline_wave() -> void:
	var actions := [turret_button, reinforce_button, hold_button]
	Last100PresentationJuice.clear_suggested_buttons(actions)
	turret_button.text = "Turret (P3)\nSuppress"
	reinforce_button.text = "Reinforce (P2)\nFortify"
	hold_button.text = "Hold fire (P1)\nConserve"
	turret_button.get_parent().visible = not _finished
	pressure_meter.visible = not _finished
	if _finished:
		if not _save_error_phase.is_empty():
			status_label.text = "Could not save this defense"
			_battle_threat.text = "SAVE REQUIRED"
			_battle_result.text = "No raid outcome was saved."
			return
		status_label.text = "Ridge held" if _running_score() >= HOLD_THRESHOLD else "Gate breached"
		_battle_threat.text = "DEFENSE COMPLETE"
		_update_battle_stage_feedback(int(_state.get("step", 0)), "", true)
		return
	var step := int(_state.get("step", 0))
	var limit := int(_state.get("timeLimit", 5))
	var pressure := int(Last100RaidHoldRules.current_wave(_state).get("pressure", 1))
	var cue := _apply_pressure_visuals(pressure)
	status_label.text = "Wave %d/%d · %s · Pressure %d/3" % [step + 1, limit, cue, pressure]
	_update_battle_stage_feedback(step, cue, false)
	if step == 0:
		return
	status_label.text += "\nLast wave · %s" % _last_outcome_line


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


func _clear_button_hints() -> void:
	if turret_button:
		turret_button.text = "Place turret (P3)"
		turret_button.tooltip_text = "Best vs rush (pressure 3). Spends ammo focus."
	if reinforce_button:
		reinforce_button.text = "Reinforce (P2)"
		reinforce_button.tooltip_text = "Best vs sustained (pressure 2). Spends scrap focus."
	if hold_button:
		hold_button.text = "Hold fire (P1)"
		hold_button.tooltip_text = "Conserve vs light (pressure 1). Breach risk on rush."
	Last100PresentationJuice.clear_suggested_buttons([turret_button, reinforce_button, hold_button])


func _hint_buttons(pressure: int) -> void:
	_clear_button_hints()
	Last100PresentationJuice.mark_suggested_button(turret_button, pressure == 3, true)
	Last100PresentationJuice.mark_suggested_button(reinforce_button, pressure == 2, true)
	Last100PresentationJuice.mark_suggested_button(hold_button, pressure == 1, true)
	match pressure:
		3:
			if turret_button:
				turret_button.text = "→ Place turret (P3) ★"
				turret_button.tooltip_text = "Suggested vs rush (pressure 3)."
		2:
			if reinforce_button:
				reinforce_button.text = "→ Reinforce (P2) ★"
				reinforce_button.tooltip_text = "Suggested vs sustained (pressure 2)."
		_:
			if hold_button:
				hold_button.text = "→ Hold fire (P1) ★"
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
	if _offline_display:
		progress_label.text = "Score %d/100 · Hold at %d · Wave breaches %d" % [score, HOLD_THRESHOLD, breaches]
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
			COLOR_OK if _save_error_phase.is_empty() and _running_score() >= HOLD_THRESHOLD else COLOR_BAD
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
