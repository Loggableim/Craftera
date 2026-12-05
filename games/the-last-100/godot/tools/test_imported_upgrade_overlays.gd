extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	for room in Last100BunkerProps.SUPPORT_UPGRADE_ART:
		var path: String = "res://assets/bunker/rooms/" + Last100BunkerProps.SUPPORT_UPGRADE_ART[room]
		if not ResourceLoader.exists(path, "Texture2D"):
			push_error("Not imported: " + path)
			quit(1)
			return
		var texture = load(path) as Texture2D
		if texture == null or texture.get_image() == null:
			push_error("Missing texture data: " + path)
			quit(1)
			return
		var image := texture.get_image()
		if maxi(image.get_width(), image.get_height()) > 512:
			push_error("Overlay exceeds import size budget: " + path)
			quit(1)
			return
		if image.get_pixel(0,0).a > 0.1:
			push_error("Overlay lacks transparent corner: " + path)
			quit(1)
			return
	for room in Last100BunkerProps.SUPPORT_UPGRADE_ART:
		for stage in range(2, 4):
			var path := Last100BunkerProps.support_upgrade_path(room, stage)
			if not path.ends_with("-stage%d.png" % stage) or not ResourceLoader.exists(path, "Texture2D"):
				push_error("Missing distinct imported stage: " + room)
				quit(1)
				return
			var image := (load(path) as Texture2D).get_image()
			if maxi(image.get_width(), image.get_height()) > 512 or image.get_pixel(0, 0).a > 0.1:
				push_error("Invalid stage texture: " + path)
				quit(1)
				return
	print("PASS imported alpha overlays and distinct stages")
	quit()
