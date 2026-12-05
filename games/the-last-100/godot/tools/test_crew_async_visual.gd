extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	root.size = Vector2i(640, 480)
	var rect := TextureRect.new()
	rect.size = Vector2(384, 440)
	rect.texture = Last100BewohnerPortrait.texture_for({"id":"a", "roleTag":"repair", "skinTone":6, "hairTone":6})
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	root.add_child(rect)
	await RenderingServer.frame_post_draw
	var before := root.get_texture().get_image().get_data().hex_encode().sha256_text()
	while Last100BewohnerPortrait.field_pending_count() > 0:
		await process_frame
	await RenderingServer.frame_post_draw
	var after := root.get_texture().get_image().get_data().hex_encode().sha256_text()
	if before == after:
		push_error("Completed palette did not update rendered texture")
		quit(1)
		return
	print("PASS rendered palette updates without replacing control")
	quit()
