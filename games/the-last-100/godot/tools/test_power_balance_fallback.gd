extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var game = load("res://scenes/power_balance.tscn").instantiate()
	game._android_fuel_only = true
	root.add_child(game)
	game._sidecar._desktop = false
	game.panel_art.texture = null
	for dimensions in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(2392, 1080)]:
		root.size = dimensions
		for frame in range(4): await process_frame
		game._layout_workbench()
		await process_frame
		var area := root.get_visible_rect()
		var scale := minf(float(dimensions.x) / area.size.x, float(dimensions.y) / area.size.y)
		if not game.panel_art.visible or not game.analog_gauge.is_visible_in_tree() or game.needle_bar.visible:
			fail("Missing image must show the drawn analog instrument: %s" % dimensions)
			return
		for button in [game.down_button, game.hold_button, game.up_button, game.close_button]:
			if not area.encloses(button.get_global_rect()) or button.size.x * scale < 47.99 or button.size.y * scale < 47.99 or button.get_global_rect().intersects(game.panel_art.get_global_rect()):
				fail("Touch target must fit outside instrument: %s %s" % [dimensions, button.get_global_rect()])
				return
		print("PASS fallback viewport ", dimensions, " gauge ", game.analog_gauge.get_global_rect())
	var mock_art := ImageTexture.create_from_image(Image.create(4, 4, false, Image.FORMAT_RGBA8))
	game.panel_art.texture = mock_art
	game._layout_workbench()
	if game.panel_art.texture != mock_art or not game.panel_art.visible:
		fail("Available review artwork must retain priority")
		return
	game.panel_art.texture = null
	game._layout_workbench()
	var expected := Last100PowerBalanceRules.create_game("11")
	for direction in [0,-1,1,0,1,-1,0,0]:
		expected = Last100PowerBalanceRules.apply_input(expected, {"type":"nudge", "direction":direction})
		var button: Button = game.down_button if direction == -1 else (game.up_button if direction == 1 else game.hold_button)
		button.pressed.emit()
		await process_frame
		if game._dial_needle != int(expected.needle) or game._dial_drift != Last100PowerBalanceRules.current_drift(expected):
			fail("Gauge must follow real needle and drift")
			return
	if not game._finished or game._last_result != Last100PowerBalanceRules.finish(expected):
		fail("Eight inputs must keep original scoring and digest")
		return
	print("PASS fallback, eight inputs, actual needle/drift and deterministic result")
	quit(0)
