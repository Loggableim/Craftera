extends SceneTree
## Run with an isolated, empty APPDATA profile.
const RAID := preload("res://scenes/raid_hold.tscn")
const OUTBOX := "user://desktop_defense_outbox.json"
const WAITING := "user://desktop_defense_waiting.json"
const BUNKER := "bunker-a"

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type":type,"payload":payload.duplicate(true)})
	func refresh_snapshot() -> void:
		sent.append({"type":"snapshot"})

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _new_scene() -> Array:
	var scene := RAID.instantiate()
	root.add_child(scene)
	var original: Node = scene.get("_sidecar")
	scene.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	scene.add_child(client)
	scene.set("_sidecar", client)
	scene.set("_desktop_mode", true)
	scene.set("_desktop_phase", "connecting")
	return [scene, client]

func _snapshot(epoch: String, pending: Variant = null) -> Dictionary:
	return {"bunkerId":BUNKER,"sessionEpoch":epoch,"defense":{"bunkerId":BUNKER,"persistent":true,"integrity":10,"maxIntegrity":10,"pending":pending,"lastResult":null}}

func _run() -> void:
	if FileAccess.file_exists(OUTBOX) or FileAccess.file_exists(WAITING) or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated empty Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var pair := _new_scene()
	var scene: Node = pair[0]
	var client: MockSidecar = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-a"))
	if client.sent.size() != 1 or not FileAccess.file_exists(OUTBOX):
		_fail("Fixture did not persist its start request.")
		return
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-b"))
	var discard := scene.find_child("DiscardDefenseRequest", true, false) as Button
	var confirm := scene.find_child("ConfirmDiscardDefense", true, false) as ConfirmationDialog
	if discard == null or confirm == null or discard.disabled or not discard.visible:
		_fail("Locked outbox requires an accessible explicit discard.")
		return
	discard.pressed.emit()
	await process_frame
	if not confirm.visible or not FileAccess.file_exists(OUTBOX):
		_fail("Opening confirmation must not discard the outbox.")
		return
	confirm.canceled.emit()
	if not FileAccess.file_exists(OUTBOX) or scene.get("_desktop_phase") != "error":
		_fail("Cancel must preserve the outbox and lock.")
		return
	# Replace only the isolated test outbox with a nonempty directory: deletion
	# must fail, keeping the in-memory request and locked phase.
	var original_file := FileAccess.open(OUTBOX, FileAccess.READ)
	var original_text := original_file.get_as_text()
	original_file.close()
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	if DirAccess.make_dir_absolute(ProjectSettings.globalize_path(OUTBOX)) != OK:
		_fail("Could not prepare deletion failure fixture.")
		return
	var child := FileAccess.open(OUTBOX + "/blocker", FileAccess.WRITE)
	child.store_string("fixture")
	child.close()
	discard.pressed.emit()
	await process_frame
	confirm.confirmed.emit()
	if scene.get("_desktop_phase") != "error" or (scene.get("_desktop_outbox") as Dictionary).is_empty() or not DirAccess.dir_exists_absolute(ProjectSettings.globalize_path(OUTBOX)) or client.sent.size() != 1:
		_fail("Deletion failure must retain the saved request and lock without starting a wave.")
		return
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX + "/blocker"))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	var recreated := FileAccess.open(OUTBOX, FileAccess.WRITE)
	recreated.store_string(original_text)
	recreated.close()
	# A nonempty directory blocks atomic marker installation; the old outbox
	# must survive so the unconfirmed request can still be recovered.
	var marker_temp := WAITING + ".tmp"
	if DirAccess.make_dir_absolute(ProjectSettings.globalize_path(marker_temp)) != OK:
		_fail("Could not prepare marker failure fixture.")
		return
	var marker_child := FileAccess.open(marker_temp + "/blocker", FileAccess.WRITE)
	marker_child.store_string("fixture")
	marker_child.close()
	discard.pressed.emit()
	await process_frame
	confirm.confirmed.emit()
	if not FileAccess.file_exists(OUTBOX) or scene.get("_desktop_phase") != "error" or client.sent.size() != 1:
		_fail("Marker write failure must preserve the outbox and lock.")
		return
	DirAccess.remove_absolute(ProjectSettings.globalize_path(marker_temp + "/blocker"))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(marker_temp))
	discard.pressed.emit()
	await process_frame
	confirm.confirmed.emit()
	if FileAccess.file_exists(OUTBOX) or not FileAccess.file_exists(WAITING) or client.sent.size() != 2 or client.sent.back().type != "snapshot":
		_fail("Confirmed discard must persist waiting marker and request a fresh snapshot only.")
		return
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-b", {"waveId":"other-wave","seed":"seed"}))
	var return_button: Button = scene.get("victory_button")
	if scene.get("_desktop_phase") != "error" or client.sent.size() != 2 or not FileAccess.file_exists(WAITING) or not return_button.visible or return_button.disabled:
		_fail("A pending host wave after discard must lock safely, preserve marker and allow return.")
		return
	scene.queue_free()
	await process_frame
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-b"))
	if scene.get("_desktop_phase") != "ready" or not client.sent.is_empty():
		_fail("Fresh snapshot must show ready without automatically starting a wave.")
		return
	# A host wave that appeared while waiting must not be overwritten.
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-b", {"waveId":"other-wave","seed":"seed"}))
	(scene.get("victory_button") as Button).pressed.emit()
	if not client.sent.is_empty() or scene.get("_desktop_phase") == "starting":
		_fail("An existing host wave must remain safe from a new start.")
		return
	scene.queue_free()
	await process_frame
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-b"))
	if scene.get("_desktop_phase") != "ready" or not client.sent.is_empty():
		_fail("Restart with waiting marker must not automatically start a wave.")
		return
	var start: Button = scene.get("victory_button")
	start.pressed.emit()
	if client.sent.size() != 1 or client.sent[0].type != "start-defense" or client.sent[0].payload.get("expectedSessionEpoch") != "epoch-b":
		_fail("Only an explicit fresh action may start against the new epoch.")
		return
	scene.queue_free()
	await process_frame
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(WAITING))
	print("PASS defense discard: confirmation, deletion failure, refresh, persistent waiting and explicit new start.")
	quit(0)
