extends SceneTree

const PIPE := preload("res://scenes/pipe_patch.tscn")
const CACHE := preload("res://scenes/cache_crack.tscn")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var viewport := SubViewport.new()
	root.add_child(viewport)
	viewport.size = Vector2i(1080, 490)
	var pipe := PIPE.instantiate()
	pipe.set("_mobile_copy", true)
	viewport.add_child(pipe)
	await process_frame
	var board := pipe.find_child("Workbench", true, false) as Control
	if board == null:
		_fail("Pipe Patch needs a distinct route workbench.")
		return
	var initial: Dictionary = board.get("board_view")
	if initial.get("labels", []).size() != 5 or initial.get("states", []).count("next") != 1:
		_fail("Pipe Patch workbench must project all five stations and the existing next-link hint.")
		return
	var selected: Button
	for button: Button in pipe.get("_link_buttons"):
		if button.get_meta("link_key") == pipe.call("_suggested_link_key"):
			selected = button
			break
	if not selected:
		_fail("The suggested route needs its original input button.")
		return
	selected.pressed.emit()
	var changed: Dictionary = board.get("board_view")
	if changed.get("states", []).count("joined") != 1:
		_fail("The route must show a joined segment after the real action.")
		return
	if not await _fits(viewport, pipe, [pipe.get("finish_button"), pipe.get("close_button")]):
		return
	pipe.queue_free()
	await process_frame
	var cache := CACHE.instantiate()
	cache.set("_mobile_copy", true)
	viewport.add_child(cache)
	await process_frame
	board = cache.find_child("Workbench", true, false) as Control
	if board == null:
		_fail("Cache Crack needs a distinct lock workbench.")
		return
	var view: Dictionary = board.get("board_view")
	var state: Dictionary = cache.get("_state")
	if view.get("target") != Last100CacheCrackRules.current_target(state) or view.get("states", []).count("next") != 1:
		_fail("Exactly one lock dial must show the live target.")
		return
	var actions: Array[Control] = []
	for name in ["value0_button", "value1_button", "value2_button", "value3_button", "confirm_button", "close_button"]:
		actions.append(cache.get(name) as Control)
	(actions[view["target"]] as Button).pressed.emit()
	view = board.get("board_view")
	if view.get("states", []).count("joined") != 1 or view.get("states", []).count("next") != 1:
		_fail("A dial hit must move the highlighted socket without revealing later values.")
		return
	(cache.get("confirm_button") as Button).pressed.emit()
	view = board.get("board_view")
	if view.get("target") != -1 or view.get("states", []).count("missed") != 4:
		_fail("An early finish must clear the target and mark remaining dials as missed.")
		return
	if not await _fits(viewport, cache, actions):
		return
	viewport.queue_free()
	await process_frame
	print("PASS: live route and lock workbenches, played inputs, early finish and touch bounds.")
	quit()


func _fits(viewport: SubViewport, game: Control, actions: Array) -> bool:
	for dimensions in [Vector2i(1080, 490), Vector2i(1320, 600), Vector2i(1600, 720)]:
		viewport.size = dimensions
		await process_frame
		await process_frame
		var board := game.find_child("Workbench", true, false) as Control
		var screen := Rect2(Vector2.ZERO, Vector2(dimensions))
		if not screen.encloses(board.get_global_rect()) or board.size.x < 260:
			return _fail("The workbench does not fit %s." % dimensions)
		for action in actions:
			var bounds: Rect2 = action.get_global_rect()
			if not screen.encloses(bounds) or bounds.intersects(board.get_global_rect()) or action.size.y < 48 or action.size.x < 48:
				return _fail("%s action %s %s overlaps workbench %s, is clipped or is too small at %s." % [game.name, action.name, bounds, board.get_global_rect(), dimensions])
	return true


func _fail(message: String) -> bool:
	push_error(message)
	quit(1)
	return false
