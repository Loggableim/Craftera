extends Control
## godot-presentation Power Balance demo loop.
## Scores offline with Last100PowerBalanceRules.
## Desktop: posts minigame-reward to the Node sidecar so host power-balance tiers
## produce fuel into the live kernel (appliedToKernel true). Android / sidecar-down stay local.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker."
const COLOR_NEUTRAL := Color(0.9, 0.9, 0.9, 1)
const COLOR_OK := Last100ThemeTokens.FEEDBACK_OK
const COLOR_BAD := Last100ThemeTokens.FEEDBACK_BAD
const NEEDLE_MIN := -100
const NEEDLE_MAX := 100
const DIAL_CENTER := Vector2(300, 339)
const DIAL_RADIUS := 105.0
const PANEL_DESIGN_SIZE := Vector2(600, 400)
const DIAL_INK := Color("#fff1cc")
const DIAL_SAFE := Color("#d0efad")
const DIAL_SHADOW := Color("#19201d")

@onready var panel_art: TextureRect = $PanelArtwork
@onready var analog_gauge: Control = $PanelArtwork/AnalogGauge
@onready var controls_backdrop: ColorRect = $ControlsBackdrop
@onready var content_margin: MarginContainer = $Margin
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
var _dial_needle: int = 0
var _dial_drift: int = 0
var _last_result: Dictionary = {}
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false
var _reward_binding: Dictionary = {}
var _reward_initial_pending := false
var _android_fuel_only: bool = OS.has_feature("android")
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
	_seed = _resolve_run_seed()
	_state = Last100PowerBalanceRules.create_game(_seed)
	_finished = false
	_last_flash = "neutral"
	_last_result = {}
	_kernel_post_pending = false
	_load_panel_art()
	analog_gauge.draw.connect(_draw_analog_gauge)
	analog_gauge.resized.connect(analog_gauge.queue_redraw)
	resized.connect(_layout_workbench)
	_layout_workbench()
	_disable_auto_translate()
	_ensure_touch_targets()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "PowerSidecarClient"
	_reward_initial_pending = not _android_fuel_only and _sidecar._is_desktop()
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	add_child(_sidecar)
	if reward_label:
		reward_label.text = "4–6 safe steps earn 1 fuel; 7–8 earn 2 fuel."
		reward_label.add_theme_color_override("font_color", COLOR_NEUTRAL)
	if needle_bar:
		needle_bar.min_value = 0.0
		needle_bar.max_value = float(NEEDLE_MAX - NEEDLE_MIN)
		needle_bar.show_percentage = false
		needle_bar.custom_minimum_size = Vector2(0, 32)
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_set_play_enabled(not _reward_initial_pending)
	if _android_fuel_only:
		_start_offline_run()
	_refresh()


func _load_panel_art() -> void:
	var path := "res://assets/minigames/workbenches/power_balance_panel.webp"
	if ResourceLoader.exists(path):
		panel_art.texture = load(path) as Texture2D


func _layout_workbench() -> void:
	# Keep the adjustment controls and the instrument on separate surfaces.
	var left_fraction := 0.56 if size.x >= 700 else 1.0
	panel_art.visible = left_fraction < 1.0
	needle_bar.visible = not panel_art.visible
	panel_art.anchor_left = left_fraction
	controls_backdrop.anchor_right = left_fraction
	content_margin.offset_right = -size.x * (1.0 - left_fraction)
	var visible_height := get_viewport().get_visible_rect().size.y
	var physical_height := float(get_window().size.y)
	var pixel_scale := physical_height / visible_height if visible_height > 0.0 and physical_height > 0.0 else 1.0
	var touch_height := maxf(72.0, ceil(48.0 / pixel_scale))
	var readable_size := int(clampf(ceil(14.0 / pixel_scale), 21, 30))
	for button in [down_button, hold_button, up_button, close_button]:
		if button:
			button.custom_minimum_size.y = touch_height
			button.add_theme_font_size_override("font_size", readable_size)
	for label in [$Margin/Column/Mission, status_label, needle_label, reward_label]:
		if label:
			label.add_theme_font_size_override("font_size", readable_size)


func _disable_auto_translate() -> void:
	for node in [status_label, needle_label, reward_label, down_button, hold_button, up_button, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if down_button:
		down_button.text = "Adjust −8"
		down_button.tooltip_text = "Nudge needle down by 8 against the drift."
	if hold_button:
		hold_button.text = "Hold 0"
		hold_button.tooltip_text = "Accept drift only this step."
	if up_button:
		up_button.text = "Adjust +8"
		up_button.tooltip_text = "Nudge needle up by 8 against the drift."
	if close_button:
		close_button.text = "Return to bunker" if _android_fuel_only else CLOSE_LABEL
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
	if _android_fuel_only and not _save_error_phase.is_empty():
		_retry_offline_save()
		return
	_submit(0)


func _on_up_pressed() -> void:
	_submit(1)


func _on_close_pressed() -> void:
	Last100PresentationJuice.change_scene(SCENE_BUNKER)


func _submit(direction: int) -> void:
	if _finished or _reward_initial_pending:
		return
	_state = Last100PowerBalanceRules.apply_input(_state, {
		"type": "nudge",
		"direction": direction,
	})
	var needle: int = int(_state.get("needle", 0))
	var in_green: bool = _needle_in_green(needle)
	_last_flash = "ok" if in_green else "bad"
	_play_flash(_last_flash)
	if int(_state.get("step", 0)) >= int(_state.get("timeLimit", 8)):
		_finish_round()
	else:
		_refresh()


func _finish_round() -> void:
	_finished = true
	var result: Dictionary = Last100PowerBalanceRules.finish(_state)
	_last_result = result.duplicate(true)
	if _android_fuel_only:
		_commit_offline_finish()
		return
	Last100ScavengeDemoState.record_finish(result, _android_fuel_only)
	_write_input_log(result)
	if reward_label:
		reward_label.text = _reward_text(result)
		var score: int = int(result.get("score", 0))
		reward_label.add_theme_color_override("font_color", COLOR_OK if score >= 4 else COLOR_BAD)
		Last100PresentationJuice.play_reward_sting(self, reward_label, result)
	_set_play_enabled(false)
	_try_post_kernel_reward(result)
	_refresh()


func _start_offline_run() -> void:
	if _run_id.is_empty():
		var bytes := Crypto.new().generate_random_bytes(16)
		if bytes.size() != 16:
			_show_offline_save_error("id")
			return
		_run_id = "power-" + bytes.hex_encode()
	var opened: Dictionary = Last100RunState.begin_power_run(_run_id, _seed)
	if not bool(opened.get("ok", false)) or bool(opened.get("duplicate", false)):
		_show_offline_save_error("start")
		return
	_save_error_phase = ""
	_finished = false
	_set_play_enabled(true)


func _show_offline_save_error(phase: String) -> void:
	_save_error_phase = phase
	_finished = true
	_set_play_enabled(false)
	hold_button.disabled = false
	reward_label.text = "No fuel was awarded. Retry saving or return to the bunker." if phase == "finish" else "Could not start. Check storage and retry saving."
	reward_label.add_theme_color_override("font_color", COLOR_BAD)
	close_button.text = "Abandon and return" if phase == "finish" else "Return to bunker"
	_refresh()


func _retry_offline_save() -> void:
	if _save_error_phase == "finish":
		_commit_offline_finish()
	else:
		_start_offline_run()
	_refresh()


func _commit_offline_finish() -> void:
	var committed: Dictionary = Last100RunState.commit_power_run(_run_id, _last_result, _state.get("inputs", []))
	if not bool(committed.get("ok", false)):
		_show_offline_save_error("finish")
		return
	_committed_receipt = committed.get("receipt", {}).duplicate(true)
	_last_result = _committed_receipt.get("result", {}).duplicate(true)
	_save_error_phase = ""
	_set_play_enabled(false)
	close_button.text = "Return to bunker"
	Last100ScavengeDemoState.last_result = _last_result.duplicate(true)
	Last100ScavengeDemoState.has_result = true
	Last100ScavengeDemoState.last_applied_to_kernel = false
	Last100ScavengeDemoState.last_kernel_minigame_id = ""
	Last100ScavengeDemoState.last_kernel_rewards = {}
	if not bool(committed.get("duplicate", false)):
		for reward: Dictionary in _last_result.get("rewards", []):
			if str(reward.get("resource", "")) == "fuel":
				Last100ScavengeDemoState.presentation_fuel_bonus += int(reward.get("amount", 0))
		_write_input_log(_last_result)
		Last100PresentationJuice.play_reward_sting(self, reward_label, _last_result)
	reward_label.text = _reward_text(_last_result)
	reward_label.add_theme_color_override("font_color", COLOR_OK if int(_last_result.get("score", 0)) >= 4 else COLOR_BAD)
	_refresh()


func _reward_text(result: Dictionary) -> String:
	var score: int = int(result.get("score", 0))
	var fuel: int = 2 if score >= 7 else (1 if score >= 4 else 0)
	if _android_fuel_only:
		return "Safe steps: %d/8 · Fuel earned: %d. Use fuel in the Generator room." % [score, fuel]
	var delivery: String = " Bunker delivery confirmed." if Last100ScavengeDemoState.last_applied_to_kernel else (" Fuel is available locally." if fuel > 0 else "")
	return "Safe steps: %d/8 · Fuel earned: %d.%s" % [score, fuel, delivery]


func _try_post_kernel_reward(result: Dictionary) -> void:
	## Desktop vertical slice: score → sidecar minigame-reward → kernel produce.
	if _sidecar == null or not _sidecar.is_desktop():
		return
	var host_id: String = Last100ScavengeDemoState.host_minigame_id_for(
		str(result.get("gameId", "power-balance"))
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
			_reward_text(result)
			+ " Delivering fuel to the bunker…"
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
	var host_id := Last100ScavengeDemoState.HOST_POWER_ID
	var confirmed := _sidecar.reward_confirmed(snapshot, _reward_binding, host_id, score)
	var command: Variant = snapshot.get("command")
	var detail: Variant = command.get("detail") if command is Dictionary else null
	var rewards: Dictionary = detail.get("rewards", {}) if detail is Dictionary and detail.get("rewards") is Dictionary else {}
	if confirmed:
		Last100ScavengeDemoState.mark_kernel_applied(host_id, rewards, score)
		_write_input_log(_last_result)
	if reward_label:
		reward_label.text = _reward_text(_last_result) + ("" if confirmed else " Bunker delivery unconfirmed.")
		reward_label.add_theme_color_override("font_color", COLOR_OK if confirmed and score >= 4 else COLOR_BAD)
	_refresh()


func _on_sidecar_unavailable(_message: String) -> void:
	if _reward_initial_pending:
		_reward_initial_pending = false
		_set_play_enabled(true)
	if _kernel_post_pending and reward_label:
		reward_label.text = _reward_text(_last_result) + " Bunker delivery could not be confirmed."
	_kernel_post_pending = false


func _on_sidecar_command_failed(_message: String) -> void:
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	if reward_label:
		reward_label.text = (
			_reward_text(_last_result)
			+ " Bunker delivery could not be confirmed; local fuel remains available."
		)
		reward_label.add_theme_color_override("font_color", COLOR_BAD)


func _refresh() -> void:
	if status_label == null:
		return
	_apply_status_color()
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", 8))
	var needle: int = int(_state.get("needle", 0))
	var green: int = int(_state.get("greenSteps", 0))
	var drift: int = Last100PowerBalanceRules.current_drift(_state)
	var in_green: bool = _needle_in_green(needle)
	_update_needle_visual(needle, drift, in_green)
	_highlight_suggested_nudge(drift, needle)
	if _finished:
		if _android_fuel_only and not _save_error_phase.is_empty():
			status_label.text = "Could not save this run."
			hold_button.text = "Retry"
			return
		status_label.text = "Complete · %d/%d safe steps" % [green, limit]
		return
	status_label.text = "Step %d/%d · %d safe" % [step + 1, limit, green]


func _highlight_suggested_nudge(drift: int, needle: int) -> void:
	if down_button:
		down_button.text = "Adjust −8"
	if hold_button:
		hold_button.text = "Hold 0"
	if up_button:
		up_button.text = "Adjust +8"
	if down_button:
		down_button.tooltip_text = "Move the needle down by 8, then apply the drift."
	if hold_button:
		hold_button.tooltip_text = "Apply the drift without an adjustment."
	if up_button:
		up_button.tooltip_text = "Move the needle up by 8, then apply the drift."
	if _finished or int(_state.get("step", 0)) > 0:
		Last100PresentationJuice.clear_suggested_buttons([down_button, hold_button, up_button])
		return
	var suggested: int = _suggested_direction(drift, needle)
	Last100PresentationJuice.mark_suggested_button(down_button, suggested == -1, true)
	Last100PresentationJuice.mark_suggested_button(hold_button, suggested == 0, true)
	Last100PresentationJuice.mark_suggested_button(up_button, suggested == 1, true)
	match suggested:
		-1:
			if down_button:
				down_button.text = "→ Adjust −8 ★"
				down_button.tooltip_text = "Suggested: nudge down against next drift %+d." % drift
		0:
			if hold_button:
				hold_button.text = "→ Hold 0 ★"
				hold_button.tooltip_text = "Suggested: hold; next drift %+d keeps the needle nearer green." % drift
		1:
			if up_button:
				up_button.text = "→ Adjust +8 ★"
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


func _update_needle_visual(needle: int, drift: int, in_green: bool) -> void:
	_dial_needle = needle
	_dial_drift = drift
	analog_gauge.queue_redraw()
	if needle_label:
		var zone := "Safe" if in_green else "Outside safe range"
		if _finished:
			needle_label.text = "%+d  ·  %s" % [needle, zone]
		else:
			needle_label.text = "%+d  ·  %s  ·  Next drift %+d" % [needle, zone, drift]
		needle_label.add_theme_color_override("font_color", COLOR_OK if in_green else COLOR_BAD)
	if needle_bar:
		var clamped: int = clampi(needle, NEEDLE_MIN, NEEDLE_MAX)
		needle_bar.value = float(clamped - NEEDLE_MIN)
		needle_bar.tooltip_text = "Needle %s mapped across −100..100. Green band is −15..15." % str(needle)
		needle_bar.modulate = COLOR_OK if in_green else COLOR_BAD


func _dial_angle(value: int) -> float:
	var fraction := inverse_lerp(float(NEEDLE_MIN), float(NEEDLE_MAX), float(clampi(value, NEEDLE_MIN, NEEDLE_MAX)))
	return lerpf(deg_to_rad(-170.0), deg_to_rad(-10.0), fraction)


func _draw_analog_gauge() -> void:
	var panel_scale := minf(analog_gauge.size.x / PANEL_DESIGN_SIZE.x, analog_gauge.size.y / PANEL_DESIGN_SIZE.y)
	if panel_scale <= 0.0:
		return
	var origin := (analog_gauge.size - PANEL_DESIGN_SIZE * panel_scale) / 2.0
	analog_gauge.draw_set_transform(origin, 0.0, Vector2.ONE * panel_scale)
	if panel_art.texture == null:
		_draw_fallback_panel()
	var low := _dial_angle(Last100PowerBalanceRules.GREEN_MIN)
	var high := _dial_angle(Last100PowerBalanceRules.GREEN_MAX)
	analog_gauge.draw_arc(DIAL_CENTER, DIAL_RADIUS, _dial_angle(NEEDLE_MIN), _dial_angle(NEEDLE_MAX), 72, DIAL_SHADOW, 9.0, true)
	analog_gauge.draw_arc(DIAL_CENTER, DIAL_RADIUS, _dial_angle(NEEDLE_MIN), _dial_angle(NEEDLE_MAX), 72, DIAL_INK, 2.0, true)
	analog_gauge.draw_arc(DIAL_CENTER, DIAL_RADIUS + 9.0, low, high, 20, DIAL_SAFE, 4.0, true)
	for value: int in [-100, -75, -50, -25, -15, 0, 15, 25, 50, 75, 100]:
		var direction := Vector2.from_angle(_dial_angle(value))
		var boundary := value in [Last100PowerBalanceRules.GREEN_MIN, Last100PowerBalanceRules.GREEN_MAX]
		analog_gauge.draw_line(DIAL_CENTER + direction * (DIAL_RADIUS - 10.0),
			DIAL_CENTER + direction * (DIAL_RADIUS + (11.0 if boundary else 0.0)),
			DIAL_SAFE if boundary else DIAL_INK, 4.0 if boundary else 2.0, true)
	_draw_dial_text("SAFE", Vector2(300, 216), 23, DIAL_SAFE)
	_draw_dial_text("−15", Vector2(240, 229), 23, DIAL_SAFE)
	_draw_dial_text("+15", Vector2(360, 229), 23, DIAL_SAFE)
	_draw_dial_text("−100", Vector2(160, 329), 23, DIAL_INK)
	_draw_dial_text("+100", Vector2(440, 329), 23, DIAL_INK)
	var needle_tip := DIAL_CENTER + Vector2.from_angle(_dial_angle(_dial_needle)) * (DIAL_RADIUS - 15.0)
	analog_gauge.draw_line(DIAL_CENTER, needle_tip, DIAL_SHADOW, 11.0, true)
	analog_gauge.draw_line(DIAL_CENTER, needle_tip, Color("#ffd079"), 5.0, true)
	analog_gauge.draw_circle(DIAL_CENTER, 9.0, DIAL_SHADOW, true, -1.0, true)
	analog_gauge.draw_circle(DIAL_CENTER, 5.0, DIAL_INK, true, -1.0, true)
	if not _finished and int(_state.get("step", 0)) == 0:
		var projected := Vector2.from_angle(_dial_angle(_dial_needle + _dial_drift))
		var marker := DIAL_CENTER + projected * (DIAL_RADIUS - 24.0)
		var diamond := PackedVector2Array([
			marker + Vector2.UP * 7.0, marker + Vector2.RIGHT * 7.0,
			marker + Vector2.DOWN * 7.0, marker + Vector2.LEFT * 7.0,
			marker + Vector2.UP * 7.0,
		])
		analog_gauge.draw_colored_polygon(diamond.slice(0, 4), DIAL_SHADOW)
		analog_gauge.draw_polyline(diamond, DIAL_INK, 2.5, true)
		_draw_dial_text("◇  IF YOU HOLD", Vector2(300, 365), 21, DIAL_INK)
	_draw_dial_text("GENERATOR BALANCE", Vector2(300, 99), 25, DIAL_INK)
	var reading := "%+d   /   NEXT DRIFT %+d" % [_dial_needle, _dial_drift]
	if _finished:
		reading = "FINAL  %+d" % _dial_needle
	_draw_dial_text(reading, Vector2(300, 143), 30, DIAL_INK)


func _draw_fallback_panel() -> void:
	# Project-owned geometry keeps the instrument legible when review art is absent.
	analog_gauge.draw_rect(Rect2(10, 10, 580, 380), Color("#171f20"), true)
	analog_gauge.draw_rect(Rect2(10, 10, 580, 380), Color("#8b8064"), false, 5.0)
	analog_gauge.draw_rect(Rect2(27, 27, 546, 346), Color("#293332"), true)
	analog_gauge.draw_rect(Rect2(27, 27, 546, 346), Color("#59645c"), false, 2.0)
	analog_gauge.draw_rect(Rect2(54, 50, 492, 115), Color("#101918"), true)
	analog_gauge.draw_rect(Rect2(54, 50, 492, 115), Color("#857857"), false, 3.0)
	var dial_face := PackedVector2Array([DIAL_CENTER])
	for index in range(49):
		var angle := lerpf(PI, TAU, float(index) / 48.0)
		dial_face.append(DIAL_CENTER + Vector2.from_angle(angle) * (DIAL_RADIUS + 37.0))
	analog_gauge.draw_colored_polygon(dial_face, Color("#111918"))
	analog_gauge.draw_arc(DIAL_CENTER, DIAL_RADIUS + 37.0, PI, TAU, 48, Color("#897b5c"), 4.0, true)
	for position in [Vector2(40, 40), Vector2(560, 40), Vector2(40, 360), Vector2(560, 360)]:
		analog_gauge.draw_circle(position, 5.0, Color("#b5a684"), true, -1.0, true)
		analog_gauge.draw_line(position + Vector2(-3, 0), position + Vector2(3, 0), DIAL_SHADOW, 2.0)


func _draw_dial_text(text: String, baseline: Vector2, font_size: int, color: Color) -> void:
	var font := get_theme_default_font()
	var width := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	var start := baseline - Vector2(width / 2.0, 0.0)
	analog_gauge.draw_string_outline(font, start, text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, 5, DIAL_SHADOW)
	analog_gauge.draw_string(font, start, text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, color)


func _needle_in_green(needle: int) -> bool:
	return needle >= Last100PowerBalanceRules.GREEN_MIN and needle <= Last100PowerBalanceRules.GREEN_MAX


func _play_flash(kind: String) -> void:
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, kind)


func _apply_status_color() -> void:
	if status_label == null:
		return
	if _finished:
		var green: int = int(_state.get("greenSteps", 0))
		status_label.add_theme_color_override("font_color", COLOR_BAD if _android_fuel_only and not _save_error_phase.is_empty() else (COLOR_OK if green >= 4 else COLOR_BAD))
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
