extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _send(event: InputEvent) -> void:
	root.push_input(event, true)
	await process_frame

func _accept(keyboard: bool) -> void:
	for pressed in [true, false]:
		var event: InputEvent
		if keyboard:
			var key := InputEventKey.new()
			key.keycode = KEY_ENTER
			key.pressed = pressed
			event = key
		else:
			var button := InputEventJoypadButton.new()
			button.button_index = JOY_BUTTON_A
			button.pressed = pressed
			event = button
		await _send(event)

func _run() -> void:
	root.size = Vector2i(800, 360)
	var bunker := Node3D.new()
	root.add_child(bunker)
	var people := [{"id":"a", "displayName":"Alexandria Verylongname", "roleTag":"repair"}, {"id":"b", "displayName":"Bo", "roleTag":"grow"}]
	Last100BunkerInhabitants._render_crew(bunker, people, {}, true)
	await process_frame
	var strip := bunker.get_node("InhabitantStrip") as CanvasLayer
	var list := strip.find_child("InhabitantList", true, false)
	for keyboard in [true, false]:
		var card := list.get_child(0) as Control
		card.grab_focus()
		await process_frame
		if root.gui_get_focus_owner() != card:
			_fail("Crew card must accept focus")
			return
		await _accept(keyboard)
		await process_frame
		var back := strip.find_child("InhabitantDetailBack", true, false) as Button
		if str(strip.get_meta("selected_person", "")) != "a" or root.gui_get_focus_owner() != back:
			_fail("Accept must open selected person's detail and focus back: keyboard=%s selected=%s focus=%s" % [keyboard, strip.get_meta("selected_person", ""), root.gui_get_focus_owner()])
			return
		var rail := strip.find_child("CrewDetailRoster", true, false) as ScrollContainer
		var portrait := strip.find_child("CrewDetailPortrait", true, false) as TextureRect
		var post := strip.find_child("CrewDetailPost", true, false) as Label
		var title := strip.find_child("CrewDetailHeading", true, false) as Label
		if rail == null or portrait == null or post == null or post.text != "Unassigned":
			_fail("Crew details need a roster, portrait and confirmed current post.")
			return
		if rail.get_global_rect().intersects(portrait.get_global_rect()) or portrait.get_global_rect().intersects(post.get_global_rect()):
			_fail("Roster, portrait and current post must occupy separate areas.")
			return
		if title == null or title.get_line_count() != 1 or title.get_global_rect().intersects(back.get_global_rect()):
			_fail("Crew heading must stay on one line beside the return button.")
			return
		await _accept(keyboard)
		await process_frame
		var restored := list.get_child(0) as Control
		if not str(strip.get_meta("selected_person", "")).is_empty() or root.gui_get_focus_owner() != restored or str(restored.get_meta("person_id")) != "a":
			_fail("Back must restore focus to the same person")
			return
	# Mouse input goes through the viewport instead of calling the handler directly.
	var mouse_target := list.get_child(1) as Control
	var click_at := mouse_target.get_global_rect().get_center()
	for pressed in [true, false]:
		var mouse := InputEventMouseButton.new()
		mouse.button_index = MOUSE_BUTTON_LEFT
		mouse.position = click_at
		mouse.global_position = click_at
		mouse.pressed = pressed
		await _send(mouse)
	await process_frame
	if str(strip.get_meta("selected_person", "")) != "b":
		_fail("Mouse click must open the targeted person's detail")
		return
	var detail_roster := strip.find_child("CrewDetailRoster", true, false) as ScrollContainer
	var other := detail_roster.get_child(0).get_child(0) as Button
	await _click(other)
	if str(strip.get_meta("selected_person", "")) != "a":
		_fail("Selecting another resident in the detail roster must show that same identity")
		return
	var escape := InputEventKey.new()
	escape.keycode = KEY_ESCAPE
	escape.pressed = true
	await _send(escape)
	await process_frame
	var focus := root.gui_get_focus_owner()
	if focus == null or focus.get_meta("person_id", "") != "a":
		_fail("Cancel must restore focus to the resident selected inside the detail")
		return
	# A repeated or missing local ID must never open somebody else's details.
	var duplicate := [{"id":"a", "displayName":"Ada"}, {"id":"a", "displayName":"Ann"}]
	Last100BunkerInhabitants._render_crew(bunker, duplicate, {}, true)
	await process_frame
	(list.get_child(1) as Control).grab_focus()
	await _accept(true)
	if not str(strip.get_meta("selected_person", "")).is_empty():
		_fail("Duplicate ID must not open the first person's detail")
		return
	Last100BunkerInhabitants._render_crew(bunker, [{"id":"", "displayName":"Nobody"}], {}, true)
	await process_frame
	(list.get_child(0) as Control).grab_focus()
	await _accept(true)
	if not str(strip.get_meta("selected_person", "")).is_empty():
		_fail("Empty ID must not open detail")
		return
	# If ambiguity appears while a detail is open, it must close safely.
	Last100BunkerInhabitants._render_crew(bunker, people, {}, true)
	await process_frame
	(list.get_child(0) as Control).grab_focus()
	await _accept(true)
	Last100BunkerInhabitants._render_crew(bunker, duplicate, {}, true)
	if not str(strip.get_meta("selected_person", "")).is_empty() or strip.find_child("InhabitantDetail", true, false).visible:
		_fail("New duplicate ID must close open detail")
		return
	# Selected resident moves from page three to page one after a roster reorder.
	var six := [{"id":"a"}, {"id":"b"}, {"id":"c"}, {"id":"d"}, {"id":"e", "displayName":"Eve"}, {"id":"f"}]
	Last100BunkerInhabitants._render_crew(bunker, six, {}, true)
	Last100BunkerInhabitants._change_crew_page(strip, 2)
	await process_frame
	(list.get_child(0) as Control).grab_focus()
	await _accept(true)
	var reordered := [six[4], six[0], six[1], six[2]]
	Last100BunkerInhabitants._render_crew(bunker, reordered, {}, true)
	await process_frame
	await _accept(true)
	await process_frame
	var focused := root.gui_get_focus_owner()
	if int(strip.get_meta("crew_page", -1)) != 0 or focused == null or str(focused.get_meta("person_id", "")) != "e":
		_fail("Back after reorder must focus the selected ID on its current page")
		return
	bunker.queue_free()
	print("PASS: crew detail keyboard/controller focus, ambiguous IDs and reorder")
	quit(0)

func _click(control: Control) -> void:
	var position := control.get_global_rect().get_center()
	for pressed in [true, false]:
		var mouse := InputEventMouseButton.new()
		mouse.button_index = MOUSE_BUTTON_LEFT
		mouse.position = position
		mouse.global_position = position
		mouse.pressed = pressed
		await _send(mouse)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
