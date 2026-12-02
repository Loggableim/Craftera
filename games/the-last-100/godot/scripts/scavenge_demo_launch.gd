extends CanvasLayer
## godot-presentation mini-game entry from the bunker cutaway.
## Opens offline demo scenes. Does not call the kernel.

const SCENE_SCAVENGE := "res://scenes/scavenge_sweep.tscn"
const SCENE_PIPE := "res://scenes/pipe_patch.tscn"
const SCENE_POWER := "res://scenes/power_balance.tscn"
const SCENE_RUIN := "res://scenes/ruin_crawl.tscn"
const SCENE_CACHE := "res://scenes/cache_crack.tscn"
const SCENE_EVENT := "res://scenes/event_decision.tscn"
const BUTTON_LABEL := "Scavenge"
const PIPE_LABEL := "Pipe Patch"
const POWER_LABEL := "Power Balance"
const RUIN_LABEL := "Ruin Crawl"
const CACHE_LABEL := "Cache Crack"
const INCIDENT_LABEL := "Incident"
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


func _ready() -> void:
	_wire_button(scavenge_button, BUTTON_LABEL, _on_scavenge_pressed)
	_wire_button(pipe_button, PIPE_LABEL, _on_pipe_pressed)
	_wire_button(power_button, POWER_LABEL, _on_power_pressed)
	_wire_button(ruin_button, RUIN_LABEL, _on_ruin_pressed)
	_wire_button(cache_button, CACHE_LABEL, _on_cache_pressed)
	_wire_button(incident_button, INCIDENT_LABEL, _on_incident_pressed)
	if incident_button:
		incident_button.tooltip_text = "Opens the consequential event choice panel. Tags are presentation-only — appliedToKernel false."
	_layout_column()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_column):
		viewport.size_changed.connect(_layout_column)


func _layout_column() -> void:
	# Keep mini-game buttons clear of top HUD chips and top-right Advance/Accept.
	var top: float = COLUMN_TOP
	var viewport := get_viewport()
	if viewport:
		var size: Vector2 = viewport.get_visible_rect().size
		if Last100ThemeTokens.layout_profile(size) == "phone_landscape" or OS.has_feature("mobile"):
			top = 140.0
	var buttons: Array[Button] = [
		scavenge_button, pipe_button, power_button, ruin_button, cache_button, incident_button,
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


func _open(scene_path: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(scene_path)
