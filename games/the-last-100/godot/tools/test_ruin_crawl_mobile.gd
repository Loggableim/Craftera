extends SceneTree
## Run headless in an empty Godot profile. Set LAST100_SIDECAR_URL for these modes:
## -- --sidecar: a fresh Node sidecar, with real inventory grants.
## -- --timeout: a listener that accepts requests but never responds.
## -- --unconfirmed: a listener that returns HTTP 200 without a Ruin Crawl acknowledgement.

const RUIN := preload("res://scenes/ruin_crawl.tscn")
const LOG_PATH := "user://ruin_crawl_input_log.json"
const LOOT := {"construction-material": 2, "metal": 1, "wood": 1, "medicine": 1}
const DEBUG_TERMS := ["appliedtokernel", "presentation only", "sidecar", "host grant"]
const RETURN_DEADLINE_MS := 6500
const ROUTES := [
	{
		"buttons": ["EnterButton", "EnterButton", "EnterButton", "SkipButton", "EnterButton", "EnterButton"],
		"score": 80,
		"transcriptDigest": "46b82732",
		"resultDigest": "62c90943",
		"loot": LOOT,
		"item_count": 2,
		"size": Vector2i(1080, 490),
	},
	{
		"buttons": ["SkipButton", "SkipButton", "SkipButton", "EnterButton", "SkipButton", "SkipButton"],
		"score": 0,
		"transcriptDigest": "ed6b77a2",
		"resultDigest": "e12c894b",
		"loot": {},
		"item_count": 0,
		"size": Vector2i(1600, 720),
	},
]


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		push_error("Use an empty, isolated Godot user profile.")
		quit(2)
		return
	var args := OS.get_cmdline_user_args()
	var use_sidecar := args.has("--sidecar")
	var expect_timeout := args.has("--timeout")
	var use_external_endpoint := use_sidecar or expect_timeout or args.has("--unconfirmed")
	if use_external_endpoint and OS.get_environment("LAST100_SIDECAR_URL").is_empty():
		_fail("Specify an isolated LAST100_SIDECAR_URL for the desktop test.")
		quit(2)
		return
	if not use_external_endpoint:
		OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var host_start: Dictionary = {}
	if use_sidecar:
		var probe := Last100HostSidecarClient.new()
		root.add_child(probe)
		var deadline := Time.get_ticks_msec() + RETURN_DEADLINE_MS
		while not probe.connected and Time.get_ticks_msec() < deadline:
			await process_frame
		host_start = probe.last_snapshot.get("materials", {})
		probe.queue_free()
		if host_start.is_empty():
			_fail("The isolated desktop sidecar did not supply a starting snapshot.")
			quit(1)
			return
	for route: Dictionary in ROUTES:
		if not await _play_route(route, host_start, expect_timeout):
			quit(1)
			return
		if use_external_endpoint:
			break
	print("PASS: Ruin Crawl scene, seed-11 replay, bunker materials and save/reload.")
	quit(0)


func _play_route(route: Dictionary, host_start: Dictionary, expect_timeout: bool) -> bool:
	var use_sidecar := not host_start.is_empty()
	Last100RunState.reset()
	var viewport := SubViewport.new()
	viewport.size = route["size"]
	root.add_child(viewport)
	var scene := RUIN.instantiate() as Control
	var initial_started := Time.get_ticks_msec()
	viewport.add_child(scene)
	await process_frame
	await process_frame
	# Desktop binds one real initial GET before accepting game actions. A dead
	# host may time out; the completed local run must not send an unbound POST.
	var initial_deadline := initial_started + RETURN_DEADLINE_MS
	while scene.get("_reward_initial_pending") and Time.get_ticks_msec() < initial_deadline:
		await process_frame
	var initial_elapsed := Time.get_ticks_msec() - initial_started
	if scene.get("_reward_initial_pending"):
		return _fail("The initial bunker check did not reach a terminal response.")
	if expect_timeout and initial_elapsed < 4500:
		return _fail("The unanswered initial request should settle at its HTTP timeout.")
	var art := scene.find_child("SiteArt", true, false) as Control
	var site_name := scene.find_child("SiteName", true, false) as Label
	var clue := scene.find_child("SiteClue", true, false) as Label
	var reward := scene.find_child("Reward", true, false) as Label
	var outcome := scene.find_child("Outcome", true, false) as Label
	var enter := scene.find_child("EnterButton", true, false) as Button
	var skip := scene.find_child("SkipButton", true, false) as Button
	var close := scene.find_child("CloseButton", true, false) as Button
	if art == null or site_name == null or clue == null or outcome == null:
		return _fail("The site needs a distinct illustration, name, clue and outcome.")
	var host := scene.get_node("RuinSidecarClient") as Last100HostSidecarClient
	var names := {}
	var clues := {}
	var finished_at := 0
	for step: int in range(route["buttons"].size()):
		if not _fits(art, scene, Vector2(120, 120)) or site_name.text.is_empty() or clue.text.is_empty():
			return _fail("Every site should display a picture, location and clue.")
		names[site_name.text] = true
		clues[clue.text] = true
		var scrubbed_text := _visible_text(scene).to_lower()
		for term: String in DEBUG_TERMS:
			if scrubbed_text.contains(term):
				return _fail("Player-facing copy exposed a technical term: " + term)
		for button in [enter, skip]:
			if not _fits(button, scene, Vector2(48, 48)) or button.disabled:
				return _fail("Both choices must fit as enabled 48 px targets.")
		var button := enter if route["buttons"][step] == "EnterButton" else skip
		if step == route["buttons"].size() - 1:
			finished_at = Time.get_ticks_msec()
		button.pressed.emit()
		await process_frame
		if step == 3 and route["score"] == 0:
			if not outcome.is_visible_in_tree() or not outcome.text.replace("−", "-").contains("-15"):
				return _fail("Entering the hazard must show its 15-point penalty.")
	if names.size() < 4 or clues.size() < 4:
		return _fail("This seed has four distinct locations and clues.")
	var result := Last100ScavengeDemoState.last_result
	if result.get("score") != route["score"] or result.get("stepsResolved") != 6:
		return _fail("Button presses did not finish the expected six-step route.")
	# Deliver the last click twice to catch any double reward at the end of a route.
	var final_button := enter if route["buttons"][-1] == "EnterButton" else skip
	final_button.pressed.emit()
	var deadline := finished_at + RETURN_DEADLINE_MS
	while close.disabled and Time.get_ticks_msec() < deadline:
		await process_frame
	var elapsed_ms := Time.get_ticks_msec() - finished_at
	if close.disabled:
		return _fail("The bunker return is still locked after one request timeout.")
	if not use_sidecar and host.is_desktop() and not reward.text.contains("Bunker delivery unconfirmed"):
		return _fail("An unconfirmed desktop grant must be reported as such.")
	await create_timer(0.75).timeout
	for resource: String in LOOT:
		if Last100RunState.material_amount(resource) != route["loot"].get(resource, 0):
			return _fail("The bag did not receive exactly the earned " + resource)
	if use_sidecar:
		if not Last100ScavengeDemoState.last_applied_to_kernel:
			return _fail("The Ruin Crawl reward command did not reach the desktop simulation.")
		var host_end: Dictionary = host.last_snapshot.get("materials", {})
		for resource: String in LOOT:
			if int(host_end.get(resource, 0)) - int(host_start.get(resource, 0)) != LOOT[resource]:
				return _fail("The desktop simulation credited the wrong amount of " + resource)
	if not _fits(close, scene, Vector2(48, 48)) or close.disabled:
		return _fail("The bunker return must be visible and enabled (%s in %s, disabled=%s)." % [
			close.get_global_rect(), scene.get_global_rect(), close.disabled,
		])
	var expected_clue := "no salvage" if route["score"] == 0 else "construction material"
	if not clue.is_visible_in_tree() or not clue.text.to_lower().contains(expected_clue):
		return _fail("The finish must report what the player brought home.")
	var log: Variant = JSON.parse_string(FileAccess.get_file_as_string(LOG_PATH))
	if not log is Dictionary or log.get("seed") != "11" or log.get("inputs", []).size() != 6:
		return _fail("The real scene did not write its six-input seed-11 replay.")
	var recorded: Dictionary = log.get("gdscriptResult", {})
	if (
		recorded.get("transcriptDigest") != route["transcriptDigest"]
		or recorded.get("resultDigest") != route["resultDigest"]
		or log.get("appliedToKernel") != use_sidecar
	):
		return _fail("The Godot input log must match the JavaScript replay and grant status.")
	if not use_sidecar:
		var finish_text := _visible_text(scene).to_lower()
		for term: String in DEBUG_TERMS:
			if finish_text.contains(term):
				return _fail("The offline result exposed a technical term: " + term)
	Last100RunState.reset()
	if not Last100RunState.load_from_disk():
		return _fail("The Ruin Crawl rewards did not persist.")
	for resource: String in LOOT:
		if Last100RunState.material_amount(resource) != route["loot"].get(resource, 0):
			return _fail("Reload lost the earned bunker supplies.")
	if Last100RunState.item_instances.size() != route["item_count"]:
		return _fail("The bunker inventory did not retain the expected item drops.")
	print("Seed 11 at %s: score %d, transcript %s, result %s, bag %s, host applied %s, return %d ms" % [
		route["size"], route["score"], route["transcriptDigest"], route["resultDigest"],
		route["loot"], use_sidecar, elapsed_ms,
	])
	viewport.queue_free()
	await process_frame
	return true


func _fits(control: Control, scene: Control, target: Vector2) -> bool:
	return (
		control.is_visible_in_tree()
		and control.size.x >= target.x and control.size.y >= target.y
		and scene.get_global_rect().encloses(control.get_global_rect())
	)


func _visible_text(node: Node) -> String:
	var combined := ""
	if node is Control and not node.is_visible_in_tree():
		return combined
	if node is Label or node is Button:
		combined += String(node.text) + "\n"
	for child in node.get_children():
		combined += _visible_text(child)
	return combined


func _fail(message: String) -> bool:
	push_error(message)
	return false
