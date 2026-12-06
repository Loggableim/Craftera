extends SceneTree

const GAME := preload("res://scenes/power_balance.tscn")

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var game = GAME.instantiate()
	root.add_child(game)
	for dimensions in [Vector2i(800,360), Vector2i(960,540), Vector2i(1080,490), Vector2i(1600,720)]:
		root.size = dimensions
		for frame in range(3):
			await process_frame
		var area := root.get_visible_rect()
		var scale := float(dimensions.y) / area.size.y
		if game.panel_art.texture == null or not game.panel_art.visible:
			fail("Imported panel image must be shown")
			return
		var gauge := game.get_node_or_null("PanelArtwork/AnalogGauge") as Control
		if gauge == null or not gauge.is_visible_in_tree() or not game.panel_art.get_global_rect().encloses(gauge.get_global_rect()):
			fail("Analog gauge must appear on the illustrated panel")
			return
		var buttons := [game.down_button, game.hold_button, game.up_button, game.close_button]
		for button in buttons:
			if not button.visible or not area.encloses(button.get_global_rect()) or button.size.x * scale < 48 or button.size.y * scale < 48:
				fail("Each action and return must fit and be at least 48 physical pixels: %s %s" % [dimensions, button.get_global_rect()])
				return
			if button.get_global_rect().intersects(game.panel_art.get_global_rect()):
				fail("Buttons must remain separate from image")
				return
		print("PASS viewport=", dimensions, " logical=", area.size, " button=", game.down_button.size, " return=", game.close_button.get_global_rect())
	var expected := Last100PowerBalanceRules.create_game("11")
	game._sidecar._desktop = false
	for direction in [0,-1,1,0,1,-1,0,0]:
		expected = Last100PowerBalanceRules.apply_input(expected, {"type":"nudge", "direction":direction})
		var button: Button = game.down_button if direction == -1 else (game.up_button if direction == 1 else game.hold_button)
		button.pressed.emit()
		await process_frame
		if int(game._state.needle) != int(expected.needle) \
				or game._dial_needle != int(expected.needle) \
				or game._dial_drift != Last100PowerBalanceRules.current_drift(expected):
			fail("Displayed gauge must follow the actual rule state")
			return
		if game.needle_bar.visible:
			fail("The legacy bar must be hidden when the analog instrument is visible")
			return
	if not game._finished or game._last_result != Last100PowerBalanceRules.finish(expected) or not game.close_button.visible:
		fail("Eight real button inputs must preserve result, digest and return")
		return
	for dimensions in [Vector2i(800,360), Vector2i(960,540), Vector2i(1080,490)]:
		await create_timer(0.7).timeout
		root.size = dimensions
		game._state = Last100PowerBalanceRules.create_game("11")
		game._finished = false
		game._set_play_enabled(true)
		game._refresh()
		for frame in range(3):
			await process_frame
		for direction in [0,-1,1,0,1,-1,0,0]:
			var button: Button = game.down_button if direction == -1 else (game.up_button if direction == 1 else game.hold_button)
			button.pressed.emit()
			await process_frame
			if game._finished:
				await create_timer(0.7).timeout
			var area := root.get_visible_rect()
			for control in [game.get_node("Margin/Column/Title"), game.get_node("Margin/Column/Mission"), game.status_label, game.needle_label, game.analog_gauge, game.down_button, game.hold_button, game.up_button, game.reward_label, game.close_button]:
				if not area.encloses(control.get_global_rect()):
					fail("Content or fixed return clipped after a real input: %s %s" % [dimensions, control.name])
					return
			if game.reward_label.get_global_rect().intersects(game.close_button.get_global_rect()):
				fail("Result text overlaps the return button")
				return
	var art: Texture2D = game.panel_art.texture
	game.panel_art.texture = null
	game._layout_workbench()
	if not game.panel_art.visible or not game.analog_gauge.is_visible_in_tree() or game.needle_bar.visible:
		fail("Missing artwork must show the drawn analog instrument")
		return
	game.panel_art.texture = art
	print("PASS eight button signals, analog needle and drift, fallback, rules/digests and return at each small viewport")
	game.queue_free()
	await process_frame
	quit(0)
