extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	for i in 100:
		Last100BewohnerPortrait.texture_for({"id": str(i), "roleTag": "repair", "skinTone": i % 8, "hairTone": (i / 8) % 8})
	scene.queue_free()
	await process_frame
	var deadline := Time.get_ticks_msec() + 30000
	while Last100BewohnerPortrait.field_pending_count() > 0 and Time.get_ticks_msec() < deadline:
		await process_frame
	if Last100BewohnerPortrait.field_pending_count() != 0:
		push_error("Palette queue stuck after scene removal")
		quit(1)
		return
	print("PASS palette tasks after scene removal")
	quit()
