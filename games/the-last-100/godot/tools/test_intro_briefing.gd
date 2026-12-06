extends SceneTree
## Use a fresh isolated Godot profile; no editor import required.

const INTRO := preload("res://scenes/intro.tscn")
const CREW_PATH := "res://scenes/crew_builder.tscn"

func _initialize() -> void:
	call_deferred("_run")

func _make_briefing() -> Control:
	var intro := INTRO.instantiate()
	root.add_child(intro)
	# Desktop headless starts the desktop cinematic, while Android starts briefing.
	# Disconnect those two desktop routes before exercising the mobile signals.
	var skip := intro.get_node("SkipButton") as Button
	var next := intro.get_node("ContinueButton") as Button
	if skip.pressed.is_connected(intro._on_skip):
		skip.pressed.disconnect(intro._on_skip)
	if next.pressed.is_connected(intro._on_skip):
		next.pressed.disconnect(intro._on_skip)
	intro.call("_start_briefing")
	return intro

func _run() -> void:
	if FileAccess.file_exists("user://last100_run_state.json"):
		_fail("Use an isolated Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.get_node("Last100Audio").call("set_voice_language", "en")
	var intro := _make_briefing()
	await create_timer(0.8).timeout
	var back := intro.find_child("BriefingBackButton", true, false) as Button
	var next := intro.get_node("ContinueButton") as Button
	var skip := intro.get_node("SkipButton") as Button
	var background := intro.find_child("BriefingBackground", true, false) as TextureRect
	var foreground := intro.find_child("BriefingForeground", true, false) as TextureRect
	if back == null or background == null or foreground == null or not intro.has_method("_briefing_texture"):
		_fail("Briefing needs separate background, foreground and back navigation.")
		return
	if intro.call("_briefing_texture", "res://not-a-real-briefing-image.png") != null:
		_fail("A missing optional image must fall back without a texture.")
		return
	if not back.disabled or next.disabled or not next.visible or skip.disabled or not skip.visible:
		_fail("First card must be immediately skippable, with Back disabled.")
		return
	var title := intro.get_node("CaptionBar/VBox/Chapter") as Label
	var caption := intro.get_node("CaptionBar/VBox/Caption") as Label
	if title.text != "ASHFALL" or caption.text.is_empty():
		_fail("First briefing text must remain readable.")
		return
	if background.get_meta("briefing_path") != "res://assets/ui/generated/briefing/ashfall_background.png" or foreground.get_meta("briefing_path") != "res://assets/ui/generated/briefing/ashfall_foreground.png":
		_fail("First card must select both ashfall image paths.")
		return
	var first_art := background.texture
	next.pressed.emit()
	if int(intro.get("_briefing_page")) != 1 or title.text != "THE SEAL" or back.disabled:
		_fail("Continue must advance one card and enable Back.")
		return
	if background.get_meta("briefing_path") != "res://assets/ui/generated/briefing/seal_background.png" or foreground.get_meta("briefing_path") != "res://assets/ui/generated/briefing/seal_foreground.png":
		_fail("Second card must select both seal image paths.")
		return
	var second_art := background.texture
	if first_art != null and second_art != null and first_art == second_art:
		_fail("Distinct available background images must change with the card.")
		return
	back.pressed.emit()
	if int(intro.get("_briefing_page")) != 0 or title.text != "ASHFALL" or not back.disabled:
		_fail("Back must restore the prior card and stop at the first.")
		return
	next.pressed.emit()
	next.pressed.emit()
	if int(intro.get("_briefing_page")) != 2 or title.text != "YOUR FIRST DAYS" or next.text != "Choose crew":
		_fail("The final card must offer immediate crew selection.")
		return
	if background.get_meta("briefing_path") != "res://assets/ui/generated/briefing/first_days_background.png" or foreground.get_meta("briefing_path") != "res://assets/ui/generated/briefing/first_days_foreground.png":
		_fail("Final card must select both first-days image paths.")
		return
	next.pressed.emit()
	await process_frame
	await process_frame
	if current_scene == null or current_scene.scene_file_path != CREW_PATH:
		_fail("Final Continue must open the crew builder.")
		return
	current_scene.queue_free()
	current_scene = null
	intro.queue_free()
	await process_frame
	intro = _make_briefing()
	skip = intro.get_node("SkipButton") as Button
	skip.pressed.emit()
	await process_frame
	await process_frame
	if current_scene == null or current_scene.scene_file_path != CREW_PATH:
		_fail("Skip must open the crew builder from the first card.")
		return
	print("PASS: optional image fallback, separate layers, briefing back/next/skip.")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
