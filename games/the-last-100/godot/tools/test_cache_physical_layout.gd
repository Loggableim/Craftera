extends SceneTree
const SCENE := preload("res://scenes/cache_crack.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_size = Vector2i(1280,720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	for dimensions: Vector2i in [Vector2i(800,360), Vector2i(960,540), Vector2i(1080,490)]:
		root.size = dimensions
		await process_frame
		var game := SCENE.instantiate()
		game._mobile_copy = true
		root.add_child(game)
		await process_frame
		await process_frame
		print("CACHE ASSET workbench_loaded=", game.workbench.get("_art") != null)
		game._sidecar._desktop = false
		var visible := root.get_visible_rect().size
		var scale := float(root.size.y)/visible.y
		for button: Button in [game.value0_button,game.value1_button,game.value2_button,game.value3_button,game.confirm_button,game.close_button]:
			var rect := button.get_global_rect()
			if rect.size.x*scale < 47.9 or rect.size.y*scale < 47.9 or rect.position.x < 0 or rect.position.y < 0 or rect.end.x > visible.x+1 or rect.end.y > visible.y+1:
				_fail("%s at %s: %s scale %f visible %s" % [button.name,dimensions,rect,scale,visible]); return
			if button.get_theme_font_size("font_size")*scale < 12.9:
				_fail("Button text too small: %s" % button.name); return
		for label: Label in [game.get_node("Margin/Column/Title"),game.status_label,game.progress_label,game.reward_label]:
			if label.get_theme_font_size("font_size")*scale < 12.9:
				_fail("Label text too small: %s" % label.name); return
			if not Rect2(Vector2.ZERO,visible).encloses(label.get_global_rect()):
				_fail("Label is outside window: %s %s" % [label.name,label.get_global_rect()]); return
		for i in range(5):
			var target := Last100CacheCrackRules.current_target(game._state)
			game.get_node("Margin/Column/ActionRow/Value%dButton" % target).pressed.emit()
		if game._last_result.resultDigest != "25fffb7f" or game._last_result.transcriptDigest != "865498ca":
			_fail("Replay changed."); return
		var text: String = game.reward_label.text.to_lower()
		for expected in ["2 spare parts", "2 electronics", "1 construction material", "1 gold"]:
			if not text.contains(expected):
				_fail("Incorrect local rewards: " + text); return
		if text.contains("+mats"):
			_fail("Redundant reward summary: " + text); return
		# Inspect the response while the original completion animation is in flight.
		await create_timer(0.065).timeout
		game._kernel_post_pending = true
		game._on_sidecar_snapshot({"ok":true,"command":{"type":"minigame-reward","ok":true,"detail":{"minigameId":"minigame.cache-crack","score":100}}})
		if not game.reward_label.text.contains("Bunker delivery unconfirmed") or Last100ScavengeDemoState.last_applied_to_kernel:
			_fail("A reply without a grant must remain unconfirmed."); return
		await process_frame
		print("CACHE END physical=", dimensions, " logical=", visible, " scale=", scale, " reward=", game.reward_label.get_global_rect(), " reward_scale=", game.reward_label.scale, " return=", game.close_button.get_global_rect())
		if not Rect2(Vector2.ZERO,visible).encloses(game.reward_label.get_global_rect()) or not Rect2(Vector2.ZERO,visible).encloses(game.close_button.get_global_rect()):
			_fail("End result or return is outside window."); return
		if game.reward_label.get_global_rect().intersects(game.close_button.get_global_rect()):
			_fail("Result overlaps the return button."); return
		game._kernel_post_pending = true
		game._on_sidecar_snapshot({"ok":true,"command":{"type":"minigame-reward","ok":true,"detail":{
			"minigameId":"minigame.cache-crack","score":100,"appliedToKernel":true,"rewards":{"spare-parts":2}}}})
		if not Last100ScavengeDemoState.last_applied_to_kernel or not game.reward_label.text.contains("2 spare parts") or not game.reward_label.text.contains("Delivered"):
			_fail("Only confirmed host rewards should be described as delivered."); return
		await create_timer(0.10).timeout
		if not Rect2(Vector2.ZERO,visible).encloses(game.reward_label.get_global_rect()) or game.reward_label.get_global_rect().intersects(game.close_button.get_global_rect()):
			_fail("Confirmed result must remain visible and separate from return."); return
		game.queue_free()
		await process_frame
	print("PASS cache: physical targets, font, bounds, actual rewards and replay at three window sizes.")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
