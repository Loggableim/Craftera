extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var game = load("res://scenes/power_balance.tscn").instantiate()
	root.add_child(game)
	var buttons := [game.down_button, game.hold_button, game.up_button]
	var initial := 0
	for button in buttons:
		if button.text.contains("★"):
			initial += 1
	if initial != 1:
		_fail("First step must show exactly one recommendation.")
		return
	var expected := Last100PowerBalanceRules.create_game("11")
	for direction in [0, -1, 1, 0, 1, -1, 0, 0]:
		expected = Last100PowerBalanceRules.apply_input(expected, {"type": "nudge", "direction": direction})
		game._submit(direction)
		for button in buttons:
			if button.text.contains("★") or button.text.contains("→"):
				_fail("Later steps must not reveal a recommendation.")
				return
	var result := Last100PowerBalanceRules.finish(expected)
	if game._last_result != result:
		_fail("Played result must preserve the deterministic score, rewards, and digests.")
		return
	game.queue_free()
	await process_frame
	print("PASS: first-step hint and deterministic eight-step result")
	quit(0)

func _fail(message: String) -> void:
	printerr("FAIL: " + message)
	quit(1)


