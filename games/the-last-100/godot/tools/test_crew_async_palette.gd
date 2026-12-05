extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	var roles := ["scavenge", "repair", "grow", "guard", "care"]
	var start := Time.get_ticks_msec()
	var textures: Array[Texture2D] = []
	for i in range(100):
		textures.append(Last100BewohnerPortrait.texture_for({"id": str(i), "roleTag": roles[i % roles.size()], "skinTone": i % 8, "hairTone": (i / 8) % 8}))
	var references := {}
	for role in roles:
		references[role] = Last100BewohnerPortrait.texture_for({"id": "a", "roleTag": role, "skinTone": 3, "hairTone": 4})
	var first := Time.get_ticks_msec() - start
	if not Last100BewohnerPortrait.new().has_method("field_pending_count"):
		push_error("Palette processing is still synchronous")
		quit(1)
		return
	while Last100BewohnerPortrait.field_pending_count() > 0 and Time.get_ticks_msec() - start < 30000:
		await process_frame
	if Last100BewohnerPortrait.field_pending_count() != 0:
		push_error("Palette jobs did not finish")
		quit(1)
		return
	for t in textures:
		if t == null or t.get_image().is_empty():
			push_error("Missing finished texture")
			quit(1)
			return
	var expected := {"scavenge":"8ff3207de952eab4b9df66092889a5c96d32d8584199ef7ac4142d358a3ba8fb", "repair":"32672b221628a2caf9d2831ec0dfdce2ab6ba80309f7dd7412dfa7410a4d766b", "grow":"ed4e1547088d8cc22044a8b0d9bbbee64be07ff5c29ab5a6648e7d0ad9af3f52", "guard":"a492bd6c08aab6f6b706b444c7af27900aac248c1e2ae9b70fb226eb548ae921", "care":"3d495fc7f49d277308caa8a56796269f3914daed525bbddabe411c7094dd148c"}
	for role in roles:
		var digest: String = references[role].get_image().get_data().hex_encode().sha256_text()
		if digest != expected[role]:
			push_error("Palette pixels changed for " + role)
			quit(1)
			return
	print("PASS initial ms=", first, " total ms=", Time.get_ticks_msec() - start)
	quit()
