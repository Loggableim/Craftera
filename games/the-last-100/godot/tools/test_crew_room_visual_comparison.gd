extends SceneTree
## Geometry comparison. A REVIEW row calls for looking at the same pose in a
## rendered frame. It is not a render verdict. Run with an empty user profile.
## Fixtures: test_mobile_crew_assignments.gd and test_bunker_navigation_touch.gd.

const FORMATS := [Vector2i(800, 360), Vector2i(960, 540)]
const MIN_SILHOUETTE := Vector2(18, 24)
const MAX_FOOT_GAP := 4.0
const CREW := [
	{"id": "a", "displayName": "Ada", "roleTag": "scavenge", "archetype": "generalist"},
	{"id": "b", "displayName": "Bo", "roleTag": "scavenge", "archetype": "generalist"},
	{"id": "c", "displayName": "Cy", "roleTag": "scavenge", "archetype": "expert"},
	{"id": "d", "displayName": "Dee", "roleTag": "scavenge", "archetype": "generalist"},
]


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated, empty user profile.")
		return
	Last100RunState.reset()
	Last100RunState.set_crew_roster(CREW)
	Last100RunState.set_built_room_ids(["room.hydroponics"])
	Last100RunState.survival_chips["power"] = 100
	Last100RunState.survival_chips["water"] = 100
	if not Last100RunState.set_ventilation_operator("a") or not Last100RunState.set_water_treatment_operator("b") 			or not Last100RunState.set_hydroponics_operator("c"):
		_fail("The saved crew fixture could not be assigned.")
		return

	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size = Vector2i(1280, 720)
	root.size = FORMATS[0]
	var scene := (load("res://scenes/bunker_cutaway.tscn") as PackedScene).instantiate()
	var actions = scene.get_node("ScavengeDemo")
	actions._offline_workshop = true
	root.add_child(scene)
	await process_frame
	var rig = scene.get_node("CameraRig")
	rig.rotation_degrees = Vector3(-4, 5, 0)
	rig.position.y = 7.5
	rig._pan_target = rig.position
	rig.camera.size = 19.5
	rig._zoom_target = 19.5
	rig.force_update_transform()

	var previous := get_processed_tweens()
	Last100BunkerInhabitants._render_crew(scene, CREW, Last100BunkerInhabitants._mobile_supply_assignments(), true)
	var tweens := _pause_new_tweens(previous)
	var body := _ada(scene)
	if body == null:
		_fail("Ada must have a body in the ventilation bay.")
		return
	var initial := body.position
	_step(tweens, 0.35)
	if body.position.distance_to(initial) < 0.01 or not await _compare(scene, body, "walk", "walk"):
		_fail("The walking sample must use the walk pose after measurable motion.")
		return
	_step(tweens, 0.90)
	if not await _compare(scene, body, "work", "work"):
		return
	_step(tweens, 1.30)
	if not await _compare(scene, body, "rest", "idle"):
		return

	Last100RunState.room_devices["devices"]["device.vent-heater"]["onFire"] = true
	previous = get_processed_tweens()
	Last100BunkerInhabitants._render_crew(scene, CREW, Last100BunkerInhabitants._mobile_supply_assignments(), true)
	tweens = _pause_new_tweens(previous)
	body = _ada(scene)
	if body == null:
		_fail("Fire must retain the assigned resident for the comparison.")
		return
	var pause_origin := body.position
	_step(tweens, 1.50)
	var name_label := body.get_node("Name") as Label3D
	if body.position.distance_to(pause_origin) > 0.001 or bool(body.get_meta("supply_active", true)) or not name_label.text.contains("paused"):
		_fail("A burning ventilation room must stop travel and show its paused operator.")
		return
	if not await _compare(scene, body, "fire_pause", "idle"):
		return
	scene.queue_free()
	await process_frame
	print("PASS: four crew states, two viewports, eight geometry samples")
	quit(0)


func _ada(scene: Node) -> Node3D:
	for child in scene.get_node("BunkerShell/InhabitantBodies").get_children():
		if str(child.get_meta("person_id", "")) == "a":
			return child as Node3D
	return null


func _pause_new_tweens(previous: Array[Tween]) -> Array[Tween]:
	var current: Array[Tween] = []
	for tween in get_processed_tweens():
		if not previous.has(tween):
			tween.pause()
			current.append(tween)
	return current


func _step(tweens: Array[Tween], seconds: float) -> void:
	for tween in tweens:
		if tween.is_valid():
			tween.custom_step(seconds)


func _compare(scene: Node, body: Node3D, phase: String, pose: String) -> bool:
	var sprite := body.get_node("Sprite") as Sprite3D
	var room := body.get_meta("job_room") as Node3D
	if room.name != &"room.ventilation" or sprite.texture != Last100BewohnerPortrait.texture_for(CREW[0], pose):
		_fail("%s must show Ada in the ventilation room in pose %s." % [phase, pose])
		return false
	var image := sprite.texture.get_image()
	if image == null or (image.is_compressed() and image.decompress() != OK):
		_fail("The pose texture needs readable alpha pixels.")
		return false
	var alpha_bounds := image.get_used_rect()
	if not alpha_bounds.has_area():
		_fail("The selected pose has an empty silhouette.")
		return false
	var floor := room.get_node("Shell/Floor") as CSGBox3D
	var room_edge := floor.to_global(Vector3(0, floor.size.y * 0.5, floor.size.z * 0.5))
	room_edge.x = body.global_position.x
	var camera := scene.get_node("CameraRig/Camera3D") as Camera3D
	for size in FORMATS:
		root.size = size
		await process_frame
		await process_frame
		var viewport := root.get_visible_rect()
		var pixel_scale := Vector2(size) / viewport.size
		var a := _project(camera, sprite, Vector2(alpha_bounds.position))
		var silhouette := Rect2(a, Vector2.ZERO)
		for point in [Vector2(alpha_bounds.end), Vector2(alpha_bounds.position.x, alpha_bounds.end.y), Vector2(alpha_bounds.end.x, alpha_bounds.position.y)]:
			silhouette = silhouette.expand(_project(camera, sprite, point))
		var foot := _project(camera, sprite, Vector2(alpha_bounds.get_center().x, alpha_bounds.end.y))
		var foot_gap := absf(foot.y - camera.unproject_position(room_edge).y) * pixel_scale.y
		var dimensions := silhouette.size * pixel_scale
		var clear := viewport.encloses(silhouette) and not Last100BunkerInhabitants._crew_overlaps_action(scene.get_node("ScavengeDemo"), silhouette, scene)
		var criteria := foot_gap <= MAX_FOOT_GAP and dimensions.x >= MIN_SILHOUETTE.x and dimensions.y >= MIN_SILHOUETTE.y and clear
		print(JSON.stringify({
			"phase": phase, "viewport": [size.x, size.y], "pose": pose, "asset": sprite.texture.resource_path.get_file(),
			"footToFloorEdgePx": snappedf(foot_gap, 0.1), "silhouettePx": [snappedf(dimensions.x, 0.1), snappedf(dimensions.y, 0.1)],
			"clearOfViewportAndActionRail": clear, "geometry": "PASS" if criteria else "REVIEW",
		}))
	return true


func _project(camera: Camera3D, sprite: Sprite3D, source_pixel: Vector2) -> Vector2:
	var pixel := source_pixel - Vector2(sprite.texture.get_size()) * 0.5
	var scale := sprite.global_basis.get_scale()
	var local := (Vector2(pixel.x * scale.x, -pixel.y * scale.y) * sprite.pixel_size).rotated(sprite.rotation.z)
	return camera.unproject_position(sprite.global_position + camera.global_basis.x * local.x + camera.global_basis.y * local.y)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
