extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	await process_frame
	var roles := ["scavenge", "repair", "grow", "guard", "care"]
	var start := Time.get_ticks_msec()
	for i in 100:
		Last100BewohnerPortrait.texture_for({"id": str(i), "roleTag": roles[i % 5], "skinTone": i % 8, "hairTone": (i / 8) % 8})
	var initial := Time.get_ticks_msec() - start
	var last := Time.get_ticks_usec()
	var longest := 0
	var samples := 0
	while Last100BewohnerPortrait.field_pending_count() > 0 and Time.get_ticks_msec() - start < 30000:
		await process_frame
		var now := Time.get_ticks_usec()
		longest = maxi(longest, now - last)
		last = now
		samples += 1
	print("PALETTE_RENDER initial_ms=", initial, " max_frame_ms=", float(longest) / 1000.0, " frames=", samples, " pending=", Last100BewohnerPortrait.field_pending_count())
	quit(0 if Last100BewohnerPortrait.field_pending_count() == 0 else 1)
