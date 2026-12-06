extends SceneTree
## Run with an isolated, empty APPDATA profile.
const RAID := preload("res://scenes/raid_hold.tscn")
const OUTBOX := "user://desktop_defense_outbox.json"
const BUNKER := "bunker-a"

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type":type,"payload":payload.duplicate(true)})
	func refresh_snapshot() -> void:
		pass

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

func _snapshot(epoch: String, pending: Variant = null, last: Variant = null) -> Dictionary:
	var data := {"bunkerId":BUNKER,"defense":{"bunkerId":BUNKER,"persistent":true,"integrity":10,"maxIntegrity":10,"pending":pending,"lastResult":last}}
	if epoch != "":
		data.sessionEpoch = epoch
	return data

func _run() -> void:
	if FileAccess.file_exists(OUTBOX) or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated empty Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	for stage in ["starting", "submitting"]:
		var pair := _new_scene()
		var scene: Node = pair[0]
		var client: MockSidecar = pair[1]
		scene.call("_on_sidecar_snapshot", _snapshot("epoch-a"))
		if client.sent.size() != 1 or client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a" or not FileAccess.file_exists(OUTBOX):
			_fail("Start must persist and send the displayed epoch.")
			return
		var pending := {"waveId":"w1","seed":"seed-a","board":{"waves":[{"pressure":1},{"pressure":2},{"pressure":1},{"pressure":2},{"pressure":1}]}}
		if stage == "submitting":
			var started := _snapshot("epoch-a", pending)
			started.command = {"type":"start-defense","ok":true,"detail":{"waveId":"w1"}}
			scene.call("_on_sidecar_snapshot", started)
			if scene.get("_desktop_phase") != "playing":
				_fail("Expected a confirmed playable wave.")
				return
			for action in ["place_turret","reinforce","hold_fire","place_turret","reinforce"]:
				scene.call("_submit_choice", action)
			if client.sent.size() != 2 or client.sent.back().type != "finish-defense" or client.sent.back().payload.get("expectedSessionEpoch") != "epoch-a":
				_fail("Finish must send all actions with the displayed epoch.")
				return
		var before := client.sent.size()
		scene.call("_on_sidecar_snapshot", _snapshot("epoch-b", pending))
		var late := _snapshot("epoch-a", pending, {"waveId":"w1","score":60,"blocked":3,"damage":2,"integrityBefore":10,"integrityAfter":8})
		late.command = {"type":"start-defense" if stage == "starting" else "finish-defense","ok":true,"detail":{"waveId":"w1"}}
		scene.call("_on_sidecar_snapshot", late)
		scene.call("_on_sidecar_unavailable", "connection lost")
		scene.call("_on_sidecar_command_failed", "late failure")
		scene.call("_retry_desktop")
		var back: Button = scene.get("victory_button")
		if client.sent.size() != before or scene.get("_desktop_phase") != "error" or not FileAccess.file_exists(OUTBOX) or not back.visible or back.disabled:
			_fail("Epoch change during %s must lock, retain outbox and allow safe return despite late signals." % stage)
			return
		scene.queue_free()
		await process_frame
		pair = _new_scene()
		scene = pair[0]
		client = pair[1]
		scene.call("_on_sidecar_snapshot", _snapshot("epoch-b", pending))
		scene.call("_retry_desktop")
		if not client.sent.is_empty() or scene.get("_desktop_phase") != "error" or not FileAccess.file_exists(OUTBOX):
			_fail("Reopening an old %s outbox must not automatically retry." % stage)
			return
		scene.queue_free()
		await process_frame
		DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	# Explicit new visit with no saved action may start against the new epoch.
	var pair := _new_scene()
	var scene: Node = pair[0]
	var client: MockSidecar = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-b"))
	if client.sent.size() != 1 or client.sent[0].payload.get("expectedSessionEpoch") != "epoch-b":
		_fail("A deliberate fresh defense must bind the current epoch.")
		return
	scene.queue_free()
	await process_frame
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	# Old outbox cannot safely be rebound to a modern host.
	var file := FileAccess.open(OUTBOX, FileAccess.WRITE)
	file.store_string(JSON.stringify({"version":1,"bunkerId":BUNKER,"requestId":"old-request","waveId":"","status":"starting","inputs":[]}))
	file.close()
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-b"))
	scene.call("_retry_desktop")
	if not client.sent.is_empty() or scene.get("_desktop_phase") != "error" or not FileAccess.file_exists(OUTBOX):
		_fail("Epochless old outbox must remain locked on a modern host.")
		return
	scene.queue_free()
	await process_frame
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	# Legacy host and epochless fresh outbox preserve the established contract.
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot(""))
	if client.sent.size() != 1 or client.sent[0].payload.has("expectedSessionEpoch"):
		_fail("A legacy host must retain the epochless start contract.")
		return
	scene.queue_free()
	await process_frame
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	print("PASS defense epochs: start/finish, late signals, restart, fresh visit and legacy.")
	quit(0)
