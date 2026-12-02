extends Control
## Hand-animated intro: The Sealing.
## Stylized Compact runners + hatch seal. No AI video stream.
## Skip / Continue return to the main menu. Does not tick the kernel.

const MENU_SCENE := "res://scenes/main_menu.tscn"

@onready var caption: Label = $CaptionBar/VBox/Caption
@onready var chapter: Label = $CaptionBar/VBox/Chapter
@onready var ash: CPUParticles2D = $Stage/Ash
@onready var skyline: Control = $Stage/Skyline
@onready var hatch: Control = $Stage/Hatch
@onready var shaft: Control = $Stage/Shaft
@onready var seal_plate: Label = $Stage/SealPlate
@onready var title_card: Label = $Stage/TitleCard
@onready var runners: Control = $Stage/Runners
@onready var skip_button: Button = $SkipButton
@onready var continue_button: Button = $ContinueButton

var _playing: bool = false
var _leg_loop: Tween


func _ready() -> void:
	if skip_button and not skip_button.pressed.is_connected(_on_skip):
		skip_button.pressed.connect(_on_skip)
	if continue_button and not continue_button.pressed.is_connected(_on_skip):
		continue_button.pressed.connect(_on_skip)
	if continue_button:
		continue_button.visible = false
		continue_button.disabled = true
	_reset_stage()
	play_intro()


func play_intro() -> void:
	if _playing:
		return
	_playing = true
	_run_sequence()


func play_attack() -> void:
	# Attack interstitial is its own scene. Kept for API parity with the old intro hook.
	pass


func _reset_stage() -> void:
	_stop_leg_bob()
	_set_alpha(skyline, 1.0)
	_set_alpha(hatch, 0.0)
	_set_alpha(shaft, 0.0)
	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 0.0)
	_set_alpha(runners, 0.0)
	if runners:
		runners.position = Vector2(-120.0, 250.0)
	if ash:
		ash.emitting = true
	_beat("PROLOGUE", "Ashfall did not end the world in a night.")


func _run_sequence() -> void:
	await get_tree().create_timer(1.4).timeout
	_beat("ASHFALL", "The sky thickened. Open air became a ration.")
	await _fade(skyline, 1.0, 0.25)
	await get_tree().create_timer(1.6).timeout

	_set_alpha(skyline, 0.0)
	_set_alpha(hatch, 1.0)
	_set_alpha(runners, 1.0)
	_start_leg_bob()
	_beat("THE COMPACT", "Sealed habitats kept the ledgers. Most vaults never finished.")
	if runners:
		var tw := create_tween()
		tw.tween_property(runners, "position:x", 420.0, 2.6).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		await tw.finished
	else:
		await get_tree().create_timer(2.6).timeout
	_stop_leg_bob()

	_set_alpha(hatch, 0.0)
	_set_alpha(runners, 0.0)
	_set_alpha(shaft, 1.0)
	if runners:
		runners.position = Vector2(520.0, 210.0)
		_set_alpha(runners, 1.0)
	_beat("DESCENT", "Whoever reached the hydro-works shaft went down before the surface gate locked.")
	await get_tree().create_timer(1.2).timeout
	if runners:
		var down := create_tween()
		down.tween_property(runners, "position:y", 360.0, 1.8).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
		await down.finished

	_set_alpha(shaft, 0.35)
	_set_alpha(runners, 0.0)
	_set_alpha(seal_plate, 1.0)
	_beat("THE SEAL", "The plate reads one hundred. Capacity is not a hope.")
	await get_tree().create_timer(2.8).timeout

	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 1.0)
	_beat("THE LAST 100", "You are the founding crew of that seal.")
	await get_tree().create_timer(2.4).timeout

	if continue_button:
		continue_button.visible = true
		continue_button.disabled = false
	if skip_button:
		skip_button.text = "Continue — Main menu"
	_playing = false
	_beat("THE LAST 100", "Capacity is a seal. Keep the hundred alive.")


func _start_leg_bob() -> void:
	_stop_leg_bob()
	if runners == null:
		return
	var base_y := runners.position.y
	_leg_loop = create_tween().set_loops()
	_leg_loop.tween_property(runners, "position:y", base_y - 6.0, 0.14)
	_leg_loop.tween_property(runners, "position:y", base_y + 2.0, 0.14)


func _stop_leg_bob() -> void:
	if _leg_loop and _leg_loop.is_valid():
		_leg_loop.kill()
	_leg_loop = null


func _beat(chapter_text: String, caption_text: String) -> void:
	if chapter:
		chapter.text = chapter_text
	if caption:
		caption.text = caption_text


func _set_alpha(node: CanvasItem, a: float) -> void:
	if node == null:
		return
	var c := node.modulate
	c.a = a
	node.modulate = c


func _fade(node: CanvasItem, from_a: float, to_a: float) -> void:
	if node == null:
		await get_tree().create_timer(0.8).timeout
		return
	_set_alpha(node, from_a)
	var tw := create_tween()
	tw.tween_property(node, "modulate:a", to_a, 1.4)
	await tw.finished


func _on_skip() -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(MENU_SCENE)
