extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _frame() -> Image:
	await process_frame
	await RenderingServer.frame_post_draw
	return root.get_texture().get_image()

func _run() -> void:
	root.size = Vector2i(640, 480)
	var world := Node3D.new()
	root.add_child(world)
	var camera := Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 3.2
	camera.position = Vector3(0, 0, 8)
	world.add_child(camera)
	camera.current = true
	var filter := Sprite3D.new()
	filter.texture = load("res://assets/bunker/rooms/water-filter-foreground.png")
	filter.pixel_size = 0.0015
	filter.shaded = false
	filter.alpha_cut = SpriteBase3D.ALPHA_CUT_OPAQUE_PREPASS
	world.add_child(filter)
	var person := Sprite3D.new()
	person.texture = Last100BewohnerPortrait.texture_for({"id":"depth", "roleTag":"repair"})
	person.pixel_size = 0.012 * 110.0 / 176.0
	person.shaded = false
	person.alpha_cut = SpriteBase3D.ALPHA_CUT_OPAQUE_PREPASS
	world.add_child(person)
	await process_frame
	person.hide()
	var only_filter := await _frame()
	filter.hide()
	var background := await _frame()
	person.show()
	var only_person := await _frame()
	filter.show()
	person.position.z = -1.0
	var behind := await _frame()
	person.position.z = 1.0
	var in_front := await _frame()
	var overlap := 0
	var correct_back := 0
	var correct_front := 0
	for y in range(0, 480, 2):
		for x in range(0, 640, 2):
			var f := only_filter.get_pixel(x, y)
			var a := only_person.get_pixel(x, y)
			var bg := background.get_pixel(x, y)
			if absf(f.r - bg.r) + absf(f.g - bg.g) + absf(f.b - bg.b) < 0.08 or absf(a.r - bg.r) + absf(a.g - bg.g) + absf(a.b - bg.b) < 0.08:
				continue
			if absf(f.r - a.r) + absf(f.g - a.g) + absf(f.b - a.b) < 0.1:
				continue
			overlap += 1
			var b := behind.get_pixel(x, y)
			var c := in_front.get_pixel(x, y)
			if absf(b.r - f.r) + absf(b.g - f.g) + absf(b.b - f.b) < 0.08: correct_back += 1
			if absf(c.r - a.r) + absf(c.g - a.g) + absf(c.b - a.b) < 0.08: correct_front += 1
	print("FILTER DEPTH overlap=", overlap, " behind=", correct_back, " front=", correct_front)
	quit(0 if overlap > 100 and correct_back > overlap * 0.7 and correct_front > overlap * 0.7 else 1)
