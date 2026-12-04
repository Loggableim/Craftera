extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _run() -> void:
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size = Vector2i(1280, 720)
	root.size = Vector2i(800, 360)
	for count in [4, 8, 12]:
		var test_root := Node3D.new()
		root.add_child(test_root)
		var roster: Array = []
		var assignments := {}
		for i in range(count):
			var id := "crew-%02d" % i
			roster.append({"id": id, "displayName": "Person%02d" % i, "roleTag": "scavenge", "archetype": "generalist"})
			assignments[id] = {"label": "Air" if i % 2 == 0 else "Water", "room": "", "active": true}
		Last100BunkerInhabitants._render_crew(test_root, roster, assignments, true)
		await process_frame
		await process_frame
		var strip := test_root.get_node_or_null("InhabitantStrip")
		_check(strip != null, "Missing crew strip")
		if strip == null:
			continue
		var panel := strip.find_child("InhabitantPanel", true, false) as Control
		var list := strip.find_child("InhabitantList", true, false) as Control
		var previous := strip.find_child("InhabitantPrev", true, false) as Button
		var next := strip.find_child("InhabitantNext", true, false) as Button
		_check(panel != null and list != null and previous != null and next != null, "Panel, cards and both navigation buttons must exist")
		if panel == null or list == null or previous == null or next == null:
			continue
		_check(panel.get_global_rect().end.x <= 460.1, "Crew panel must remain clear of status footer")
		var viewport_rect := root.get_visible_rect()
		_check(viewport_rect.encloses(panel.get_global_rect()), "Panel must fit within viewport")
		_check(panel.get_global_rect().encloses(previous.get_global_rect()) and panel.get_global_rect().encloses(next.get_global_rect()), "Navigation must fit within panel")
		_check(previous.size.x >= 96.0 and previous.size.y >= 96.0 and next.size.x >= 96.0 and next.size.y >= 96.0, "Navigation requires 48 physical pixels at half scale")
		for page in range(count / 2):
			var cards := list.get_children().filter(func(node: Node) -> bool: return node is Control and node.visible)
			_check(cards.size() == 2, "Expected two visible crew cards on page %d of %d" % [page, count])
			for column in range(mini(cards.size(), 2)):
				var index := page * 2 + column
				var card: Control = cards[column]
				_check(panel.get_global_rect().encloses(card.get_global_rect()), "Crew card must remain inside its bounded panel")
				_check(str(card.get_meta("person_id", "")) == str(roster[index].id), "Paging must preserve person identity")
				var labels := card.get_children().filter(func(node: Node) -> bool: return node is Label)
				_check(labels.size() >= 2, "Crew name and role labels are required")
				if labels.size() >= 2:
					_check(panel.get_global_rect().encloses((labels[0] as Label).get_global_rect()) and panel.get_global_rect().encloses((labels[1] as Label).get_global_rect()), "Crew labels must fit within panel")
					_check((labels[0] as Label).text == roster[index].displayName, "Name must follow its resident")
					_check((labels[1] as Label).text.contains(str(assignments[roster[index].id].label)), "Saved role must follow its resident")
					_check((labels[0] as Label).get_theme_font_size("font_size") >= 26 and (labels[1] as Label).get_theme_font_size("font_size") >= 26, "Central labels must be at least 13 physical pixels at half scale")
			if page < count / 2 - 1:
				_check(not next.disabled, "Next page must be reachable")
				next.pressed.emit()
				await process_frame
		_check(next.disabled and not previous.disabled, "Last page must expose back navigation")
		previous.pressed.emit()
		await process_frame
		var first_back := list.get_child(0) as Control
		_check(str(first_back.get_meta("person_id", "")) == str(roster[count - 4].id), "Back navigation must return to previous residents")
		test_root.queue_free()
		await process_frame
	if failures.is_empty():
		print("PASS: 800x360 crew paging, touch size, readable labels and assignments for 4/8/12")
	quit(0 if failures.is_empty() else 1)
