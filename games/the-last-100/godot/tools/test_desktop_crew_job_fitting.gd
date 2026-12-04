extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _buttons(node: Node, result: Array) -> void:
	if node is BaseButton and node.is_visible_in_tree() and not node.disabled:
		result.append(node)
	for child in node.get_children():
		_buttons(child, result)

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.gui_embed_subwindows = true
	Last100RunState.reset()
	var crew: Array = []
	var residents: Array = []
	for i in range(8):
		var id := "crew-%02d" % i
		crew.append({"id":id, "displayName":"Ash" if i == 0 else "Resident %d" % i, "roleTag":"repair"})
		residents.append({"id":"e%d" % i, "clientResidentId":id, "jobId":"job.generator"})
	Last100RunState.set_crew_roster(crew)
	var bunker: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var snapshot := {"work":{"jobs":[{"id":"job.generator", "name":"Operate generator", "roomId":"room.generator"}], "residents":residents}}
	for extent in [Vector2i(960, 540), Vector2i(1280, 720)]:
		root.size = extent
		Last100BunkerInhabitants.apply_host_work(bunker, snapshot)
		for frame in range(5): await process_frame
		var strip := bunker.get_node("InhabitantStrip") as CanvasLayer
		Last100BunkerInhabitants._change_crew_page(strip, -99)
		for frame in range(2): await process_frame
		var panel := strip.find_child("InhabitantPanel", true, false) as Control
		var list := strip.find_child("InhabitantList", true, false) as Control
		var card := list.get_child(0) as Control
		var role := card.get_child(2) as Label
		var font := role.get_theme_font("font")
		var font_size := role.get_theme_font_size("font_size")
		var width := font.get_string_size(role.text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
		var wraps := role.autowrap_mode != TextServer.AUTOWRAP_OFF and role.get_line_count() > 1 and role.size.y >= font.get_height(font_size) * role.get_line_count()
		print("CHECK ", extent, " text=", role.text, " label=", role.get_global_rect(), " text_width=", width, " lines=", role.get_line_count(), " panel=", panel.get_global_rect())
		_check(role.text == "Operate generator" and (width <= role.size.x + 0.1 or wraps), "Full confirmed job must fit or wrap in card at %s" % extent)
		_check(font_size * float(extent.y) / root.get_visible_rect().size.y >= 13.0, "Job physical font must be readable at %s" % extent)
		_check(panel.get_global_rect().encloses(role.get_global_rect()), "Full job label must stay inside crew panel")
		for path in ["ScavengeDemo", "FlowChrome", "HostReportStub", "NetworkOverlay/OverlayToggles", "HUD"]:
			var surface := bunker.get_node_or_null(path)
			if surface == null: continue
			var buttons := []
			_buttons(surface, buttons)
			for button in buttons:
				_check(not panel.get_global_rect().intersects(button.get_global_rect()), "Crew panel overlaps interaction %s at %s" % [button.get_path(), extent])
		var next := strip.find_child("InhabitantNext", true, false) as Button
		_check(not next.disabled, "Paging must be available")
		next.pressed.emit()
		for frame in range(2): await process_frame
		_check(str(list.get_child(0).get_meta("person_id", "")) == "crew-02", "Next page must retain correct identity")
	if failures.is_empty(): print("PASS desktop full job, geometry and paging")
	quit(0 if failures.is_empty() else 1)
