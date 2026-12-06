extends SceneTree

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.set_crew_roster([{"id": "ash", "displayName": "Ash"}])
	Last100RunState.set_materials({"wood": 200, "metal": 200, "construction-material": 200})
	for i in range(3):
		assert(Last100RunState.upgrade_dormitory())
	var view = load("res://scripts/dormitory_view.gd").new()
	root.add_child(view)
	view.open()
	await process_frame
	assert(view._bed_markers.get_child_count() == 6)
	for page in range(1, 4):
		view._change_page(1)
		assert(view._page == page)
		assert(view._bed_markers.get_child_count() == (2 if page == 3 else 6))
	assert(Last100RunState.set_dormitory_bed(19, "ash"))
	view._refresh()
	assert(view._bed_markers.get_child(1).text.contains("Ash"))
	assert(not view._next_page.visible)
	view.queue_free()
	print("PASS dormitory pages and last bed")
	quit()
