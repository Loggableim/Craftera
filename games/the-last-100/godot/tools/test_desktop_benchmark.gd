extends SceneTree

class FakeClient extends Node:
	signal snapshot_received(snapshot: Dictionary)
	signal sidecar_unavailable(message: String)
	signal command_failed(message: String)
	var connected := true
	var sent: Array = []
	func is_desktop() -> bool:
		return true
	func refresh_snapshot() -> void:
		sent.append({"type":"snapshot"})
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type": type, "payload": payload})

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene = load("res://scenes/desktop_benchmark.tscn")
	if scene == null:
		_fail("Benchmark scene must exist")
		return
	var dialog = scene.instantiate()
	root.add_child(dialog)
	var client := FakeClient.new()
	root.add_child(client)
	dialog._client = client
	var frozen := "a".repeat(64)
	var eligible := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "stateHash":frozen, "benchmark":{"status":"eligible", "population":100}}
	dialog._sync(eligible)
	if dialog.submit.disabled:
		_fail("Eligible bunker must be submittable")
		return
	dialog._submit()
	dialog._submit()
	if client.sent.size() != 1 or client.sent[0] != {"type":"submit-benchmark", "payload":{"expectedBunkerId":"bunker-a", "expectedSessionEpoch":"epoch-a", "expectedCheckpointHash":frozen}}:
		_fail("Submit must bind the displayed bunker, session and hash exactly once")
		return
	var accepted := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "command":{"type":"submit-benchmark", "ok":true}, "benchmark":{"status":"pending", "population":100, "checkpointHash":frozen}}
	var wrong_epoch := accepted.duplicate(true)
	wrong_epoch.sessionEpoch = "epoch-b"
	dialog._sync(wrong_epoch)
	if not dialog.submit.disabled or not dialog.status.text.contains("unconfirmed"):
		_fail("A reply from another session must not confirm submission")
		return
	dialog._sync(eligible)
	if dialog.submit.disabled:
		_fail("A fresh eligible snapshot must allow a new submission after rejection")
		return
	dialog._submit()
	dialog._sync(accepted)
	if not dialog.submit.disabled:
		_fail("Pending submission must be disabled")
		return
	dialog._show_ranking({"scope":"local", "version":"v1", "entries":[]})
	if not dialog.ranking.text.contains("Test running"):
		_fail("Pending ranking must explain when the result appears")
		return
	dialog._sync({"bunkerId":"bunker-b", "benchmark":{"status":"completed", "population":100, "survivalTicks":777}})
	if dialog.status.text.contains("777"):
		_fail("Result from another bunker must not replace the current one")
		return
	dialog._sync({"bunkerId":"bunker-a", "benchmark":{"status":"completed", "population":100, "survivalTicks":123}, "benchmarkRanking":{"scope":"local", "version":"v1", "entries":[{"rank":1,"bunkerId":"bunker-a","survivalTicks":123}]}})
	if not dialog.status.text.contains("123") or not dialog.ranking.text.contains("123") or not dialog.ranking.text.to_lower().contains("local"):
		_fail("Confirmed result and actual local ranking must be shown")
		return
	var ties := {"scope":"local", "version":"v1", "entries":[{"rank":1,"bunkerId":"bunker-a","survivalTicks":123}, {"rank":1,"bunkerId":"bunker-b","survivalTicks":123}, {"rank":3,"bunkerId":"bunker-c","survivalTicks":100}]}
	dialog._show_ranking(ties)
	if not dialog.ranking.text.contains("Rank 1 · Bunker bunker-a · 123 ticks · YOUR BUNKER") or not dialog.ranking.text.contains("Rank 1 · Bunker bunker-b · 123 ticks") or not dialog.ranking.text.contains("Rank 3 · Bunker bunker-c · 100 ticks"):
		_fail("Equal scores must retain both host-provided shared ranks.")
		return
	dialog._refresh()
	if not dialog.status.text.contains("123") or not dialog.ranking.text.to_lower().contains("refresh"):
		_fail("Refreshing must retain the confirmed result and mark the ranking as refreshing.")
		return
	# The status GET can succeed before the subsequent ranking request fails.
	dialog._sync({"bunkerId":"bunker-a", "benchmark":{"status":"completed", "population":100, "survivalTicks":123}})
	dialog._failed("ranking request failed")
	if not dialog.status.text.contains("123") or not dialog.status.text.to_lower().contains("last confirmed") or not dialog.ranking.text.to_lower().contains("unavailable"):
		_fail("A ranking failure must retain and label the last confirmed result.")
		return
	dialog._sync({"bunkerId":"bunker-b", "benchmark":{"status":"completed", "population":100, "survivalTicks":777}})
	dialog._failed("connection lost")
	if dialog.status.text.contains("123") or dialog.status.text.contains("777"):
		_fail("A bunker identity change must not expose another bunker's cached result.")
		return
	dialog._sync({"bunkerId":"bunker-a", "benchmark":{"status":"completed", "population":100, "survivalTicks":123}, "benchmarkRanking":ties})
	# A later visit can have fewer residents and a different ranking ruleset.
	var later = scene.instantiate()
	root.add_child(later)
	later._client = client
	later._sync({"bunkerId":"bunker-a", "benchmark":{"status":"completed", "population":90, "bunkerId":"bunker-a", "version":"last100-survival-v1", "result":{"survivalTicks":123}}, "benchmarkRanking":{"scope":"local", "version":"last100-survival-v1", "entries":[{"rank":1,"bunkerId":"bunker-a","survivalTicks":123}]}})
	if not later.submit.disabled or not later.status.text.to_lower().contains("archived") or not later.ranking.text.contains("Rank 1 · Bunker bunker-a · 123 ticks · YOUR BUNKER") or later.ranking.text.to_lower().contains("different"):
		_fail("A matching archive must remain ranked after population falls below 100.")
		return
	later._sync({"bunkerId":"bunker-a", "benchmark":{"status":"completed", "population":90, "bunkerId":"bunker-a", "version":"last100-survival-v1", "result":{"survivalTicks":123}}, "benchmarkRanking":{"scope":"local", "version":"last100-survival-v2", "entries":[]}})
	if not later.submit.disabled or not later.status.text.contains("123") or not later.status.text.to_lower().contains("archived") or not later.ranking.text.to_lower().contains("different"):
		_fail("A later visit must identify the archived result and explain its different ranking version: %s | %s" % [later.status.text, later.ranking.text])
		return
	later.queue_free()
	dialog._sync({"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "stateHash":"b".repeat(64), "benchmark":{"status":"failed", "population":100, "retryable":true, "checkpointHash":frozen}})
	if not dialog.status.text.begins_with("The recorded test failed") or dialog.submit.disabled or dialog.submit.text != "Retry saved benchmark":
		_fail("Failed state and retry action must be prominent and enabled.")
		return
	dialog._submit()
	if not dialog.submit.disabled or not dialog.status.text.begins_with("Retrying"):
		_fail("Retry must visibly wait for host confirmation.")
		return
	if client.sent.back().payload.expectedCheckpointHash != frozen:
		_fail("Retry must use the frozen copy instead of the current live hash")
		return
	dialog._sync(accepted)
	if not dialog.status.text.begins_with("Submission recorded") or not dialog.submit.disabled:
		_fail("Confirmed retry must show pending and disable resubmission.")
		return
	dialog._sync({"bunkerId":"bunker-a", "benchmark":{"status":"eligible", "population":100}})
	if not await _layout_probe(dialog):
		return
	dialog.popup_centered()
	dialog._sync(accepted)
	var requests := client.sent.size()
	await create_timer(1.0).timeout
	if client.sent.size() != requests + 1 or client.sent.back() != {"type":"snapshot"}:
		_fail("A pending visible dialog must check status with one read request.")
		return
	dialog._sync(accepted)
	dialog.hide()
	await create_timer(1.0).timeout
	if client.sent.size() != requests + 1:
		_fail("Closing the dialog must stop pending status requests.")
		return
	print("PASS benchmark identity, one submission, pending, local ranking and compact scrolling")
	dialog.queue_free()
	client.queue_free()
	if OS.get_environment("LAST100_SIDECAR_URL") != "":
		await _http_probe(scene)
	else:
		quit()

func _layout_probe(dialog: AcceptDialog) -> bool:
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 450)
	dialog._refresh()
	dialog._failed("ranking request failed")
	var entries: Array[Dictionary] = []
	for index in range(60):
		entries.append({"rank": index + 1, "bunkerId": "abcdefghij-1234-5678-9876-fedcba", "survivalTicks": 8760 - index})
	dialog._show_ranking({"scope": "local", "version": "last100-survival-v2", "entries": entries})
	dialog.popup_centered()
	await process_frame
	await process_frame
	var scale := float(root.size.y) / root.get_visible_rect().size.y
	if dialog.status.get_line_count() * dialog.status.get_line_height() > dialog.status.size.y:
		_fail("Benchmark status is clipped in the small viewport.")
		return false
	if dialog.status.get_theme_font_size("font_size") * scale < 13.0 or dialog.ranking.get_theme_font_size("font_size") * scale < 13.0:
		_fail("Benchmark status and ranking are too small at 800×450: %.1f physical pixels." % (dialog.status.get_theme_font_size("font_size") * scale))
		return false
	var scroll := dialog.get_node("Fields/RankingScroll") as ScrollContainer
	var ranking := scroll.get_node("Ranking") as Label
	var close := dialog.get_ok_button()
	if not dialog.visible or dialog.size.y > root.get_visible_rect().size.y - 20 or ranking.size.x < scroll.size.x - 30:
		_fail("The 1080×490 dialog or rank column overflows: window %s, ranking %s, scroll %s." % [dialog.size, ranking.size, scroll.size])
		return false
	for button: Button in [dialog.submit, dialog.refresh, close]:
		if not button.visible or button.get_global_rect().end.y > dialog.size.y:
			_fail("Submit, Refresh and Close must be accessible without scrolling.")
			return false
	var own_row := "Rank 1 · Bunker abcdefghij…fedcba · 8760 ticks · YOUR BUNKER"
	var text_width := ranking.get_theme_font("font").get_string_size(own_row, HORIZONTAL_ALIGNMENT_LEFT, -1, ranking.get_theme_font_size("font_size")).x
	if text_width > scroll.size.x - 30:
		_fail("Own ranking row must fit the 800×450 scroll width.")
		return false
	var bar := scroll.get_v_scroll_bar()
	if not bar.visible or bar.max_value <= bar.page or ranking.get_line_count() != entries.size() + 1:
		_fail("Each rank should fit on one line, with overflow contained in the ranking scroll.")
		return false
	scroll.scroll_vertical = int(bar.max_value)
	await process_frame
	if scroll.scroll_vertical <= 0 or ranking.get_global_rect().end.y > scroll.get_global_rect().end.y + 2.0:
		_fail("The final row must be reachable by scrolling.")
		return false
	close.pressed.emit()
	if dialog.visible:
		_fail("Close must return to the bunker.")
		return false
	print("Compact benchmark: dialog %s, rank width %.0f, %d rows" % [dialog.size, ranking.size.x, entries.size()])
	return true

func _http_probe(scene: PackedScene) -> void:
	var dialog = scene.instantiate()
	root.add_child(dialog)
	var client := Last100HostSidecarClient.new()
	client.fetch_snapshot_on_ready = false
	root.add_child(client)
	dialog._client = client
	client.snapshot_received.connect(dialog._sync)
	client.command_failed.connect(dialog._failed)
	client.sidecar_unavailable.connect(dialog._failed)
	client.refresh_snapshot()
	var deadline := Time.get_ticks_msec() + 5000
	while dialog.submit.disabled and Time.get_ticks_msec() < deadline:
		await process_frame
	if dialog.submit.disabled:
		_fail("HTTP snapshot did not enable eligible submission")
		return
	dialog._submit()
	while not dialog.status.text.contains("123 ticks") and Time.get_ticks_msec() < deadline:
		await process_frame
	if not dialog.status.text.contains("123 ticks") or not dialog.submit.disabled:
		_fail("HTTP submission did not show confirmed ticks")
		return
	client.post_command("benchmark-ranking")
	while not dialog.ranking.text.contains("123 ticks") and Time.get_ticks_msec() < deadline:
		await process_frame
	if not dialog.ranking.text.contains("123 ticks"):
		_fail("HTTP local ranking did not display returned entry")
		return
	print("PASS localhost HTTP snapshot, single submission, result and local ranking")
	dialog.queue_free()
	client.queue_free()
	quit()

func _fail(message: String) -> void:
	printerr("FAIL: " + message)
	quit(1)
