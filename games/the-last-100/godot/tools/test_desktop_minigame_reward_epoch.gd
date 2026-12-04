extends SceneTree

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func refresh_snapshot() -> void:
		pass
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type":type, "payload":payload.duplicate(true)})

const GAMES := [
	{"name":"ruin-crawl", "scene":"res://scenes/ruin_crawl.tscn", "action":"_on_skip_pressed", "host":"minigame.ruin-crawl"},
	{"name":"cache-crack", "scene":"res://scenes/cache_crack.tscn", "action":"_on_value1_pressed", "host":"minigame.cache-crack"},
	{"name":"pipe-patch", "scene":"res://scenes/pipe_patch.tscn", "action":"_on_connect_pressed", "host":"minigame.pipe-patch"},
	{"name":"power-balance", "scene":"res://scenes/power_balance.tscn", "action":"_on_hold_pressed", "host":"minigame.power-balance"},
	{"name":"scavenge-sweep", "scene":"res://scenes/scavenge_sweep.tscn", "action":"_on_pass_pressed", "host":"minigame.scavenge"},
]

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _action(scene: Node, spec: Dictionary) -> void:
	if spec.name == "pipe-patch":
		scene.call(spec.action, "inlet", "n0")
	else:
		scene.call(spec.action)

func _finish(scene: Node, spec: Dictionary) -> void:
	if spec.name == "cache-crack":
		scene._on_confirm_pressed()
	else:
		scene._finish_round()

func _make(spec: Dictionary) -> Node:
	var scene = load(spec.scene).instantiate()
	root.add_child(scene)
	var old: Node = scene._sidecar
	scene.remove_child(old)
	old.queue_free()
	var client := MockSidecar.new()
	scene.add_child(client)
	scene._sidecar = client
	return scene

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.gui_embed_subwindows = true
	for spec in GAMES:
		# An unavailable initial GET cannot silently grant or advance play.
		var scene = _make(spec)
		scene._reward_initial_pending = true
		var initial_state := JSON.stringify(scene._state)
		_action(scene, spec)
		if JSON.stringify(scene._state) != initial_state:
			_fail("%s accepted a first action before its initial snapshot." % spec.name)
			return
		scene._reward_initial_pending = false
		scene._reward_binding = {}
		scene._try_post_kernel_reward({"gameId":spec.name,"score":17})
		if not scene._sidecar.sent.is_empty():
			_fail("%s posted reward without a valid initial GET." % spec.name)
			return
		scene.queue_free()
		await process_frame
		# Modern binding is frozen for the entire round, even if later GETs
		# report a restore of the same bunker at an identical tick.
		scene = _make(spec)
		scene._reward_initial_pending = true
		var before := {"ok":true,"tick":40,"paused":true,"bunkerId":"bunker-a","sessionEpoch":"epoch-a"}
		scene._on_sidecar_snapshot(before)
		if scene._reward_binding.get("valid") != true or scene._reward_binding.get("sessionEpoch") != "epoch-a":
			_fail("%s did not bind the initial pre-play snapshot." % spec.name)
			return
		_action(scene, spec)
		var after := before.duplicate(true)
		after.sessionEpoch = "epoch-b"
		scene._on_sidecar_snapshot(after)
		if scene._reward_binding.get("sessionEpoch") != "epoch-a":
			_fail("%s silently rebound its active round after restore." % spec.name)
			return
		_finish(scene, spec)
		if scene._sidecar.sent.size() != 1:
			_fail("%s did not post exactly one round reward." % spec.name)
			return
		var request: Dictionary = scene._sidecar.sent[0]
		if request.type != "minigame-reward" or request.payload.get("expectedSessionEpoch") != "epoch-a" or request.payload.get("result",{}).get("minigameId") != spec.host:
			_fail("%s posted with the wrong original session or game ID." % spec.name)
			return
		Last100ScavengeDemoState.last_applied_to_kernel = false
		var reply := {"ok":true,"bunkerId":"bunker-a","sessionEpoch":"epoch-b","command":{"type":"minigame-reward","ok":true,"detail":{"minigameId":spec.host,"score":request.payload.result.score,"appliedToKernel":true,"rewards":{}}}}
		scene._on_sidecar_snapshot(reply)
		if Last100ScavengeDemoState.last_applied_to_kernel:
			_fail("%s accepted a late reward reply from a different session." % spec.name)
			return
		scene.queue_free()
		await process_frame
		# A genuinely fresh round may use the current epoch; old hosts with a
		# valid pre-play GET keep their legacy request shape.
		for variant in ["fresh", "legacy"]:
			scene = _make(spec)
			scene._reward_initial_pending = true
			var current := after.duplicate(true)
			if variant == "legacy":
				current.erase("sessionEpoch")
			scene._on_sidecar_snapshot(current)
			_action(scene, spec)
			_finish(scene, spec)
			if scene._sidecar.sent.size() != 1:
				_fail("%s %s round did not post once." % [spec.name,variant])
				return
			var payload: Dictionary = scene._sidecar.sent[0].payload
			if (variant == "fresh" and payload.get("expectedSessionEpoch") != "epoch-b") or (variant == "legacy" and payload.has("expectedSessionEpoch")):
				_fail("%s %s round sent the wrong epoch." % [spec.name,variant])
				return
			scene.queue_free()
			await process_frame
		print("PASS reward epoch: " + spec.name)
	quit(0)
