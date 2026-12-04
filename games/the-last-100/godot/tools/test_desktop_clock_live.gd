extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 450)
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var bridge = scene.get_node("HostReportStub")
	var client: Last100HostSidecarClient = bridge.get_node("HostSidecarClient")
	create_timer(20.0).timeout.connect(func(): _fail("Clock probe timed out."))
	if not client.connected:
		await client.snapshot_received
	var hud = scene.get_node("HUD")
	var shell: Node = hud._mounted_shell()
	var pause := Last100HudBinder.find_time_button(shell, "PauseButton")
	var advance := Last100HudBinder.find_time_button(shell, "SpeedButton")
	var start := int(client.last_snapshot.tick)
	if not advance.is_visible_in_tree() or bridge.advance_button.is_visible_in_tree():
		_fail("Only the HUD should offer a tick with a usable clock.")
		return
	advance.hide()
	bridge._set_demo_buttons(true)
	if not bridge.advance_button.is_visible_in_tree():
		_fail("The bridge tick must remain available when the HUD tick is absent.")
		return
	advance.show()
	bridge._set_demo_buttons(true)
	if not client.paused or advance.text != "+1 tick" or not bridge.bridge_label.text.contains("Paused") or not bridge.bridge_label.text.contains("manual"):
		_fail("Clock must clearly identify paused, manual one-tick control: speed=%s, status=%s" % [advance.text, bridge.bridge_label.text])
		return
	pause.pressed.emit()
	var resumed: Dictionary = await client.snapshot_received
	if resumed.paused or int(resumed.tick) != start or not bridge.bridge_label.text.contains("manual") or advance.text != "+1 tick":
		_fail("Resume must report manual mode without advancing.")
		return
	root.size = Vector2i(960, 540)
	for frame in range(5):
		await process_frame
	shell = hud._mounted_shell()
	advance = Last100HudBinder.find_time_button(shell, "SpeedButton")
	pause = Last100HudBinder.find_time_button(shell, "PauseButton")
	if advance.text != "+1 tick" or not advance.is_visible_in_tree() or bridge.advance_button.is_visible_in_tree():
		_fail("Resizing must retain exactly one visible manual tick control.")
		return
	await create_timer(0.5).timeout
	client.refresh_snapshot()
	var stationary: Dictionary = await client.snapshot_received
	if int(stationary.tick) != start:
		_fail("Time must not advance automatically.")
		return
	advance.pressed.emit()
	var stepped: Dictionary = await client.snapshot_received
	if int(stepped.tick) != start + 1 or bool(stepped.paused):
		_fail("One advance must produce exactly one tick.")
		return
	pause.pressed.emit()
	var paused: Dictionary = await client.snapshot_received
	if not paused.paused or int(paused.tick) != start + 1 or not bridge.bridge_label.text.contains("Paused"):
		_fail("Pause must preserve the tick and show paused.")
		return
	advance.pressed.emit()
	var auto_resume: Dictionary = await client.snapshot_received
	var second: Dictionary = await client.snapshot_received
	if auto_resume.paused or int(auto_resume.tick) != start + 1 or int(second.tick) != start + 2:
		_fail("Advancing while paused must resume and then step once.")
		return
	root.size = Vector2i(800, 450)
	for frame in range(5):
		await process_frame
	shell = hud._mounted_shell()
	advance = Last100HudBinder.find_time_button(shell, "SpeedButton")
	client.base_url = "http://127.0.0.1:1"
	advance.pressed.emit()
	await client.command_failed
	if client.connected or not bridge.bridge_label.text.to_lower().contains("connection"):
		_fail("Lost connection must be visible and not claim a confirmed tick.")
		return
	client.base_url = OS.get_environment("LAST100_SIDECAR_URL")
	client.refresh_snapshot()
	var recovered: Dictionary = await client.snapshot_received
	if int(recovered.tick) != start + 2 or not bridge.bridge_label.text.contains("manual") or advance.text != "+1 tick" or bridge.advance_button.is_visible_in_tree():
		_fail("Reconnect must show the confirmed host tick and manual clock again.")
		return
	print("PASS: paused → manual resume (no automatic tick) → +1 → pause → resume and +1; connection loss is visible; ticks %d → %d." % [start, int(second.tick)])
	quit(0)
