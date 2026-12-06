extends SceneTree

const SCENE := preload("res://scenes/cache_crack.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	for dimensions: Vector2i in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(1080, 490)]:
		var viewport := SubViewport.new()
		viewport.size = dimensions
		root.add_child(viewport)
		var game := SCENE.instantiate()
		game._mobile_copy = true
		viewport.add_child(game)
		await process_frame
		await process_frame
		game._sidecar._desktop = false
		var bounds: Rect2 = game.get_global_rect()
		for button: Button in [game.value0_button, game.value1_button, game.value2_button, game.value3_button, game.confirm_button, game.close_button]:
			if not button.is_visible_in_tree() or button.size.x < 48 or button.size.y < 48 or not bounds.encloses(button.get_global_rect()):
				_fail("Touch target %s outside %s: %s" % [button.name, dimensions, button.get_global_rect()]); return
		for label: Label in [game.status_label, game.progress_label, game.reward_label]:
			if not label.is_visible_in_tree() or not bounds.encloses(label.get_global_rect()):
				_fail("Status or rule outside %s: %s %s" % [dimensions, label.name, label.get_global_rect()]); return
		for i in range(5):
			var value := Last100CacheCrackRules.current_target(game._state)
			game.get_node("Margin/Column/ActionRow/Value%dButton" % value).pressed.emit()
		if not game._finished or game._last_result.score != 100 or game._last_result.transcriptDigest != "865498ca" or game._last_result.resultDigest != "25fffb7f":
			_fail("Completed replay differs at %s." % [dimensions]); return
		var rewards := {}
		for reward: Dictionary in game._last_result.rewards:
			rewards[str(reward.resource)] = int(reward.amount)
		if rewards != {"spare-parts":2,"electronics":2,"construction-material":1,"gold":1}:
			_fail("The perfect route must preserve its earned supplies."); return
		if not bounds.encloses(game.close_button.get_global_rect()) or game.close_button.disabled:
			_fail("Return must remain available at %s." % [dimensions]); return
		viewport.queue_free()
		await process_frame
	print("PASS cache: 48px controls, status, return, seed-11 score and replay at three viewports.")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
