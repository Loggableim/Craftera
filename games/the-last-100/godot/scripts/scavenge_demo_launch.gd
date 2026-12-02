extends CanvasLayer
## godot-presentation mini-game entry from the bunker cutaway.
## Opens offline demo scenes. Does not call the kernel.

const SCENE_SCAVENGE := "res://scenes/scavenge_sweep.tscn"
const SCENE_PIPE := "res://scenes/pipe_patch.tscn"
const SCENE_POWER := "res://scenes/power_balance.tscn"
const SCENE_RUIN := "res://scenes/ruin_crawl.tscn"
const SCENE_CACHE := "res://scenes/cache_crack.tscn"
const SCENE_EVENT := "res://scenes/event_decision.tscn"
const SCENE_LOOT := "res://scenes/loot_inventory.tscn"
const SCENE_EXPAND := "res://scenes/expand_bay.tscn"
const BUTTON_LABEL := "Scavenge"
const PIPE_LABEL := "Pipe Patch"
const POWER_LABEL := "Power Balance"
const RUIN_LABEL := "Ruin Crawl"
const CACHE_LABEL := "Cache Crack"
const INCIDENT_LABEL := "Incident"
const LOOT_LABEL := "Inventory"
const EXPAND_LABEL := "Expand"
## Left column sits under compact HUD (~120px) and above network toggles.
const COLUMN_TOP := 148.0
const BUTTON_HEIGHT := 48.0
const BUTTON_GAP := 8.0

@onready var scavenge_button: Button = $ScavengeButton
@onready var pipe_button: Button = $PipePatchButton
@onready var power_button: Button = $PowerBalanceButton
@onready var ruin_button: Button = $RuinCrawlButton
@onready var cache_button: Button = $CacheCrackButton
@onready var incident_button: Button = $IncidentButton
@onready var loot_button: Button = $LootButton
@onready var expand_button: Button = $ExpandButton
@onready var goal_label: Label = get_node_or_null("GoalLabel")


func _ready() -> void:
	_ensure_goal_label()
	_wire_button(scavenge_button, BUTTON_LABEL, _on_scavenge_pressed)
	_wire_button(pipe_button, PIPE_LABEL, _on_pipe_pressed)
	_wire_button(power_button, POWER_LABEL, _on_power_pressed)
	_wire_button(ruin_button, RUIN_LABEL, _on_ruin_pressed)
	_wire_button(cache_button, CACHE_LABEL, _on_cache_pressed)
	_wire_button(incident_button, INCIDENT_LABEL, _on_incident_pressed)
	_wire_button(loot_button, LOOT_LABEL, _on_loot_pressed)
	_wire_button(expand_button, EXPAND_LABEL, _on_expand_pressed)
	if incident_button:
		incident_button.tooltip_text = "Opens the consequential event choice panel. Tags are presentation-only — appliedToKernel false."
	if loot_button:
		loot_button.tooltip_text = "Opens the loot inventory panel (conditioned item icons). Presentation only — appliedToKernel false."
	if expand_button:
		expand_button.tooltip_text = "Spend looted materials to expand dim bays. Presentation only — appliedToKernel false."
	_refresh_goal_label()
	_layout_column()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_column):
		viewport.size_changed.connect(_layout_column)
	call_deferred("_pulse_goal_toast_if_needed")


func _ensure_goal_label() -> void:
	if goal_label != null:
		return
	goal_label = Label.new()
	goal_label.name = "GoalLabel"
	goal_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	goal_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	goal_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	goal_label.add_theme_font_size_override("font_size", 13)
	goal_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(goal_label)


func _layout_column() -> void:
	# Keep mini-game buttons clear of top HUD chips and top-right Advance/Accept.
	var top: float = COLUMN_TOP
	var viewport := get_viewport()
	if viewport:
		var size: Vector2 = viewport.get_visible_rect().size
		if Last100ThemeTokens.layout_profile(size) == "phone_landscape" or OS.has_feature("mobile"):
			top = 140.0
	if goal_label:
		goal_label.offset_left = 16.0
		goal_label.offset_top = top - 44.0
		goal_label.offset_right = 380.0
		goal_label.offset_bottom = top - 4.0
	var buttons: Array[Button] = [
		scavenge_button, pipe_button, power_button, ruin_button, cache_button,
		incident_button, loot_button, expand_button,
	]
	for i in range(buttons.size()):
		var button: Button = buttons[i]
		if button == null:
			continue
		var y: float = top + float(i) * (BUTTON_HEIGHT + BUTTON_GAP)
		button.offset_left = 16.0
		button.offset_top = y
		button.offset_right = 220.0
		button.offset_bottom = y + BUTTON_HEIGHT


func _wire_button(button: Button, label: String, handler: Callable) -> void:
	if button == null:
		return
	# Avoid Godot auto-translate turning captions into "_Scavenge" / "_Pipe Patch".
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.text = label
	if not button.pressed.is_connected(handler):
		button.pressed.connect(handler)
	Last100PresentationJuice.attach_press_scale(button)


func _refresh_goal_label() -> void:
	if goal_label == null:
		return
	goal_label.text = Last100PresentationGoals.active_summary()
	goal_label.tooltip_text = "Rotating presentation goals — appliedToKernel false."


func _pulse_goal_toast_if_needed() -> void:
	_refresh_goal_label()
	if not Last100PresentationGoals.consume_pending_pulse():
		return
	var hud := get_parent().get_node_or_null("HUD") if get_parent() else null
	if hud:
		Last100PresentationJuice.pulse_alert_strip(hud)
	if goal_label:
		var tween := create_tween()
		goal_label.modulate = Last100ThemeTokens.GOLD
		tween.tween_property(goal_label, "modulate", Color(1, 1, 1, 1), 0.55).set_trans(Tween.TRANS_SINE)


func _on_scavenge_pressed() -> void:
	_open(SCENE_SCAVENGE)


func _on_pipe_pressed() -> void:
	_open(SCENE_PIPE)


func _on_power_pressed() -> void:
	_open(SCENE_POWER)


func _on_ruin_pressed() -> void:
	_open(SCENE_RUIN)


func _on_cache_pressed() -> void:
	_open(SCENE_CACHE)


func _on_incident_pressed() -> void:
	_open(SCENE_EVENT)


func _on_loot_pressed() -> void:
	_open(SCENE_LOOT)


func _on_expand_pressed() -> void:
	_open(SCENE_EXPAND)


func _open(scene_path: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(scene_path)
