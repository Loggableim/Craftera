extends SceneTree
## Desktop visual-flow capture for quality evidence.
## Run windowed (not --headless) with the sidecar up:
##   Godot_v4.7.1 ... --path games/the-last-100/godot --script res://tools/capture_flow.gd
## Saves real viewport images under res://device-captures/desktop-flow/.

const OUT_DIR := "res://device-captures/desktop-flow"
const SCENES := [
	{ "path": "res://scenes/main_menu.tscn", "file": "01-menu.png", "wait": 1.0 },
	{ "path": "res://scenes/crew_builder.tscn", "file": "02-crew.png", "wait": 1.0 },
	{ "path": "res://scenes/bunker_cutaway.tscn", "file": "03-bunker.png", "wait": 2.0 },
	{ "path": "res://scenes/council_panel.tscn", "file": "04-council.png", "wait": 3.0 },
]

var _current: Node
var _out_dir: String = OUT_DIR


func _initialize() -> void:
	var override := OS.get_environment("LAST100_CAPTURE_DIR").strip_edges()
	if override != "":
		_out_dir = override
	_run()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(_out_dir))
	for row in SCENES:
		if not await _show(row.path, row.file, row.wait):
			quit(1)
			return
		if row.path.ends_with("council_panel.tscn"):
			await _capture_council_trade()
	print("FLOW_CAPTURE_OK")
	quit(0)


func _show(path: String, file: String, wait_seconds: float) -> bool:
	if _current != null and is_instance_valid(_current):
		_current.queue_free()
		await process_frame
	var packed: PackedScene = load(path)
	if packed == null:
		print("FLOW_CAPTURE_FAIL load %s" % path)
		return false
	_current = packed.instantiate()
	if _current == null:
		print("FLOW_CAPTURE_FAIL instantiate %s" % path)
		return false
	get_root().add_child(_current)
	await process_frame
	await process_frame
	await create_timer(wait_seconds).timeout
	return await _capture(file)


func _capture_council_trade() -> void:
	if _current == null or not is_instance_valid(_current):
		return
	_current.call("_send", "trade-offer", {})
	await create_timer(2.0).timeout
	await _capture("05-council-trade.png")
	_current.call("_send", "trade-accept", {})
	await create_timer(2.0).timeout
	await _capture("06-council-trade-result.png")
	_current.call("_send", "defense-raid", {"pressure": 20})
	await create_timer(2.0).timeout
	_current.call("_send", "record-run", {})
	await create_timer(1.5).timeout
	var scroll := _current.get_node_or_null("Center/Panel/Margin/Scroll") as ScrollContainer
	if scroll:
		scroll.scroll_vertical = 620
		await create_timer(1.0).timeout
	await _capture("07-council-defense.png")


func _capture(file: String) -> bool:
	await RenderingServer.frame_post_draw
	var image := get_root().get_texture().get_image()
	if image == null:
		print("FLOW_CAPTURE_FAIL image %s" % file)
		return false
	if image.get_width() > 1920:
		var height: int = int(round(1920.0 * float(image.get_height()) / float(image.get_width())))
		image.resize(1920, height, Image.INTERPOLATE_LANCZOS)
	var out := "%s/%s" % [_out_dir, file]
	var absolute := ProjectSettings.globalize_path(out)
	var err := image.save_png(absolute)
	print("CAPTURE %s err=%s size=%sx%s" % [out, str(err), str(image.get_width()), str(image.get_height())])
	return err == OK
