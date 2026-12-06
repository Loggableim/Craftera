extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var game: Variant = load("res://scenes/cache_crack.tscn").instantiate()
	game._mobile_copy = true
	root.add_child(game)
	game._sidecar._desktop = false
	game._disable_auto_translate()
	game._refresh()
	assert(game.status_label.text.contains("choose"))
	assert(game.reward_label.text.contains("finishing early"))
	var target: int = Last100CacheCrackRules.current_target(game._state)
	game.get_node("Margin/Column/ActionRow/Value%dButton" % target).pressed.emit()
	assert(game._state.step == 1 and game.status_label.text.contains("Match!"))
	var wrong: int = (Last100CacheCrackRules.current_target(game._state) + 1) % 4
	game.get_node("Margin/Column/ActionRow/Value%dButton" % wrong).pressed.emit()
	assert(game._state.step == 2 and game.status_label.text.contains("No match"))
	game.confirm_button.pressed.emit()
	assert(game._finished and game._state.confirmed)
	assert(game._last_result.score == 20 and game._last_result.rewards.size() == 1)
	assert(game.reward_label.text.contains("Recovered") and not game.reward_label.text.contains("score"))
	assert(game.close_button.text == "Back to bunker")
	print("PASS cache offline: matching dial, missed dial, early finish, 1 spare part")
	game.queue_free()
	await process_frame
	quit(0)

