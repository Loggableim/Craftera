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
		_fail("Use an isolated empty profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var pair := _new_scene()
	var scene: Node = pair[0]
	var client: MockSidecar = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot("epoch-a"))
	var pending := {"waveId":"w1","seed":"seed-a","board":{"waves":[{"pressure":1},{"pressure":2},{"pressure":1},{"pressure":2},{"pressure":1}]}}
	var started := _snapshot("epoch-a",pending)
	started.command = {"type":"start-defense","ok":true,"detail":{"waveId":"w1"}}
	scene.call("_on_sidecar_snapshot", started)
	for action in ["place_turret","reinforce","hold_fire","place_turret","reinforce"]:
		scene.call("_submit_choice", action)
	if not FileAccess.file_exists(OUTBOX) or client.sent.size() != 2:
		_fail("Could not prepare authentic pending defense.")
		return
	var outbox: Dictionary = scene.get("_desktop_outbox").duplicate(true)
	var fingerprint := JSON.stringify(outbox.inputs, "", false).sha256_text()
	var file := FileAccess.open(OUTBOX, FileAccess.READ)
	var saved := file.get_as_text()
	file.close()
	scene.queue_free()
	await process_frame
	for variant in ["missing","foreign-bunker","foreign-request","foreign-wave","foreign-hash","epoch-changed","legacy-404","start-only","unanswered","finish"]:
		if not FileAccess.file_exists(OUTBOX):
			file = FileAccess.open(OUTBOX, FileAccess.WRITE)
			file.store_string(saved)
			file.close()
		pair = _new_scene()
		scene = pair[0]
		client = pair[1]
		scene.call("_on_sidecar_snapshot", _snapshot("epoch-b"))
		if scene.get("_desktop_phase") != "error" or not client.sent.is_empty():
			_fail("Old outbox must lock without POST.")
			return
		var button := scene.find_child("CheckDefenseReceipt", true, false) as Button
		if button == null or button.disabled or not button.visible:
			_fail("Receipt check unavailable.")
			return
		scene.set("_receipt_busy", true)
		scene.set("_receipt_epoch", "epoch-b")
		scene.set("_receipt_outbox", (scene.get("_desktop_outbox") as Dictionary).duplicate(true))
		scene.set("_receipt_hash", fingerprint)
		scene.set("_receipt_stale", variant == "epoch-changed")
		var result := {"waveId":"w1","seed":"seed-a","score":60,"inputHash":fingerprint,"blocked":3,"damage":2,"integrityBefore":10,"integrityAfter":8}
		var response := {"ok":true,"bunkerId":BUNKER,"sessionEpoch":"epoch-b","start":{"requestId":outbox.requestId,"waveId":"w1"},"finish":null,"unanswered":null}
		if variant == "finish":
			response.finish = {"waveId":"w1","inputHash":fingerprint,"result":result}
		elif variant == "unanswered":
			response.unanswered = {"waveId":"w1","result":{"waveId":"w1","reason":"unanswered","blocked":0,"damage":5,"integrityBefore":10,"integrityAfter":5}}
		elif variant == "missing":
			response.start = null
		elif variant == "foreign-bunker":
			response.bunkerId = "other"
		elif variant == "foreign-request":
			response.start.requestId = "other"
		elif variant == "foreign-wave":
			response.finish = {"waveId":"w2","inputHash":fingerprint,"result":result}
		elif variant == "foreign-hash":
			response.finish = {"waveId":"w1","inputHash":"0".repeat(64),"result":result}
		var code := 404 if variant == "legacy-404" else 200
		scene.call("_on_defense_receipt_completed", HTTPRequest.RESULT_SUCCESS, code, PackedStringArray(), JSON.stringify(response).to_utf8_buffer())
		if not client.sent.is_empty():
			_fail("Receipt callback must never POST.")
			return
		if variant == "finish":
			if FileAccess.file_exists(OUTBOX) or scene.get("_desktop_phase") != "confirmed":
				_fail("Exact finish must confirm and clear outbox: " + str(scene.get("reward_label").text))
				return
		elif not FileAccess.file_exists(OUTBOX) or scene.get("_desktop_phase") != "error":
			_fail("%s must retain locked outbox." % variant)
			return
		var message: String = scene.get("reward_label").text.to_lower()
		if variant == "start-only" and (not message.contains("start found") or not message.contains("unconfirmed")):
			_fail("Start-only receipt must distinguish start from unconfirmed actions.")
			return
		if variant == "unanswered" and (not message.contains("struck unanswered") or not message.contains("unconfirmed")):
			_fail("Unanswered strike must not confirm saved actions.")
			return
		scene.queue_free()
		await process_frame
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	print("PASS defense receipt callbacks and no POST.")
	quit(0)
