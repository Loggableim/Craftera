extends SceneTree

const FAMILIES := [
	["scavenge", "generalist"], ["scavenge", "expert"], ["repair", "expert"],
	["grow", "generalist"], ["guard", "generalist"], ["care", "generalist"],
]

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)

func _palette_check() -> void:
	var person := {"id": "palette-test", "roleTag": "repair", "skinTone": 1, "hairTone": 0}
	var base := Last100BewohnerPortrait.texture_for(person)
	person.skinTone = 6
	var dark_texture := Last100BewohnerPortrait.texture_for(person)
	person.hairTone = 6
	var hair_texture := Last100BewohnerPortrait.texture_for(person)
	while Last100BewohnerPortrait.field_pending_count() > 0:
		await process_frame
	var original := base.get_image()
	var darker := dark_texture.get_image()
	var lighter_hair := hair_texture.get_image()
	var mask := Last100BewohnerPortrait._load_field_strip(Last100BewohnerPortrait.FIELD_ROOT + "repair-mask.png")
	if mask == null:
		_check(false, "Missing palette mask")
		return
	var face_changes := 0
	var hair_changes := 0
	for y in original.get_height():
		for x in original.get_width():
			var pixel := original.get_pixel(x, y)
			var skin := darker.get_pixel(x, y)
			var hair := lighter_hair.get_pixel(x, y)
			var weights := mask.get_pixel(x, y)
			_check(pixel.a == skin.a and skin.a == hair.a, "Palette altered transparency")
			if pixel != skin:
				face_changes += 1
				_check(weights.r > 0.0, "Skin palette changed another material")
			if skin != hair:
				hair_changes += 1
				_check(weights.g > 0.0, "Hair palette changed another material")
	_check(face_changes > 30 and hair_changes > 30, "Skin/hair changes did not produce visible color variants")
	var clothes := {}
	for i in range(24):
		person.id = "wardrobe-%d" % i
		var texture := Last100BewohnerPortrait.texture_for(person)
		clothes[texture.get_instance_id()] = true
	_check(clothes.size() == Last100BewohnerPortrait.FIELD_OUTFITS.size(), "Expected six deterministic wardrobe palettes")

func _run() -> void:
	var unique_idle := {}
	var actors: Array[Dictionary] = []
	for i in FAMILIES.size():
		var family: Array = FAMILIES[i]
		var person := {"id": "field-%d" % i, "roleTag": family[0], "archetype": family[1]}
		var frames := Last100BewohnerPortrait.walk_frames_for(person)
		_check(Last100BewohnerPortrait.uses_field_art(person) and frames.size() == 4, "Missing field poses: %s" % [family])
		if frames.size() != 4:
			continue
		var body := Last100BunkerInhabitants._make_sprite_body(person, i, {}, false, true)
		root.add_child(body)
		var sprite := body.get_node("Sprite") as Sprite3D
		var idle := sprite.texture
		unique_idle[idle.get_instance_id()] = true
		var work := Last100BewohnerPortrait.texture_for(person, "work")
		_check(idle != work and idle not in frames and work not in frames, "Idle or work reuses a walk pose: %s" % [family])
		Last100BunkerInhabitants._face_walk(sprite, -1.0)
		_check(sprite.flip_h, "Leftward movement did not flip the field actor")
		Last100BunkerInhabitants._set_sprite_pose(sprite, person, "walk")
		actors.append({"body": body, "sprite": sprite, "person": person, "idle": idle, "work": work, "frames": frames, "seen": {}})
	_check(unique_idle.size() == FAMILIES.size(), "A different family reused an idle sprite")
	var deadline := Time.get_ticks_msec() + 780
	while Time.get_ticks_msec() < deadline:
		for actor in actors:
			var sprite: Sprite3D = actor.sprite
			actor.seen[sprite.texture.get_instance_id()] = true
			_check(sprite.texture in actor.frames, "Walk selected a texture outside its family")
			var offset := Last100BunkerInhabitants._sprite_foot_offset(sprite) * sprite.pixel_size
			_check((Vector2(sprite.position.x, sprite.position.y) + offset).length() < 0.0001, "Field walk moved the foot origin")
		await process_frame
	for actor in actors:
		var sprite: Sprite3D = actor.sprite
		_check(actor.seen.size() == 4, "Walk did not show all four field frames: %s" % actor.person.id)
		var walk: Tween = sprite.get_meta("crew_walk_frames")
		Last100BunkerInhabitants._set_sprite_pose(sprite, actor.person, "walk")
		_check(sprite.get_meta("crew_walk_frames") == walk, "Uninterrupted walk restarted its tween")
		Last100BunkerInhabitants._set_sprite_pose(sprite, actor.person, "work")
		_check(sprite.texture == actor.work and not walk.is_valid(), "Work did not cancel the walk")
		Last100BunkerInhabitants._set_sprite_pose(sprite, actor.person, "idle")
		_check(sprite.texture == actor.idle, "Idle did not restore the same character")
		actor.body.queue_free()
	await process_frame
	await _palette_check()
	while Last100BewohnerPortrait.field_pending_count() > 0:
		await process_frame
	print("FIELD CREW families=", actors.size(), " failures=", failures)
	quit(0 if failures.is_empty() else 1)
