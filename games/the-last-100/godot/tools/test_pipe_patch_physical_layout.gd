extends SceneTree
const SCENE := preload("res://scenes/pipe_patch.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_size = Vector2i(1280,720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var game := SCENE.instantiate()
	game._mobile_copy = true
	root.add_child(game)
	for physical: Vector2i in [Vector2i(800,360), Vector2i(960,540), Vector2i(1080,490), Vector2i(1600,720), Vector2i(800,360)]:
		root.size = physical
		for i in range(4): await process_frame
		var area := root.get_visible_rect()
		var scale := float(physical.y) / area.size.y
		var suggested: Button
		for button: Button in game._link_buttons:
			if str(button.get_meta("link_key")) == game._suggested_link_key(): suggested = button
		for button: Button in [game.finish_button,game.close_button,suggested]:
			if button == null or not area.encloses(button.get_global_rect()) or button.size.x * scale < 47.9 or button.size.y * scale < 47.9:
				_fail("Touch target outside or below 48 physical pixels at %s: %s %s, area %s" % [physical,button.name if button else "missing",button.get_global_rect() if button else "missing",area]); return
			if button.get_theme_font_size("font_size") * scale < 12.9:
				_fail("Action text is below 13 physical pixels at %s" % physical); return
		if not game.get_node("Margin/Column/LinkScroll").get_global_rect().encloses(suggested.get_global_rect()):
			_fail("The suggested link must be visible inside its scroll area."); return
		for label: Label in [game.get_node("Margin/Column/Title"),game.get_node("Margin/Column/Mission"),game.status_label,game.reward_label]:
			if not area.encloses(label.get_global_rect()) or label.get_theme_font_size("font_size") * scale < 12.9:
				_fail("Readable text is outside view or too small at %s: %s" % [physical,label.name]); return
		print("PASS pipe physical=",physical," logical=",area.size," touch=",game.close_button.size * scale)
	game._sidecar._desktop = false
	for i in range(4):
		var chosen: Button
		for button: Button in game._link_buttons:
			if str(button.get_meta("link_key")) == game._suggested_link_key(): chosen = button
		if chosen == null: _fail("Missing suggested connection."); return
		chosen.pressed.emit()
		await process_frame
	if not game._finished or game._last_result.score != 100 or game._last_result.transcriptDigest != "a023673d" or game._last_result.resultDigest != "3656d50b":
		_fail("Actual actions must preserve the v1 replay."); return
	await process_frame
	var area := root.get_visible_rect()
	if not area.encloses(game.close_button.get_global_rect()) or not area.encloses(game.reward_label.get_global_rect()):
		_fail("Result and return must remain visible after completion: result %s return %s area %s" % [game.reward_label.get_global_rect(),game.close_button.get_global_rect(),area]); return
	if game.reward_label.get_global_rect().intersects(game.close_button.get_global_rect()):
		_fail("Result must not overlap return."); return
	print("PASS pipe actual selections and v1 result.")
	game.queue_free()
	await process_frame
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
