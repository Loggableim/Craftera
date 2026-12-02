extends Control
## The Sealing intro — reviewable cinematic path + hand-animated fallback.
## If `intro-sealing.ogv` exists and USE_REVIEW_VIDEO is true, plays AI video (Skip always on).
## Otherwise: solid-color beat panels + Tween (AI intro stills unhooked for CC0 ship).
## Does not tick the kernel.

const MENU_SCENE := "res://scenes/main_menu.tscn"
## Flip to true after you approve `assets/cinematics/intro-sealing-review.mp4` / `.ogv`.
## Default stays solid panels; do not enable without reviewing INTRO_REVIEW.md + CC0 clearance.
const USE_REVIEW_VIDEO := false
const REVIEW_VIDEO_PATH := "res://assets/cinematics/intro-sealing.ogv"

@onready var caption: Label = $CaptionBar/VBox/Caption
@onready var chapter: Label = $CaptionBar/VBox/Chapter
@onready var ash: CPUParticles2D = $Stage/Ash
@onready var skyline: Control = $Stage/Skyline
@onready var skyline_art: ColorRect = $Stage/Skyline/Art
@onready var hatch: Control = $Stage/Hatch
@onready var shaft: Control = $Stage/Shaft
@onready var seal_plate: Label = $Stage/SealPlate
@onready var title_card: Label = $Stage/TitleCard
@onready var runners: Control = $Stage/Runners
@onready var runners_art: ColorRect = $Stage/Runners/Art
@onready var skip_button: Button = $SkipButton
@onready var continue_button: Button = $ContinueButton
@onready var review_video: VideoStreamPlayer = $ReviewVideo

var _playing: bool = false
var _leg_loop: Tween
var _mode: String = "plates"


func _ready() -> void:
	_apply_safe_area_chrome()
	if skip_button and not skip_button.pressed.is_connected(_on_skip):
		skip_button.pressed.connect(_on_skip)
	if continue_button and not continue_button.pressed.is_connected(_on_skip):
		continue_button.pressed.connect(_on_skip)
	if continue_button:
		continue_button.visible = false
		continue_button.disabled = true
	if review_video and not review_video.finished.is_connected(_on_review_finished):
		review_video.finished.connect(_on_review_finished)
	_reset_stage()
	play_intro()


func _apply_safe_area_chrome() -> void:
	var safe: Rect2 = DisplayServer.get_display_safe_area()
	var screen: Vector2 = Vector2(DisplayServer.screen_get_size())
	if screen.x <= 0.0 or screen.y <= 0.0:
		return
	var inset_left: float = maxf(safe.position.x, 16.0)
	var inset_right: float = maxf(screen.x - safe.end.x, 16.0)
	var inset_bottom: float = maxf(screen.y - safe.end.y, 8.0)
	if skip_button:
		skip_button.offset_left = -220.0 - inset_right + 16.0
		skip_button.offset_right = -inset_right
		skip_button.offset_top = -52.0 - inset_bottom
		skip_button.offset_bottom = -inset_bottom
	if continue_button:
		continue_button.offset_left = inset_left
		continue_button.offset_right = inset_left + 264.0
		continue_button.offset_top = -52.0 - inset_bottom
		continue_button.offset_bottom = -inset_bottom
	var caption_bar: Control = get_node_or_null("CaptionBar") as Control
	if caption_bar:
		caption_bar.offset_left = inset_left
		caption_bar.offset_right = -inset_right
		caption_bar.offset_top = -118.0 - inset_bottom
		caption_bar.offset_bottom = -60.0 - inset_bottom
	var vignette: Control = get_node_or_null("CaptionVignette") as Control
	if vignette:
		vignette.offset_top = -200.0 - inset_bottom


func play_intro() -> void:
	if _playing:
		return
	_playing = true
	if USE_REVIEW_VIDEO and _can_play_review_video():
		_mode = "video"
		_run_review_video()
	else:
		_mode = "plates"
		_run_sequence()


func play_attack() -> void:
	pass


func _can_play_review_video() -> bool:
	if review_video == null:
		return false
	if review_video.stream != null:
		return true
	if not ResourceLoader.exists(REVIEW_VIDEO_PATH):
		return false
	var stream: Resource = load(REVIEW_VIDEO_PATH)
	if stream == null:
		return false
	review_video.stream = stream
	return true


func _run_review_video() -> void:
	_set_alpha(skyline, 0.0)
	_set_alpha(hatch, 0.0)
	_set_alpha(shaft, 0.0)
	_set_alpha(runners, 0.0)
	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 0.0)
	if ash:
		ash.emitting = false
	if review_video:
		review_video.visible = true
		review_video.play()
	_beat("THE SEALING", "Ashfall. The Compact. Capacity is a seal.")
	if skip_button:
		skip_button.text = "Skip — Main menu"


func _on_review_finished() -> void:
	_set_alpha(title_card, 1.0)
	_beat("THE LAST 100", "You are the founding crew of that seal.")
	if continue_button:
		continue_button.visible = true
		continue_button.disabled = false
		continue_button.text = "Continue — Main menu"
	_playing = false


func _reset_stage() -> void:
	_stop_leg_bob()
	if review_video:
		review_video.visible = false
		review_video.stop()
	_set_alpha(skyline, 1.0)
	_set_alpha(hatch, 0.0)
	_set_alpha(shaft, 0.0)
	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 0.0)
	_set_alpha(runners, 0.0)
	if runners:
		runners.position = Vector2(0.0, 40.0)
	if ash:
		ash.emitting = true
	# Beat 1 hook — sparse bunker, clear stakes.
	_beat("SPARSE BUNKER", "One sealed shaft. Empty bays. Loot to grow — size draws raids.")


func _run_sequence() -> void:
	await get_tree().create_timer(0.7).timeout
	_beat("ASHFALL", "Open air is poison. The surface is spent.")
	await get_tree().create_timer(1.1).timeout
	await _fade(skyline, 1.0, 0.0)

	_set_alpha(hatch, 1.0)
	_set_alpha(runners, 1.0)
	if runners:
		runners.position = Vector2(-40.0, 80.0)
	_beat("THE COMPACT", "Scavenge parts. Grow the bunker. Growth attracts threats.")
	if runners:
		var tw := create_tween()
		tw.tween_property(runners, "position:x", 120.0, 1.3).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		await tw.finished
	else:
		await get_tree().create_timer(1.3).timeout

	_set_alpha(hatch, 0.0)
	_set_alpha(runners, 0.0)
	_set_alpha(shaft, 1.0)
	_beat("DESCENT", "Ammo and scrap hold the ridge. Stay small or learn to fight.")
	await get_tree().create_timer(1.3).timeout

	_set_alpha(shaft, 0.0)
	_set_alpha(seal_plate, 1.0)
	_beat("THE SEAL", "The plate reads one hundred. Capacity is a seal — not a hope.")
	await get_tree().create_timer(1.5).timeout

	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 1.0)
	_beat("THE LAST 100", "Founding crew. Keep the seal. Raid when size draws fire.")
	await get_tree().create_timer(1.1).timeout

	if continue_button:
		continue_button.visible = true
		continue_button.disabled = false
		continue_button.text = "Continue — Main menu"
	if skip_button:
		skip_button.text = "Skip — Main menu"
	_playing = false
	_beat("THE LAST 100", "Capacity is a seal. Grow carefully — threats scale with you.")


func _start_leg_bob() -> void:
	_stop_leg_bob()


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
		await get_tree().create_timer(0.55).timeout
		return
	_set_alpha(node, from_a)
	var tw := create_tween()
	tw.tween_property(node, "modulate:a", to_a, 0.75)
	await tw.finished


func _on_skip() -> void:
	if review_video and review_video.is_playing():
		review_video.stop()
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(MENU_SCENE)
