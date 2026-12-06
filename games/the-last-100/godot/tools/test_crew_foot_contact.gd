extends SceneTree

var failed := false

func _initialize() -> void:
	call_deferred("_run")

func _foot_in_body(sprite: Sprite3D) -> Vector3:
	var image := sprite.texture.get_image()
	# Bottommost visibly opaque row, excluding near-transparent resampling fringe.
	var bottom := -1
	var count := 0
	var x_sum := 0.0
	for y in range(image.get_height() - 1, -1, -1):
		for x in range(image.get_width()):
			if image.get_pixel(x, y).a > 0.01:
				x_sum += float(x) + 0.5
				count += 1
		if count > 0:
			bottom = y
			break
	if bottom < 0:
		return Vector3(INF, INF, INF)
	var foot_x: float = x_sum / float(count)
	var local := Vector3((foot_x - image.get_width() * 0.5) * sprite.pixel_size, (image.get_height() * 0.5 - float(bottom + 1)) * sprite.pixel_size, 0.0)
	return sprite.transform * local

func _run() -> void:
	var preview := OS.get_cmdline_user_args().has("--crew-art-preview=crew-01")
	var atlas := "res://assets/characters/generated/ventilation-technician/pose-atlas.png"
	if preview and not FileAccess.file_exists(atlas):
		push_error("Preview requested but atlas unavailable")
		quit(1)
		return
	var room := Node3D.new()
	root.add_child(room)
	var bodies: Array[Node3D] = []
	var people := [{"id":"crew-01","roleTag":"repair"}, {"id":"crew-02","roleTag":"grow"}]
	for i in range(people.size()):
		var body := Last100BunkerInhabitants._make_sprite_body(people[i], i)
		room.add_child(body)
		body.position = Vector3(float(i) * 2.0, 0, 0)
		Last100BunkerInhabitants._start_idle_motion(root, body, i)
		Last100BunkerInhabitants._play_job_beat(root, room, room, body, people[i])
		bodies.append(body)
	if preview:
		var first := (bodies[0].get_node("Sprite") as Sprite3D).texture
		if first.get_size() != Vector2(92,142):
			push_error("Preview atlas not selected; got %s" % first.get_size())
			quit(1)
			return
	var maxima := [0.0, 0.0]
	var minima := [0.0, 0.0]
	var maxima_phase := ["", ""]
	var start := Time.get_ticks_msec()
	while Time.get_ticks_msec() - start < 5600:
		await process_frame
		var elapsed := float(Time.get_ticks_msec() - start) / 1000.0
		for i in range(bodies.size()):
			var sprite := bodies[i].get_node("Sprite") as Sprite3D
			var y := _foot_in_body(sprite).y * bodies[i].scale.y
			if y > maxima[i]:
				maxima[i] = y
				maxima_phase[i] = "%.2fs" % elapsed
			minima[i] = minf(minima[i], y)
	for i in range(bodies.size()):
		print("FOOT preview=",preview," id=",people[i].id," min=",minima[i]," max=",maxima[i]," peak=",maxima_phase[i])
		if minima[i] < -0.02 or maxima[i] > 0.02:
			push_error("Visible foot departs from its body baseline: " + people[i].id)
			failed = true
	room.queue_free()
	if not failed: print("PASS visible alpha foot remains within 0.02 world units")
	quit(1 if failed else 0)
