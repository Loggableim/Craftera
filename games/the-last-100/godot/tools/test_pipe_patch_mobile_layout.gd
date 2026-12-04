extends SceneTree
const SCENE := preload("res://scenes/pipe_patch.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	for viewport_size: Vector2i in [Vector2i(800,360), Vector2i(960,540), Vector2i(1080,490)]:
		var view := SubViewport.new()
		view.size = viewport_size
		root.add_child(view)
		var scene := SCENE.instantiate()
		scene._mobile_copy = true
		view.add_child(scene)
		await process_frame
		await process_frame
		var finish := scene.find_child("FinishButton",true,false) as Button
		var close := scene.find_child("CloseButton",true,false) as Button
		var status := scene.find_child("Status",true,false) as Label
		var scroll := scene.find_child("LinkScroll",true,false) as ScrollContainer
		if not _fits(finish, viewport_size) or not _fits(close, viewport_size) or not _inside(status,viewport_size) or not _inside(scroll,viewport_size):
			_fail("Controls exceed %s: finish %s close %s scroll %s" % [viewport_size,finish.get_global_rect(),close.get_global_rect(),scroll.get_global_rect()]); return
		for i in range(4):
			await process_frame
			var chosen: Button
			for button: Button in scene._link_buttons:
				if str(button.get_meta("link_key")) == scene._suggested_link_key(): chosen = button
			if chosen == null or chosen.size.x < 48 or chosen.size.y < 48 or not scroll.get_global_rect().encloses(chosen.get_global_rect()):
				_fail("Suggested link must have a 48px touch target."); return
			chosen.pressed.emit()
			await process_frame
		if not scene._finished or scene._last_result.score != 100 or scene._last_result.transcriptDigest != "a023673d" or scene._last_result.resultDigest != "3656d50b":
			_fail("The four actual selections must retain v1 replay and score."); return
		if not _fits(close,viewport_size):
			_fail("Return must remain visible after completion."); return
		view.queue_free()
		await process_frame
	print("PASS: pipe mobile viewport controls, 48px targets, score 100, replay and return at three sizes.")
	quit(0)

func _inside(control: Control, bounds: Vector2i) -> bool:
	if control == null or not control.is_visible_in_tree(): return false
	var rect := control.get_global_rect()
	return rect.position.x >= 0 and rect.position.y >= 0 and rect.end.x <= bounds.x and rect.end.y <= bounds.y

func _fits(button: Button, bounds: Vector2i) -> bool:
	return button != null and button.size.x >= 48 and button.size.y >= 48 and _inside(button,bounds)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
