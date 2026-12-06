extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func collect(node: Node, result: Array[Control]) -> void:
	if node is Control:
		var c := node as Control
		if c.is_visible_in_tree() and (c is Button or c is Label or c is ColorRect or c is Panel):
			result.append(c)
	for child in node.get_children():
		collect(child, result)

func effective_rect(c: Control) -> Rect2:
	var rect := c.get_global_rect()
	var parent := c.get_parent()
	while parent:
		if parent is Control and (parent as Control).clip_contents:
			rect = rect.intersection((parent as Control).get_global_rect())
		parent = parent.get_parent()
	return rect

func _run() -> void:
	var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
	var launch: Variant = scene.get_node("ScavengeDemo")
	var overlay: Variant = scene.get_node("NetworkOverlay")
	launch._offline_workshop = true
	overlay._mobile_controls = true
	root.add_child(scene)
	var rig: Variant = scene.get_node("CameraRig")
	rig.rotation_degrees = Vector3(-4, 5, 0)
	rig.position.y = 7.5
	rig._pan_target = rig.position
	rig.camera.size = 19.5
	rig._zoom_target = 19.5
	rig.set_floor_expanded(true)
	rig.focus_floor_expansion()
	var steps := scene.get_node("BunkerShell/FloorExpansion/StairsUpper")
	var collisions := 0
	for viewport in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(2400, 1080)]:
		root.size = viewport
		for i in range(4):
			await process_frame
		for open in [false, true]:
			launch._more_actions_open = open
			launch._layout_column()
			for i in range(4):
				await process_frame
			var controls: Array[Control] = []
			collect(scene.get_node("HUD"), controls)
			collect(launch, controls)
			var scale := Vector2(root.size) / root.get_visible_rect().size
			for step_name in ["Step00", "Step06", "Step12"]:
				var step: Node3D = steps.get_node(step_name)
				var point: Vector2 = rig.camera.unproject_position(step.global_position)
				var hits: Array[String] = []
				for control in controls:
					if effective_rect(control).has_point(point):
						hits.append(str(control.get_path()))
				if not hits.is_empty():
					collisions += 1
				print("CHECK viewport=", viewport, " more=", open, " step=", step_name, " logical=", point, " physical=", point * scale, " hits=", hits)
	if collisions:
		push_error("Projected stair sample points covered by visible HUD/action rectangles: %d" % collisions)
		quit(1)
	else:
		print("PASS upper stair samples clear of HUD and action rectangles")
		quit(0)
