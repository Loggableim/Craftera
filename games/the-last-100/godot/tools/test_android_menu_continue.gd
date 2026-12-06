extends SceneTree
const MENU := preload("res://scenes/main_menu.tscn")
const CREW := "res://scenes/crew_builder.tscn"
const BUNKER := "res://scenes/bunker_cutaway.tscn"

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if OS.get_cmdline_user_args().has("--verify-process"):
		await _verify_process()
		return
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an empty isolated user profile."); return
	root.size = Vector2i(64,64)
	root.content_scale_size = Vector2i(1280,720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var menu := MENU.instantiate()
	root.add_child(menu)
	root.size = Vector2i(800,360)
	await process_frame
	await process_frame
	var fresh_start := menu.get_node("Screen/Brand/Nav/NextButton") as Button
	var day_label := menu.get_node("Screen/Brand/Kicker") as Label
	if day_label.is_visible_in_tree():
		_fail("A new game must not show a saved day."); return
	var fresh_bounds := root.get_visible_rect()
	var fresh_scale := float(root.size.y) / fresh_bounds.size.y
	if not fresh_bounds.encloses(fresh_start.get_global_rect()) or fresh_start.size.y * fresh_scale < 48:
		_fail("Fresh menu start is not reachable: %s in %s" % [fresh_start.get_global_rect(),fresh_bounds]); return
	if not menu.has_method("_main_menu_next_path"):
		_fail("The menu must distinguish established bunkers."); return
	var draft := {"crewRoster":[{"id":"a"},{"id":"b"},{"id":"c"},{"id":"d"}],"day":1,"flags":{"founding-policy-v1":{"status":"pending"}}}
	if menu.call("_main_menu_next_path",true) != CREW:
		_fail("A fresh game must start at crew selection."); return
	_write(draft)
	if menu.call("_main_menu_next_path",true) != CREW:
		_fail("A saved draft is not an established bunker."); return
	var founded := draft.duplicate(true)
	founded.day = 13
	founded.flags["founding-policy-v1"] = {"status":"committed","role":"repair"}
	founded.flags["flag.raid-fought"] = true
	founded.flags["water-treatment-shift-v1"] = {"operatorId":"a","lastDay":{"day":3,"waterProduced":12}}
	founded["builtRoomIds"] = ["room.workshop"]
	founded["materials"] = {"spare-parts":7}
	_write(founded)
	var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	menu.call("_refresh_main_menu",true)
	await process_frame
	await process_frame
	if menu.call("_main_menu_next_path",true) != BUNKER or menu.call("_main_menu_next_path",false) != CREW:
		_fail("Only established Android bunkers should resume directly."); return
	var start := menu.get_node("Screen/Brand/Nav/NextButton") as Button
	var edit := menu.get_node_or_null("Screen/Brand/Nav/EditCrewButton") as Button
	if not start.text.contains("Continue") or not start.pressed.is_connected(menu.go_next) or not edit or not edit.visible or not edit.pressed.is_connected(menu.open_crew_editor):
		_fail("Continue and explicit crew editing must both be reachable."); return
	for dimensions: Vector2i in [Vector2i(800,360), Vector2i(960,540), Vector2i(1080,490)]:
		root.size = dimensions
		for i in range(3): await process_frame
		var bounds := root.get_visible_rect()
		var scale := float(root.size.y) / bounds.size.y
		if not day_label.is_visible_in_tree() or day_label.text != "DAY 13" or not bounds.encloses(day_label.get_global_rect()):
			_fail("The saved day must be visible at %s." % dimensions); return
		var actions: Array[Button] = []
		for node_name in ["NextButton", "EditCrewButton", "IntroButton", "MuteButton"]:
			var button := menu.get_node("Screen/Brand/Nav/%s" % node_name) as Button
			if not button.is_visible_in_tree() or not bounds.encloses(button.get_global_rect()) or button.size.x * scale < 48 or button.size.y * scale < 48:
				_fail("Menu action is clipped or too small at %s: %s %s" % [dimensions,node_name,button.get_global_rect()]); return
			for previous: Button in actions:
				if previous.get_global_rect().intersects(button.get_global_rect()):
					_fail("Menu actions overlap."); return
			actions.append(button)
	if FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
		_fail("Opening the menu must not write or reapply the starting package."); return
	menu.queue_free()
	await process_frame
	menu = MENU.instantiate()
	root.add_child(menu)
	await process_frame
	menu.call("_refresh_main_menu",true)
	await process_frame
	if menu.call("_main_menu_next_path",true) != BUNKER or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
		_fail("Reopening the menu must preserve the established save byte-for-byte."); return
	var invalid_day := founded.duplicate(true)
	invalid_day.day = "unknown"
	_write(invalid_day)
	menu.call("_refresh_main_menu", true)
	if menu.get_node("Screen/Brand/Kicker").is_visible_in_tree():
		_fail("An invalid day must not be presented as a saved day."); return
	var legacy := draft.duplicate(true)
	legacy.flags = {}
	_write(legacy)
	if menu.call("_main_menu_next_path",true) != CREW:
		_fail("A legacy roster alone is insufficient evidence of founding."); return
	legacy.day = 2
	_write(legacy)
	if menu.call("_main_menu_next_path",true) != BUNKER:
		_fail("A legacy roster and recorded bunker day should permit resuming."); return
	legacy.flags = {"founding-policy-v1":{"status":"pending"},"flag.raid-fought":true}
	_write(legacy)
	if menu.call("_main_menu_next_path",true) != CREW:
		_fail("An explicit pending founding decision must take priority."); return
	_write(founded)
	print("PASS: fresh, draft, committed, evidence-based legacy, edit, desktop and read-only resume.")
	menu.queue_free()
	await process_frame
	quit(0)

func _verify_process() -> void:
	var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	if before.is_empty():
		_fail("The first process must create the committed fixture."); return
	var menu := MENU.instantiate()
	root.add_child(menu)
	await process_frame
	menu.call("_refresh_main_menu",true)
	await process_frame
	if menu.call("_main_menu_next_path",true) != BUNKER or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
		_fail("A fresh process must resume without modifying the save."); return
	var day_label := menu.get_node("Screen/Brand/Kicker") as Label
	if not day_label.is_visible_in_tree() or day_label.text != "DAY 13":
		_fail("A fresh process must display the day read from the save."); return
	print("PASS: fresh process resumes the committed bunker without changing its save.")
	quit(0)

func _write(data: Dictionary) -> void:
	var file := FileAccess.open(Last100RunState.SAVE_PATH, FileAccess.WRITE)
	file.store_string(JSON.stringify(data))
	file.close()

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
