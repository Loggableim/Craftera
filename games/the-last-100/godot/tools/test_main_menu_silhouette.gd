extends SceneTree

const MENU := preload("res://scenes/main_menu.tscn")
const HERO_ART := "res://assets/ui/generated/main-menu/bunker-entry-v2.png"

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var menu := MENU.instantiate()
	root.add_child(menu)
	for viewport_size in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(1080, 490), Vector2i(1100, 600), Vector2i(1600, 720)]:
		root.size = viewport_size
		await process_frame
		await process_frame
		var art := menu.get_node("Screen/BunkerSilhouette") as Control
		var picture := menu.get_node("Screen/BackgroundImage") as TextureRect
		var title := menu.get_node("Screen/Brand/Title") as Label
		var body := menu.get_node("Screen/Brand/Body") as Label
		var nav := menu.get_node("Screen/Brand/Nav") as Container
		var panel := menu.get_node("Screen/BottomWash") as ColorRect
		var has_picture := ResourceLoader.exists(HERO_ART) or (OS.has_feature("editor") and FileAccess.file_exists(HERO_ART))
		if has_picture and (picture.texture == null or not picture.visible or art.visible):
			_fail("The new illustration must replace the geometric fallback when present.")
			return
		if picture.texture == null and (not art.visible or art.size.x < 300 or art.size.y < 150):
			_fail("Missing background must leave a visible geometric fallback.")
			return
		if not title.visible or title.text != "THE LAST 100" or not body.visible or body.text.contains("demo"):
			_fail("The native title and story introduction must remain visible.")
			return
		var start := nav.get_node("NextButton") as Button
		var story := nav.get_node("IntroButton") as Button
		if start.get_global_rect().end.y > story.get_global_rect().position.y:
			_fail("The primary action needs its own row ahead of the story.")
			return
		var hero := picture as Control if picture.visible else art
		if not panel.get_global_rect().encloses(title.get_global_rect()) or panel.get_global_rect().intersects(hero.get_global_rect()):
			_fail("The illustrated hero and title controls must occupy separate areas.")
			return
		var buttons: Array[Button] = []
		var screen_scale := minf(float(viewport_size.x) / root.get_visible_rect().size.x, float(viewport_size.y) / root.get_visible_rect().size.y)
		for name in ["IntroButton", "NextButton", "MuteButton"]:
			var button := nav.get_node_or_null(name) as Button
			if button == null or not button.is_visible_in_tree() or button.disabled or minf(button.size.x, button.size.y) * screen_scale < 48 or not root.get_visible_rect().encloses(button.get_global_rect()):
				_fail("Menu action must remain visible and usable at %s: %s" % [viewport_size, name])
				return
			if title.get_global_rect().intersects(button.get_global_rect()) or not panel.get_global_rect().encloses(button.get_global_rect()):
				_fail("Title and menu actions must fit inside the control panel")
				return
			for other in buttons:
				if other.get_global_rect().intersects(button.get_global_rect()):
					_fail("Menu actions overlap")
					return
			buttons.append(button)
		if not nav.get_node("IntroButton").pressed.is_connected(menu.open_intro) or not nav.get_node("NextButton").pressed.is_connected(menu.go_next):
			_fail("Story and crew navigation must remain connected")
			return
		print("PASS physical=%s logical=%s fallback=%s title=%s actions=%s" % [viewport_size, root.get_visible_rect().size, art.visible, title.get_global_rect(), nav.get_global_rect()])
	var mute := menu.get_node("Screen/Brand/Nav/MuteButton") as Button
	var audio := root.get_node("Last100Audio")
	var was_muted: bool = audio.is_muted()
	mute.pressed.emit()
	var changed: bool = audio.is_muted() != was_muted and mute.text == ("Mute" if was_muted else "Unmute")
	mute.pressed.emit()
	if not changed or audio.is_muted() != was_muted:
		_fail("The menu toggle must update the audio state and expose the reverse action.")
		return
	menu.queue_free()
	await process_frame
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
