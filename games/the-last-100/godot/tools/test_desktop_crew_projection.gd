extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _bodies(bunker: Node, id: String) -> Array:
	var result := []
	var holder := bunker.get_node_or_null("BunkerShell/InhabitantBodies")
	if holder:
		for body in holder.get_children():
			if str(body.get_meta("person_id", "")) == id:
				result.append(body)
	return result

func _check_person(bunker: Node, id: String, name: String, label: String, room: String = "") -> void:
	var bodies := _bodies(bunker, id)
	_check(bodies.size() == 1, "Expected one body for " + id)
	if bodies.size() != 1:
		return
	var body: Node3D = bodies[0]
	_check((body.get_node("Name") as Label3D).text == "%s\n%s" % [name, label], "Wrong body label for " + id + ": " + (body.get_node("Name") as Label3D).text)
	if not room.is_empty():
		_check(str(body.get_meta("job_room").name) == room, "Wrong work room for " + id)
	var strip := bunker.get_node("InhabitantStrip") as CanvasLayer
	var list := strip.find_child("InhabitantList", true, false)
	var found := false
	Last100BunkerInhabitants._change_crew_page(strip, -99)
	for page in range(6):
		for card in list.get_children():
			if str(card.get_meta("person_id", "")) == id:
				found = true
				_check((card.get_child(1) as Label).text == name, "Wrong strip name for " + id)
				_check((card.get_child(2) as Label).text.contains(label), "Wrong strip job for " + id)
		if found:
			break
		Last100BunkerInhabitants._change_crew_page(strip, 1)
	_check(found, "Missing strip card for " + id)

func _run() -> void:
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(960, 540)
	root.gui_embed_subwindows = true
	Last100RunState.reset()
	var crew := [
		{"id":"local-a", "displayName":"Ada", "roleTag":"scavenge", "archetype":"generalist"},
		{"id":"local-b", "displayName":"Bo", "roleTag":"scavenge", "archetype":"generalist"},
		{"id":"local-c", "displayName":"Cy", "roleTag":"scavenge", "archetype":"generalist"},
	]
	Last100RunState.set_crew_roster(crew)
	var bunker := Node3D.new()
	root.add_child(bunker)
	var shell := Node3D.new()
	shell.name = "BunkerShell"
	bunker.add_child(shell)
	var rooms := Node3D.new()
	rooms.name = "Rooms"
	shell.add_child(rooms)
	for scene in ["room_dormitory", "room_generator", "room_water_treatment", "room_ventilation"]:
		rooms.add_child((load("res://scenes/rooms/%s.tscn" % scene) as PackedScene).instantiate())
	var jobs := [
		{"id":"job.air", "name":"Circulate air", "roomId":"room.ventilation"},
		{"id":"job.water", "name":"Treat water", "roomId":"room.water-treatment"},
	]
	var first := {"work":{"jobs":jobs, "residents":[
		{"id":"kernel-1", "clientResidentId":"local-b", "jobId":"job.water"},
		{"id":"kernel-2", "clientResidentId":"local-a", "jobId":"job.air"},
		{"id":"kernel-3", "clientResidentId":"local-c", "jobId":null},
	]}}
	Last100BunkerInhabitants.apply_host_work(bunker, first)
	_check_person(bunker, "local-a", "Ada", "Circulate air", "room.ventilation")
	_check_person(bunker, "local-b", "Bo", "Treat water", "room.water-treatment")
	_check_person(bunker, "local-c", "Cy", "Unassigned")
	var strip_list := bunker.get_node("InhabitantStrip").find_child("InhabitantList", true, false)
	var role_label := strip_list.get_child(0).get_child(2) as Label
	_check(role_label.get_theme_font_size("font_size") * 0.75 >= 13.0, "Desktop role label must be readable at 960x540")
	var stable_body: Node = _bodies(bunker, "local-a")[0]
	Last100BunkerInhabitants.apply_host_work(bunker, first)
	_check(_bodies(bunker, "local-a")[0] == stable_body, "Repeated confirmed snapshot must preserve the running animation")
	Last100BunkerInhabitants.apply(bunker)
	_check_person(bunker, "local-a", "Ada", "Circulate air", "room.ventilation")
	Last100BunkerInhabitants.apply_host_work(bunker, first)
	_check_person(bunker, "local-a", "Ada", "Circulate air", "room.ventilation")
	_check(_bodies(bunker, "local-a")[0] == stable_body, "Normal refresh and identical host snapshot must retain the body")
	Last100BunkerInhabitants._render_crew(bunker, Last100RunState.get_crew_roster(), {})
	Last100BunkerInhabitants.apply_host_work(bunker, first)
	_check_person(bunker, "local-a", "Ada", "Circulate air", "room.ventilation")
	var original_sprite := (_bodies(bunker, "local-a")[0].get_node("Sprite") as Sprite3D).texture.resource_path.get_file().get_slice("_", 0)
	var changed := first.duplicate(true)
	changed.work.residents[1].jobId = "job.water"
	Last100BunkerInhabitants.apply_host_work(bunker, changed)
	_check_person(bunker, "local-a", "Ada", "Treat water", "room.water-treatment")
	_check_person(bunker, "local-b", "Bo", "Treat water", "room.water-treatment")
	_check((_bodies(bunker, "local-a")[0].get_node("Sprite") as Sprite3D).texture.resource_path.get_file().get_slice("_", 0) == original_sprite, "Job change must not alter sprite identity")
	Last100BunkerInhabitants.apply_host_work(bunker, first)
	_check_person(bunker, "local-a", "Ada", "Circulate air", "room.ventilation")
	_check_person(bunker, "local-b", "Bo", "Treat water", "room.water-treatment")
	# Actual catalog IDs: absent metadata is not an unassigned resident, and a
	# local missing bay is not a host-confirmed pause.
	var partial := {"work":{"jobs":[{"id":"job.grow-food", "name":"Grow food", "roomId":"room.hydroponics"}], "residents":[
		{"id":"kernel-1", "clientResidentId":"local-a", "jobId":"job.craft-electronics"},
		{"id":"kernel-2", "clientResidentId":"local-b", "jobId":"job.grow-food"},
		{"id":"kernel-3", "clientResidentId":"local-c", "jobId":"job.future-extension"},
	]}}
	Last100BunkerInhabitants.apply_host_work(bunker, partial)
	_check_person(bunker, "local-a", "Ada", "Job assigned")
	_check_person(bunker, "local-b", "Bo", "Grow food")
	_check_person(bunker, "local-c", "Cy", "Job assigned")
	Last100BunkerInhabitants.apply_host_work(bunker, first)
	_check_person(bunker, "local-a", "Ada", "Circulate air", "room.ventilation")
	var ambiguous := {"work":{"jobs":jobs, "residents":[
		{"id":"k1", "clientResidentId":"local-a", "jobId":"job.air"},
		{"id":"k2", "clientResidentId":"local-a", "jobId":"job.water"},
		{"id":"k3", "clientResidentId":"", "jobId":"job.air"},
		{"id":"k4", "jobId":"job.water"},
		{"id":"k5", "clientResidentId":"unknown", "jobId":"job.air"},
	]}}
	Last100BunkerInhabitants.apply_host_work(bunker, ambiguous)
	_check_person(bunker, "local-a", "Ada", "Host unlinked")
	_check_person(bunker, "local-b", "Bo", "Host unlinked")
	_check_person(bunker, "local-c", "Cy", "Host unlinked")
	var duplicates := [crew[0], {"id":"local-a", "displayName":"Ann", "roleTag":"scavenge", "archetype":"generalist"}, crew[1]]
	Last100RunState.set_crew_roster(duplicates)
	Last100BunkerInhabitants.apply_host_work(bunker, first)
	var twins := _bodies(bunker, "local-a")
	_check(twins.size() == 2, "Duplicate local identities must not disappear")
	for twin in twins:
		_check((twin.get_node("Name") as Label3D).text.ends_with("\nHost unlinked"), "Duplicate local ID must not inherit host job")
	_check_person(bunker, "local-b", "Bo", "Treat water", "room.water-treatment")
	bunker.queue_free()
	await process_frame
	await _live_bunker_paging()
	if failures.is_empty():
		print("PASS: desktop host identities, job restore, real bunker mouse paging and focus")
	quit(0 if failures.is_empty() else 1)


func _mouse_click(control: Control) -> void:
	var scale := float(root.size.y) / root.get_visible_rect().size.y
	var point := control.get_global_rect().get_center() * scale
	for pressed in [true, false]:
		var event := InputEventMouseButton.new()
		event.button_index = MOUSE_BUTTON_LEFT
		event.position = point
		event.global_position = point
		event.pressed = pressed
		root.push_input(event, false)
		await process_frame


func _press_escape(target: Window = null) -> void:
	for pressed in [true, false]:
		var event := InputEventKey.new()
		event.keycode = KEY_ESCAPE
		event.pressed = pressed
		if target:
			target.push_input(event, true)
		else:
			root.push_input(event, true)
		await process_frame


func _active_buttons(node: Node, result: Array) -> void:
	if node is BaseButton and node.is_visible_in_tree() and not node.disabled:
		result.append(node)
	for child in node.get_children():
		_active_buttons(child, result)


func _live_bunker_paging() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	for count in [4, 8, 12]:
		var roster := []
		var residents := []
		for i in range(count):
			var id := "crew-%02d" % i
			roster.append({"id":id, "displayName":"Person%02d" % i, "roleTag":"scavenge", "archetype":"generalist"})
			residents.push_front({"id":"kernel-%02d" % i, "clientResidentId":id, "jobId":"job.circulate-air"})
		Last100RunState.set_crew_roster(roster)
		var actual: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
		root.add_child(actual)
		for frame in range(5):
			await process_frame
		var snapshot := {"work":{"jobs":[{"id":"job.circulate-air", "name":"Circulate air", "roomId":"room.ventilation"}], "residents":residents}}
		Last100BunkerInhabitants.apply_host_work(actual, snapshot)
		for frame in range(3):
			await process_frame
		var strip := actual.get_node("InhabitantStrip") as CanvasLayer
		var panel := strip.find_child("InhabitantPanel", true, false) as Control
		var list := strip.find_child("InhabitantList", true, false) as Control
		var next := strip.find_child("InhabitantNext", true, false) as Button
		var rect := panel.get_global_rect()
		_check(rect.position.distance_to(Vector2(240,364)) < 1 and rect.end.distance_to(Vector2(688,644)) < 1, "Desktop crew area must be bounded at 960x540: %s" % rect)
		for parent_path in ["ScavengeDemo", "FlowChrome", "HostReportStub", "NetworkOverlay/OverlayToggles", "HUD"]:
			var surface := actual.get_node_or_null(parent_path)
			if surface == null: continue
			var buttons := []
			_active_buttons(surface, buttons)
			for button in buttons:
				_check(not rect.intersects(button.get_global_rect()), "Crew overlaps interactive control %s" % button.get_path())
		for page in range(count / 2):
			_check(list.get_child_count() == 2, "Desktop page must show two residents")
			for column in range(2):
				var card := list.get_child(column) as Control
				var index := page * 2 + column
				_check(str(card.get_meta("person_id", "")) == roster[index].id, "Host projection must retain resident identity")
				var role := card.get_child(2) as Label
				_check(role.text == "Circulate air" and role.get_theme_font_size("font_size") * 0.75 >= 13.0, "Confirmed role must be readable")
			if page + 1 < count / 2:
				await _mouse_click(next)
				_check(int(strip.get_meta("crew_page", -1)) == page + 1, "Mouse click must advance the desktop crew page")
		var chosen := list.get_child(0) as Control
		var expected := str(chosen.get_meta("person_id"))
		await _mouse_click(chosen)
		_check(str(strip.get_meta("selected_person", "")) == expected, "Mouse must select the targeted person")
		var back := strip.find_child("InhabitantDetailBack", true, false) as Button
		await _mouse_click(back)
		await process_frame
		var focus := root.gui_get_focus_owner()
		_check(focus != null and str(focus.get_meta("person_id", "")) == expected, "Closing detail must restore focus")
		var report := actual.get_node("HostReportStub")
		var work := report.get_node("WorkDialog") as ConfirmationDialog
		var work_button := report.get_node("WorkButton") as Button
		report._sidecar.last_snapshot = snapshot
		work_button.visible = true
		work_button.disabled = false
		await process_frame
		await _mouse_click(work_button)
		_check(work.visible, "Mouse must open actual work dialog")
		await process_frame
		await _press_escape()
		_check(not work.visible, "Escape must close the work dialog")
		var returned := root.gui_get_focus_owner()
		_check(returned == work_button, "Closing work dialog must return focus to its launch button")
		# Physical viewport coordinates are recalculated after every resize.
		for size in [Vector2i(1600, 900), Vector2i(960, 540)]:
			root.size = size
			for frame in range(3): await process_frame
			var visible_card := list.get_child(0) as Control
			var card_id := str(visible_card.get_meta("person_id", ""))
			await _mouse_click(visible_card)
			_check(str(strip.get_meta("selected_person", "")) == card_id, "Detail must open by mouse after resize %s" % size)
			await _mouse_click(back)
			await process_frame
			var focused := root.gui_get_focus_owner()
			_check(focused != null and str(focused.get_meta("person_id", "")) == card_id, "Detail back must focus same ID after resize %s" % size)
		# Open network options, page backwards, and check a modal blocks background.
		var network := actual.get_node("NetworkOverlay")
		network.set_systems_panel_visible(true)
		var previous := strip.find_child("InhabitantPrev", true, false) as Button
		var last_page := int(strip.get_meta("crew_page", -1))
		await _mouse_click(previous)
		_check(int(strip.get_meta("crew_page", -1)) == last_page - 1, "Paging must remain reachable with network options open")
		var confirm := report.get_node("ConfirmRestore") as ConfirmationDialog
		var confirmed := [0]
		confirm.confirmed.connect(func() -> void: confirmed[0] += 1)
		var checkpoint_row := report.get_node("CheckpointRow") as Control
		var name_field := checkpoint_row.get_node("CheckpointName") as LineEdit
		var restore_button := checkpoint_row.get_node("RestoreCheckpoint") as Button
		for viewport_size in [Vector2i(960, 540), Vector2i(1600, 900)]:
			root.size = viewport_size
			for frame in range(3): await process_frame
			checkpoint_row.visible = true
			name_field.text = "test-slot"
			report._on_checkpoint_name_changed(name_field.text)
			report._sidecar.connected = true
			_check(not restore_button.disabled, "Valid checkpoint name must enable Restore")
			await _mouse_click(restore_button)
			_check(confirm.visible and report._checkpoint_to_restore == "test-slot" and confirm.dialog_text.contains("test-slot"), "Actual Restore handler must open named confirmation")
			for frame in range(3): await process_frame
			var blocked_page := int(strip.get_meta("crew_page", -1))
			await _mouse_click(next)
			_check(int(strip.get_meta("crew_page", -1)) == blocked_page, "Confirmation dialog must block background paging")
			_check(confirm.visible, "Confirmation must still be open before Cancel is clicked")
			var cancel := confirm.get_cancel_button()
			var local_center := cancel.get_global_rect().get_center()
			var scale := float(root.size.y) / root.get_visible_rect().size.y
			var physical := (Vector2(confirm.position) + local_center) * scale
			for pressed in [true, false]:
				var event := InputEventMouseButton.new()
				event.button_index = MOUSE_BUTTON_LEFT
				event.position = physical
				event.global_position = physical
				event.pressed = pressed
				root.push_input(event, false)
				await process_frame
			_check(not confirm.visible, "Mouse Cancel must close actual Restore dialog at %s" % viewport_size)
			_check(confirmed[0] == 0 and report._checkpoint_pending == "" and report._sidecar._queue.is_empty() and str(report._sidecar.get_meta("_active_kind", "")) != "command", "Cancel must not confirm or send a host command")
			if confirm.visible:
				confirm.hide()
				await process_frame
			await _mouse_click(next)
			_check(int(strip.get_meta("crew_page", -1)) == blocked_page + 1, "Paging must resume after Cancel")
			await _mouse_click(previous)
		root.size = Vector2i(960, 540)
		for frame in range(3): await process_frame
		actual.queue_free()
		await process_frame
