extends SceneTree
## Run headless after project assets have already been imported.

const ACTOR_SCRIPT := "res://scripts/room_resident_actor.gd"

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if not ResourceLoader.exists(ACTOR_SCRIPT):
		_fail("Room resident actor script is missing.")
		return
	var actor_script: Script = load(ACTOR_SCRIPT)
	var first := actor_script.new() as Control
	var second := actor_script.new() as Control
	if first == null or second == null or not first.has_method("bind_person"):
		_fail("Actor must be a Control with bind_person(person, slot).")
		return
	var parent := Control.new()
	parent.size = Vector2(320, 240)
	root.add_child(parent)
	first.size = Vector2(90, 120)
	second.size = Vector2(90, 120)
	first.position = Vector2(20, 30)
	second.position = Vector2(20, 30)
	var repair := {"id": "p1", "displayName": "Rook", "roleTag": "repair", "archetype": "expert"}
	var guard := {"id": "p2", "displayName": "Holt", "roleTag": "guard", "archetype": "generalist"}
	# The owner may bind before attaching the actor to the scene.
	first.call("bind_person", repair, 0)
	parent.add_child(first)
	parent.add_child(second)
	second.call("bind_person", repair, 1)
	await process_frame
	if first.size != Vector2(90, 120) or parent.size != Vector2(320, 240) or first.mouse_filter != Control.MOUSE_FILTER_IGNORE:
		_fail("Pre-bind must preserve parent-controlled dimensions and let room input through.")
		return
	var sprite := first.get_node_or_null("Sprite") as TextureRect
	var sprite2 := second.get_node_or_null("Sprite") as TextureRect
	if sprite == null or sprite2 == null or sprite.texture == null or sprite2.texture == null:
		_fail("Bound actors need visible Kenney textures.")
		return
	if sprite.mouse_filter != Control.MOUSE_FILTER_IGNORE or sprite.size.distance_to(first.size) > 0.1:
		_fail("Sprite must fit its actor and not intercept room input.")
		return
	var first_sample := _sample(first, sprite)
	var moved := false
	var staggered := false
	for i in range(35):
		await create_timer(0.1).timeout
		if not _has_family(sprite, "player") or not _has_family(sprite2, "player"):
			_fail("Repair identity must remain consistent through the routine.")
			return
		var a := _sample(first, sprite)
		var b := _sample(second, sprite2)
		moved = moved or a != first_sample
		staggered = staggered or a != b
	if not moved or not staggered:
		_fail("Actors must animate with distinct timing for different slots.")
		return
	# Rebind specifically during visible motion, not only while the loop is idle.
	var active_motion := false
	for i in range(35):
		if absf(sprite.rotation) > 0.015 or absf(sprite.position.x) > 0.5:
			active_motion = true
			break
		await create_timer(0.1).timeout
	if not active_motion:
		_fail("Expected visible motion before rebinding.")
		return
	first.call("bind_person", guard, 2)
	for i in range(25):
		await create_timer(0.1).timeout
		if not _has_family(sprite, "soldier"):
			_fail("Rebinding must cancel old callbacks; only the new person may appear.")
			return
	first.call("bind_person", {}, 2)
	await create_timer(0.2).timeout
	if first.visible and sprite.visible and sprite.texture != null:
		_fail("An empty person must clear or hide the actor.")
		return
	await create_timer(1.0).timeout
	if first.visible and sprite.visible and sprite.texture != null:
		_fail("A cancelled routine must not resurrect an empty actor.")
		return
	if first.size != Vector2(90, 120) or first.position != Vector2(20, 30):
		_fail("Binding and animation must not change the owner's actor placement.")
		return
	parent.queue_free()
	await process_frame
	print("PASS: Kenney identity, staggered motion, rebinding and empty actor.")
	quit(0)

func _has_family(sprite: TextureRect, family: String) -> bool:
	return sprite.texture != null and sprite.texture.resource_path.get_file().begins_with(family + "_")

func _sample(actor: Control, sprite: TextureRect) -> String:
	return "%s|%s|%s|%s|%s|%s" % [actor.position, actor.rotation, actor.scale, sprite.position, sprite.rotation, sprite.texture.resource_path if sprite.texture else ""]

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
