extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _wait_until(condition: Callable, seconds: float = 15.0) -> bool:
	var deadline := Time.get_ticks_msec() + int(seconds * 1000)
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(condition.call())

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 450)
	var source := Last100HostSidecarClient.new()
	root.add_child(source)
	if not await _wait_until(func(): return source.connected and source.last_snapshot.get("benchmark") is Dictionary):
		_fail("100-resident host unavailable.")
		return
	var initial: Dictionary = source.last_snapshot
	var bunker: String = initial.bunkerId
	var initial_hash: String = initial.stateHash
	if initial.benchmark.population != 100 or initial.benchmark.status != "eligible":
		_fail("Expected isolated eligible 100-resident checkpoint.")
		return
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_benchmark.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var saw_pending := {"value": false}
	dialog._client.snapshot_received.connect(func(snapshot):
		if snapshot.get("benchmark", {}).get("status") == "pending":
			saw_pending.value = true
	)
	dialog._open_button.pressed.emit()
	if not await _wait_until(func(): return dialog.visible and not dialog.submit.disabled and not dialog._ranking_waiting):
		_fail("Eligible dialog or initial ranking did not load.")
		return
	if not dialog.status.text.contains("100 / 100") or not dialog.ranking.text.contains("Local ranking"):
		_fail("Eligible status and local ranking are not visible.")
		return
	dialog.submit.pressed.emit()
	if not dialog.submit.disabled:
		_fail("Submitting must disable duplicate UI input.")
		return
	if not await _wait_until(func(): return dialog.status.text.contains("Confirmed survival")) or not saw_pending.value:
		_fail("An open dialog must show pending and completed without manual refresh: " + dialog.status.text)
		return
	if not await _wait_until(func(): return not dialog._ranking_waiting and dialog.ranking.text.contains("ticks")):
		_fail("Completed result missing from local ranking.")
		return
	var confirmed: Dictionary = dialog._client.last_snapshot
	var benchmark: Dictionary = confirmed.get("benchmark", {})
	var board: Dictionary = confirmed.get("benchmarkRanking", {})
	var result: Dictionary = benchmark.get("result", {})
	var ticks := int(result.get("survivalTicks", -1))
	if confirmed.get("command", {}).get("type") != "benchmark-ranking" or benchmark.get("bunkerId") != bunker or benchmark.get("checkpointHash") != initial_hash or confirmed.get("stateHash") != initial_hash or board.get("scope") != "local" or board.get("version") != benchmark.get("version") or not board.get("entries") is Array:
		_fail("Ranking identity, version or live-state hash differs.")
		return
	var mine: Array = (board.entries as Array).filter(func(entry): return entry is Dictionary and entry.get("bunkerId") == bunker)
	if mine.size() != 1 or int(mine[0].get("survivalTicks", -1)) != ticks or int(mine[0].get("rank", 0)) < 1:
		_fail("Local ranking must contain exactly this bunker with its own result.")
		return
	var rank := int(mine[0].rank)
	var row := "Rank %d · Bunker %s · %d ticks · YOUR BUNKER" % [rank, dialog._short_id(bunker), ticks]
	if not dialog.ranking.text.split("\n").has(row):
		_fail("Visible ranking row does not match the confirmed bunker.")
		return
	var ranking_before: Dictionary = board.duplicate(true)
	var size: Vector2i = dialog.size
	var scale := float(root.size.y) / root.get_visible_rect().size.y
	if not Rect2(Vector2.ZERO, root.get_visible_rect().size).encloses(Rect2(Vector2(dialog.position), Vector2(size))) or dialog.status.get_theme_font_size("font_size") * scale < 13.0:
		_fail("Result dialog does not fit or cannot be read at 800×450.")
		return
	dialog._client.post_command("submit-benchmark", {"expectedBunkerId": bunker})
	var duplicate: Dictionary = await dialog._client.snapshot_received
	while duplicate.get("command", {}).get("type") != "submit-benchmark":
		duplicate = await dialog._client.snapshot_received
	var repeat_benchmark: Dictionary = duplicate.get("benchmark", {})
	if duplicate.get("stateHash") != initial_hash or repeat_benchmark.get("status") != "completed" or repeat_benchmark.get("bunkerId") != bunker or repeat_benchmark.get("checkpointHash") != initial_hash or repeat_benchmark.get("version") != benchmark.get("version") or int(repeat_benchmark.get("result", {}).get("survivalTicks", -1)) != ticks:
		_fail("Duplicate query changed bunker identity, version, live state or result.")
		return
	dialog._client.post_command("benchmark-ranking")
	var after: Dictionary = await dialog._client.snapshot_received
	while after.get("command", {}).get("type") != "benchmark-ranking":
		after = await dialog._client.snapshot_received
	if after.get("stateHash") != initial_hash or after.get("benchmarkRanking") != ranking_before:
		_fail("Duplicate query changed the live state or local ranking.")
		return
	var reopen_replies := {"count": 0}
	dialog._client.snapshot_received.connect(func(reply):
		if reply.get("command", {}).get("type") == "benchmark-ranking":
			reopen_replies.count += 1
	)
	dialog.get_ok_button().pressed.emit()
	if not await _wait_until(func(): return not dialog.visible):
		_fail("Benchmark did not close before reopening.")
		return
	dialog._open_button.pressed.emit()
	if not await _wait_until(func(): return dialog.visible and reopen_replies.count > 0 and not dialog._ranking_waiting):
		_fail("Fresh HTTP ranking did not arrive after reopen.")
		return
	var reopened: Dictionary = dialog._client.last_snapshot
	var reopened_board: Dictionary = reopened.get("benchmarkRanking", {})
	var reopened_mine: Array = (reopened_board.get("entries", []) as Array).filter(func(entry): return entry is Dictionary and entry.get("bunkerId") == bunker)
	if reopened.get("command", {}).get("type") != "benchmark-ranking" or reopened.get("stateHash") != initial_hash or reopened.get("bunkerId") != bunker or reopened_board.get("version") != benchmark.get("version") or reopened_mine.size() != 1 or int(reopened_mine[0].get("survivalTicks", -1)) != ticks or int(reopened_mine[0].get("rank", 0)) != rank or not dialog.status.text.contains("Confirmed survival"):
		_fail("Reopened HTTP result does not match the confirmed bunker and score.")
		return
	await process_frame
	await process_frame
	var lines: PackedStringArray = dialog.ranking.text.split("\n")
	var row_index: int = lines.find(row)
	if row_index < 0:
		_fail("Reopened ranking omits the confirmed row.")
		return
	var label: Label = dialog.ranking
	var scroll: ScrollContainer = dialog.ranking_scroll
	var line_height := float(label.get_line_height())
	var font := label.get_theme_font("font")
	var font_size := label.get_theme_font_size("font_size")
	var text_width := font.get_string_size(row, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	var row_rect := Rect2(label.get_global_rect().position + Vector2(0, row_index * line_height), Vector2(text_width, line_height))
	var clip := scroll.get_global_rect().intersection(Rect2(Vector2.ZERO, root.get_visible_rect().size))
	if not label.is_visible_in_tree() or not scroll.is_visible_in_tree() or not clip.encloses(row_rect):
		_fail("Reopened confirmed row outside visible ranking clip: row %s clip %s." % [row_rect, clip])
		return
	print("PASS reopen HTTP confirmed row: bunker=%s rank=%d ticks=%d row=%s clip=%s" % [bunker, rank, ticks, row_rect, clip])
	print("PASS real worker pending → %d ticks → rank %d; duplicate unchanged; bunker=%s version=%s hash=%s" % [ticks, rank, bunker, benchmark.version, initial_hash])
	quit(0)
