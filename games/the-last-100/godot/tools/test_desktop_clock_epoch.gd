extends SceneTree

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

func _new_bridge() -> Array:
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var bridge = scene.get_node("HostReportStub")
	var old: Node = bridge.get_node("HostSidecarClient")
	bridge.remove_child(old)
	old.queue_free()
	var client := MockSidecar.new()
	bridge.add_child(client)
	bridge._sidecar = client
	bridge._using_sidecar = true
	return [scene,bridge,client]

func _run() -> void:
	for variant in ["matching","foreign-command","foreign-bunker","changed-epoch","failure","unavailable","legacy"]:
		var pair := _new_bridge()
		var scene = pair[0]
		var bridge = pair[1]
		var client: MockSidecar = pair[2]
		var before := {"bunkerId":"bunker-a","sessionEpoch":"epoch-a","paused":true,"tick":40}
		if variant == "legacy":
			before.erase("sessionEpoch")
		client.last_snapshot = before
		client.paused = true
		bridge._on_sidecar_snapshot(before)
		bridge._on_advance_pressed()
		if client.sent.size() != 1 or client.sent[0].type != "resume":
			_fail("A paused +1 must first send only Resume: " + variant)
			return
		if variant == "legacy":
			if client.sent[0].payload.has("expectedSessionEpoch"):
				_fail("Legacy Resume must omit an absent epoch.")
				return
		elif client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a":
			_fail("Resume must carry the displayed epoch.")
			return
		var response := before.duplicate(true)
		response.paused = false
		response.command = {"type":"resume","ok":true}
		if variant == "foreign-command":
			response.command.type = "pause"
		elif variant == "foreign-bunker":
			response.bunkerId = "bunker-b"
		elif variant == "changed-epoch":
			response.sessionEpoch = "epoch-b"
		if variant == "failure":
			bridge._on_command_failed("[session-epoch-mismatch] Session changed")
		elif variant == "unavailable":
			client.connected = false
			bridge._on_sidecar_unavailable("Connection lost")
		else:
			client.last_snapshot = response
			client.paused = false
			bridge._on_sidecar_snapshot(response)
		if variant in ["matching","legacy"]:
			if client.sent.size() != 2 or client.sent[1].type != "advance" or client.sent[1].payload.get("ticks") != 1:
				_fail("Only matching confirmed Resume may send one Advance: " + variant)
				return
			if variant == "matching" and client.sent[1].payload.get("expectedSessionEpoch") != "epoch-a":
				_fail("Advance must retain the originally displayed epoch.")
				return
			if variant == "legacy" and client.sent[1].payload.has("expectedSessionEpoch"):
				_fail("Legacy Advance must omit an absent epoch.")
				return
		else:
			# A later old positive response must not resume the abandoned chain.
			var late := before.duplicate(true)
			late.paused = false
			late.command = {"type":"resume","ok":true}
			bridge._on_sidecar_snapshot(late)
			for sent in client.sent:
				if sent.type == "advance":
					_fail("%s must never trigger the stale Advance." % variant)
					return
		scene.queue_free()
		await process_frame
	print("PASS desktop clock: staged Resume/Advance, restore/foreign/failure, late reply and legacy.")
	quit(0)
