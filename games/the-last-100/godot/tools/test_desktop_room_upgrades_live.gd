extends SceneTree
## Desktop room upgrades live E2E test (Expand UI -> Sidecar -> Kernel -> 3D Bunker overlays).
## Requires LAST100_SIDECAR_URL pointing to a fresh desktop sidecar and an isolated APPDATA profile.

const EXPAND := preload("res://scenes/expand_bay.tscn")
const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const DEADLINE_MS := 60000


func _initialize() -> void:
	call_deferred("_run")


func _fail(message: String) -> bool:
	push_error(message)
	quit(1)
	return false


func _wait_until(predicate: Callable, limit_ms: int = DEADLINE_MS) -> bool:
	var deadline := Time.get_ticks_msec() + limit_ms
	while Time.get_ticks_msec() < deadline:
		if predicate.call():
			return true
		await process_frame
	return predicate.call()


func _run() -> void:
	var sidecar_url := OS.get_environment("LAST100_SIDECAR_URL").strip_edges()
	if sidecar_url.is_empty():
		_fail("Set LAST100_SIDECAR_URL to a fresh sidecar.")
		return

	# 1) Seed materials via regular Ruin Crawl minigame rewards so we can build Storage and upgrade rooms.
	var grant_client := Last100HostSidecarClient.new()
	grant_client.fetch_snapshot_on_ready = false
	root.add_child(grant_client)
	var granted := {"count": 0}
	grant_client.snapshot_received.connect(func(_s: Dictionary) -> void: granted["count"] += 1)
	for _i in range(30):
		grant_client.apply_minigame_reward("minigame.ruin-crawl", 100)
	if not await _wait_until(func() -> bool: return granted["count"] == 30):
		_fail("Failed to seed materials via sidecar ruin-crawl rewards.")
		return
	grant_client.queue_free()
	await process_frame

	# 2) Open Expand panel connected to the live desktop sidecar.
	var expand := EXPAND.instantiate()
	root.add_child(expand)
	var client := expand.get_node("ExpandSidecarClient") as Last100HostSidecarClient
	if not await _wait_until(func() -> bool: return client.connected and not expand._host_snapshot.is_empty()):
		_fail("Expand panel did not receive initial desktop sidecar snapshot.")
		return
	if not (expand._host_snapshot.get("roomUpgrades") is Dictionary):
		_fail("Desktop sidecar snapshot is missing roomUpgrades projection.")
		return

	# 3) Upgrade starter rooms directly via Expand (Dormitory, Ventilation, Generator).
	for room_id in ["room.dormitory", "room.ventilation", "room.generator"]:
		expand._select_room(room_id)
		if expand._selected_room_id != room_id:
			_fail("Could not select starter room for desktop upgrade: " + room_id)
			return
		if expand.confirm_button.disabled:
			_fail("Confirm button disabled for affordable starter upgrade: " + room_id)
			return
		expand._confirm_selected()
		if not await _wait_until(func() -> bool: return expand._pending_room_id == "" and expand._last_applied_to_kernel):
			_fail("Desktop sidecar did not confirm upgrade for: " + room_id)
			return
		var entry: Dictionary = expand._host_room_upgrade(room_id)
		if int(entry.get("level", 0)) != 1:
			_fail("Host snapshot did not advance level to 1 for: " + room_id)
			return

	# 4) Build Storage, then upgrade Storage to level 1 via Expand.
	expand._select_room("room.storage")
	if expand.confirm_button.disabled:
		_fail("Storage build button should be affordable.")
		return
	expand._confirm_selected()
	if not await _wait_until(func() -> bool: return expand._pending_room_id == "" and expand._built_room_ids().has("room.storage")):
		_fail("Storage build was not confirmed by desktop sidecar.")
		return
	expand._select_room("room.storage")
	if expand.confirm_button.disabled:
		_fail("Built Storage upgrade button should be enabled on desktop.")
		return
	expand._confirm_selected()
	if not await _wait_until(func() -> bool: return expand._pending_room_id == "" and int(expand._host_room_upgrade("room.storage").get("level", 0)) == 1):
		_fail("Built Storage upgrade was not confirmed by desktop sidecar.")
		return

	expand.queue_free()
	await process_frame

	# 5) Open Bunker Cutaway and verify 3D transparent upgrade overlays appear for all 4 upgraded rooms.
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	var stub := bunker.get_node("HostReportStub")
	if not await _wait_until(func() -> bool: return bool(stub._using_sidecar)):
		_fail("Bunker cutaway did not connect to desktop sidecar.")
		return
	for room_id in ["room.dormitory", "room.ventilation", "room.generator", "room.storage"]:
		var ok := await _wait_until(func() -> bool:
			var holder := bunker.get_node_or_null("BunkerShell/Rooms/" + room_id + "/SupportUpgradeVisuals")
			return holder != null and holder.get_child_count() >= 1
		, 8000)
		if not ok:
			_fail("Missing 3D desktop upgrade overlay for: " + room_id)
			return

	print("PASS: Desktop Expand upgrades (Dormitory, Ventilation, Generator, Storage) + 3D bunker overlays verified.")
	bunker.queue_free()
	await process_frame
	quit(0)
