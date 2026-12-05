extends SceneTree
## Button-driven desktop flow capture.
## Loads the real main menu, emits the actual navigation buttons, and captures
## the resulting scenes. Proves wiring, not just scene files.
## Requires the sidecar on 127.0.0.1:8765 for the council panel.

const OUT_DIR := "res://device-captures/button-flow"

var _out_dir: String = OUT_DIR


func _initialize() -> void:
	var override := OS.get_environment("LAST100_CAPTURE_DIR").strip_edges()
	if override != "":
		_out_dir = override
	_run()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(_out_dir))
	if not await _load_scene("res://scenes/main_menu.tscn"):
		quit(1)
		return
	if not await _press_path("Screen/Brand/Nav/NextButton", "01-menu-next.png", 1.4):
		quit(1)
		return
	if not await _press_path("Screen/Center/Panel/Outer/Nav/NextButton", "02-crew-next.png", 1.4):
		quit(1)
		return
	if not await _press_path("ScavengeDemo/CouncilButton", "03-bunker-council.png", 1.4):
		quit(1)
		return
	if not await _press_text("Request offer", "04-council-trade.png", 1.6):
		quit(1)
		return
	print("BUTTON_FLOW_OK")
	quit(0)


func _load_scene(path: String) -> bool:
	var packed: PackedScene = load(path)
	if packed == null:
		print("BUTTON_FLOW_FAIL load %s" % path)
		return false
	var node: Node = packed.instantiate()
	if node == null:
		print("BUTTON_FLOW_FAIL instantiate %s" % path)
		return false
	get_root().add_child(node)
	current_scene = node
	await process_frame
	await process_frame
	await create_timer(1.0).timeout
	return true


func _press_path(path: String, file: String, wait_seconds: float) -> bool:
	var root: Node = current_scene if current_scene != null else get_root()
	var button := root.get_node_or_null(path) as Button
	if button == null:
		print("BUTTON_FLOW_FAIL missing button %s" % path)
		return false
	button.pressed.emit()
	await create_timer(wait_seconds).timeout
	return await _capture(file)


func _press_text(text: String, file: String, wait_seconds: float) -> bool:
	var button := _find_button_by_text(get_root(), text)
	if button == null:
		print("BUTTON_FLOW_FAIL missing button text %s" % text)
		return false
	button.pressed.emit()
	await create_timer(wait_seconds).timeout
	return await _capture(file)


func _find_button_by_text(node: Node, text: String) -> Button:
	if node is Button and (node as Button).text == text:
		return node as Button
	for child in node.get_children():
		var found := _find_button_by_text(child, text)
		if found != null:
			return found
	return null


func _capture(file: String) -> bool:
	await RenderingServer.frame_post_draw
	var image := get_root().get_texture().get_image()
	if image == null:
		print("BUTTON_FLOW_FAIL image %s" % file)
		return false
	if image.get_width() > 1920:
		var height: int = int(round(1920.0 * float(image.get_height()) / float(image.get_width())))
		image.resize(1920, height, Image.INTERPOLATE_LANCZOS)
	var out := "%s/%s" % [_out_dir, file]
	var absolute := ProjectSettings.globalize_path(out)
	var err := image.save_png(absolute)
	print("CAPTURE %s err=%s size=%sx%s" % [out, str(err), str(image.get_width()), str(image.get_height())])
	return err == OK
