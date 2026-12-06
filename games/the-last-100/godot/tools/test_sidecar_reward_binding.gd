extends SceneTree

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type":type,"payload":payload.duplicate(true)})

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	var client := MockSidecar.new()
	root.add_child(client)
	if not client.apply_minigame_reward("minigame.ruin-crawl",80) or client.sent.size() != 1 or client.sent[0].payload.has("expectedSessionEpoch"):
		_fail("Published two-argument API must preserve its request shape.")
		return
	client.sent.clear()
	for invalid_binding in [{}, {"valid":false}, "invalid"]:
		if client.apply_minigame_reward("minigame.ruin-crawl",80,invalid_binding) or not client.sent.is_empty():
			_fail("Explicitly invalid bindings must never submit.")
			return
	var view := {"ok":true,"tick":40,"paused":true,"bunkerId":"bunker-a","sessionEpoch":"epoch-a"}
	var binding: Dictionary = client.reward_binding(view)
	if binding != {"valid":true,"bunkerId":"bunker-a","sessionEpoch":"epoch-a"}:
		_fail("Valid GET must capture the bunker and epoch.")
		return
	for invalid in [{}, {"ok":true,"tick":-1,"paused":true}, {"ok":true,"tick":1,"paused":"yes"}, {"ok":true,"tick":1,"paused":true,"command":{}}, {"ok":true,"tick":1,"paused":true,"sessionEpoch":null}]:
		if client.reward_binding(invalid).get("valid") != false or client.apply_minigame_reward("minigame.ruin-crawl",80,client.reward_binding(invalid)):
			_fail("Invalid initial snapshot must not submit a reward.")
			return
	if not client.sent.is_empty() or not client.apply_minigame_reward("minigame.ruin-crawl",80,binding):
		_fail("Valid reward must submit once.")
		return
	if client.sent.size() != 1 or client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a":
		_fail("POST must use the captured epoch.")
		return
	var reply := {"ok":true,"bunkerId":"bunker-a","sessionEpoch":"epoch-a","command":{"type":"minigame-reward","ok":true,"detail":{"minigameId":"minigame.ruin-crawl","score":80,"appliedToKernel":true,"rewards":{"wood":2}}}}
	if not client.reward_confirmed(reply,binding,"minigame.ruin-crawl",80):
		_fail("Matching positive host response must confirm.")
		return
	for key in ["sessionEpoch","bunkerId","type","score","appliedToKernel","rewards"]:
		var altered := reply.duplicate(true)
		match key:
			"sessionEpoch": altered.sessionEpoch = "epoch-b"
			"bunkerId": altered.bunkerId = "bunker-b"
			"type": altered.command.type = "other"
			"score": altered.command.detail.score = 81
			"appliedToKernel": altered.command.detail.appliedToKernel = false
			"rewards": altered.command.detail.erase("rewards")
		if client.reward_confirmed(altered,binding,"minigame.ruin-crawl",80):
			_fail("Foreign or incomplete response must not confirm: " + key)
			return
	var legacy := view.duplicate(true)
	legacy.erase("sessionEpoch")
	var legacy_binding: Dictionary = client.reward_binding(legacy)
	if not client.apply_minigame_reward("minigame.ruin-crawl",80,legacy_binding) or client.sent.back().payload.has("expectedSessionEpoch"):
		_fail("Legacy GET must submit without an epoch.")
		return
	var legacy_reply := reply.duplicate(true)
	legacy_reply.erase("sessionEpoch")
	if not client.reward_confirmed(legacy_reply,legacy_binding,"minigame.ruin-crawl",80) or client.reward_confirmed(reply,legacy_binding,"minigame.ruin-crawl",80):
		_fail("Legacy confirmation must not accept a newly epoch-bound host.")
		return
	# A host without a persistent identity must not confirm a reply from a
	# newly identified bunker, even if the epoch and score match.
	var anonymous_view := view.duplicate(true)
	anonymous_view.erase("bunkerId")
	var anonymous_binding: Dictionary = client.reward_binding(anonymous_view)
	var anonymous_reply := reply.duplicate(true)
	anonymous_reply.erase("bunkerId")
	if not client.reward_confirmed(anonymous_reply,anonymous_binding,"minigame.ruin-crawl",80):
		_fail("Matching absent bunker IDs must be accepted.")
		return
	anonymous_reply.bunkerId = null
	if not client.reward_confirmed(anonymous_reply,anonymous_binding,"minigame.ruin-crawl",80):
		_fail("Null and absent bunker IDs must normalize equally.")
		return
	anonymous_reply.bunkerId = "bunker-b"
	if client.reward_confirmed(anonymous_reply,anonymous_binding,"minigame.ruin-crawl",80):
		_fail("An anonymous binding must reject a newly identified bunker.")
		return
	anonymous_reply.bunkerId = 123
	if client.reward_confirmed(anonymous_reply,anonymous_binding,"minigame.ruin-crawl",80):
		_fail("Invalid reply identity must not normalize to anonymous.")
		return
	client._desktop = false
	if client.apply_minigame_reward("minigame.ruin-crawl",80,binding):
		_fail("Android/offline client must never submit a desktop reward.")
		return
	print("PASS reward binding, strict confirmation, legacy and offline guard.")
	quit(0)
