extends SceneTree

func _initialize() -> void:
	var pilot := {"id": "crew-pilot", "roleTag": "scavenge"}
	var other := {"id": "crew-other", "roleTag": "scavenge"}
	var enabled := OS.get_cmdline_user_args().has("--crew-art-preview=crew-pilot")
	var ordinary := Last100BewohnerPortrait.texture_for(other)
	var textures: Array[Texture2D] = []
	for pose in ["idle", "walk", "work"]:
		textures.append(Last100BewohnerPortrait.texture_for(pilot, pose))
	if enabled:
		for texture in textures:
			if texture == null or texture.get_size() != Vector2(92, 142) or texture.resource_path.begins_with("res://assets/characters/kenney/"):
				_fail("The selected pilot must use consistently scaled original frames.")
				return
		if textures[0] == textures[1] or textures[1] == textures[2] or textures[0] != Last100BewohnerPortrait.texture_for(pilot):
			_fail("Each pose needs its own frame, cached for use across views.")
			return
		if Last100BewohnerPortrait.detail_texture_for(pilot).get_size() != Vector2(232, 360):
			_fail("The detail view must get the higher-resolution portrait.")
			return
	elif textures[0] != ordinary:
		_fail("The default run must still use the ordinary art.")
		return
	if ordinary == null or not ordinary.resource_path.begins_with("res://assets/characters/kenney/"):
		_fail("A different resident must retain their ordinary sprite.")
		return
	print("PASS crew art preview opt-in and three poses" if enabled else "PASS standard crew art without preview")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
