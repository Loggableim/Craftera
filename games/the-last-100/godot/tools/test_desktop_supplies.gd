extends SceneTree

const DIALOG := preload("res://scenes/desktop_supplies.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 7000
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(condition.call())

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	var source := Last100HostSidecarClient.new()
	source.fetch_snapshot_on_ready = false
	root.add_child(source)
	source.connected = true
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog := DIALOG.instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var confirmations := {"count":0}
	dialog.action_confirmed.connect(func() -> void: confirmations.count += 1)
	var open := fields.get_node("DailySuppliesButton") as Button
	source.snapshot_received.emit({"tick":10})
	if open.visible:
		_fail("A host without supplies must not offer the dialog.")
		return
	var supplied := {"tick":10, "supplies":{"enabled":false,"upkeep":4,"stations":[]}}
	source.snapshot_received.emit(supplied)
	if not open.visible or open.disabled:
		_fail("A connected compatible desktop host must offer Daily supplies.")
		return
	open.pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_refreshing")):
		_fail("Supply snapshot did not arrive from the mock.")
		return
	var overview := dialog.get_node("Fields/Scroll/Body/Overview") as Label
	var stations := dialog.get_node("Fields/Scroll/Body/Stations") as Label
	var status := dialog.get_node("Fields/Status") as Label
	var toggle := dialog.get_node("Fields/Toggle") as Button
	var copy := (overview.text + " " + stations.text).to_lower()
	if not copy.contains("food") or not copy.contains("water") or not copy.contains("power") or not copy.contains("4") or not copy.contains("1") or not copy.contains("2"):
		_fail("Snapshot must show current stock, upkeep and power requirement.")
		return
	if not (copy.contains("insufficient") or copy.contains("not enough") or copy.contains("needs") or copy.contains("short")):
		_fail("Power shortfall must be visible instead of promising production.")
		return
	var water_upgrade := dialog.get_node_or_null("Fields/Scroll/Body/WaterUpgrade") as Button
	var food_upgrade := dialog.get_node_or_null("Fields/Scroll/Body/FoodUpgrade") as Button
	if water_upgrade == null or food_upgrade == null or water_upgrade.visible or food_upgrade.visible:
		_fail("A legacy station without upgrade projection must not offer an upgrade.")
		return
	if toggle.disabled:
		_fail("A compatible connected host must allow configuring shifts.")
		return
	toggle.pressed.emit()
	toggle.pressed.emit()
	if not toggle.disabled:
		_fail("A pending request must block repeated input.")
		return
	if not await _until(func() -> bool: return not dialog.get("_pending")):
		_fail("Confirmed configure response did not settle.")
		return
	if confirmations.count != 1 or toggle.disabled:
		_fail("Only one confirmed configure response may enable further action.")
		return
	var cost_copy := (water_upgrade.text + " " + stations.text).to_lower()
	if not water_upgrade.visible or water_upgrade.disabled or not cost_copy.contains("4") or not cost_copy.contains("8") or not cost_copy.contains("metal") or not cost_copy.contains("material") or not cost_copy.contains("3"):
		_fail("Water upgrade must show its actual cost and new capacity.")
		return
	if not food_upgrade.visible or not food_upgrade.disabled:
		_fail("Unaffordable or unbuilt food upgrade must not be actionable.")
		return
	water_upgrade.pressed.emit()
	water_upgrade.pressed.emit()
	if not water_upgrade.disabled or not toggle.disabled:
		_fail("Upgrade request must lock controls against duplicate input.")
		return
	if not await _until(func() -> bool: return not dialog.get("_pending")):
		_fail("Confirmed upgrade did not settle.")
		return
	if confirmations.count != 2 or not (water_upgrade.text + " " + stations.text).contains("3"):
		_fail("Matching upgrade confirmation must refresh level and slots.")
		return
	# With only enough power for one station, water has priority and food must
	# remain explicitly unavailable. Potential production can be below upkeep.
	var both := {"enabled":true,"upkeep":16,"stations":[
		{"roomId":"room.water-treatment","jobId":"job.treat-water","resource":"water","output":12,"power":2,"built":true,"staffed":true},
		{"roomId":"room.hydroponics","jobId":"job.grow-food","resource":"food","output":12,"power":2,"built":true,"staffed":true},
	]}
	dialog._on_snapshot({"supplies":both,"materials":{"food":1,"water":2,"power":2}})
	var lines := stations.text.to_lower().split("\n")
	if lines.size() < 2 or not lines[0].contains("water") or not lines[0].contains("currently supplied") or not lines[1].contains("hydroponics") or not lines[1].contains("not enough") or not stations.text.contains("below daily need by 4"):
		_fail("Water must receive limited power before food; insufficient upkeep must be explicit.")
		return
	dialog._on_snapshot({"supplies":both,"materials":{"food":1,"water":2}})
	if not overview.text.contains("Power unknown") or not stations.text.contains("current power unknown"):
		_fail("Missing power stock must not be presented as a numeric amount or guaranteed output.")
		return
	# Exercise real JSON-shaped host projections from the isolated HTTP fixture.
	var dispatch_probe := HTTPRequest.new()
	root.add_child(dispatch_probe)
	if dispatch_probe.request("%s/mock-dispatch" % dialog._client.base_url) != OK:
		_fail("Could not request generator fixtures.")
		return
	var dispatch_response: Array = await dispatch_probe.request_completed
	var fixtures: Variant = JSON.parse_string((dispatch_response[3] as PackedByteArray).get_string_from_utf8())
	if not fixtures is Dictionary or not fixtures.has("ready"):
		_fail("Generator fixture missing.")
		return
	dispatch_probe.queue_free()
	var with_generator := both.duplicate(true)
	with_generator.powerDispatch = fixtures.ready
	dialog._on_snapshot({"supplies":with_generator,"materials":{"food":1,"water":2,"power":0}})
	var forecast := stations.text.to_lower()
	if not forecast.contains("generator forecast:") or not forecast.contains("42") or not forecast.contains("1") or not stations.text.to_lower().contains("forecast supplied"):
		_fail("Ready generator forecast must expose potential/cost and include potential in station power.")
		return
	with_generator.powerDispatch = fixtures.insufficientFuel
	dialog._on_snapshot({"supplies":with_generator,"materials":{"food":1,"water":2,"power":0}})
	if not stations.text.to_lower().contains("generator forecast:") or stations.text.to_lower().contains("forecast supplied"):
		_fail("Unavailable generator must not promise its potential as available station power.")
		return
	with_generator.powerDispatch = fixtures.unknown
	dialog._on_snapshot({"supplies":with_generator,"materials":{"food":1,"water":2,"power":0}})
	if stations.text.to_lower().contains("forecast supplied"):
		_fail("Incomplete generator projection must not promise its potential as available power.")
		return
	with_generator.powerDispatch = fixtures.reserveSufficient
	dialog._on_snapshot({"supplies":with_generator,"materials":{"food":1,"water":2,"power":4}})
	if not stations.text.to_lower().contains("forecast supplied"):
		_fail("Sufficient reserve must supply stations without generator potential.")
		return
	# Deliberately contradictory input: disabled shifts must not promise a dispatch.
	with_generator.powerDispatch = fixtures.ready
	with_generator.enabled = false
	dialog._on_snapshot({"supplies":with_generator,"materials":{"food":1,"water":2,"power":0}})
	if stations.text.to_lower().contains("forecast supplied"):
		_fail("Disabled shifts must not count a contradictory ready projection as supplied.")
		return
	source.snapshot_received.emit({"tick":11,"supplies":both,"command":{"type":"advance","ok":true,"detail":{"daysApplied":1,"supplyShifts":[],"powerDispatch":fixtures.confirmed}}})
	var last_day := dialog.get_node("Fields/Scroll/Body/LastDay") as Label
	if not last_day.text.contains("Generator ran:") or not last_day.text.contains("42") or not last_day.text.contains("1"):
		_fail("Confirmed day must show actual generator output and consumption.")
		return
	source.snapshot_received.emit({"tick":12,"supplies":both,"command":{"type":"advance","ok":true,"detail":{"daysApplied":1,"supplyShifts":[],"powerDispatch":null}}})
	if not last_day.text.contains("Generator did not run"):
		_fail("A confirmed day without dispatch must say the generator did not run.")
		return
	dialog._on_snapshot({"supplies":both,"materials":{"food":1,"water":2,"power":2}})
	if stations.text.contains("Generator forecast:"):
		_fail("Legacy hosts must retain the previous display without generator projection.")
		return
	# Upgraded capacity consumes power per living worker, in water-first order.
	var expanded := {"enabled":true,"upkeep":40,"stations":[
		{"roomId":"room.water-treatment","jobId":"job.treat-water","resource":"water","output":12,"power":2,"built":true,"staffed":true,"level":2,"slots":3,"workers":3,"nextUpgrade":null},
		{"roomId":"room.hydroponics","jobId":"job.grow-food","resource":"food","output":12,"power":2,"built":true,"staffed":true,"level":1,"slots":1,"workers":1,"nextUpgrade":null},
	]}
	dialog._on_snapshot({"supplies":expanded,"materials":{"food":1,"water":2,"power":4}})
	var expanded_lines := stations.text.to_lower().split("\n")
	if expanded_lines.size() < 2 or not expanded_lines[0].contains("2/3 workers have power") or not expanded_lines[1].contains("not enough") or not expanded_lines[0].contains("below daily need by 4") or not expanded_lines[0].contains("short by 16"):
		_fail("Per-worker power and staffed capacity must show the partial water shift and blocked food shift.")
		return
	source.snapshot_received.emit({"tick":11,"supplies":both,"command":{"type":"advance","ok":true,"detail":{"daysApplied":1,"supplyShifts":[{"resource":"water","produced":12,"powerSpent":2}]}}})
	if not dialog.get_node("Fields/Scroll/Body/LastDay").text.contains("Water +12") or not dialog.get_node("Fields/Scroll/Body/LastDay").text.contains("2"):
		_fail("The last confirmed day must report actual production and power spent.")
		return
	dialog._on_snapshot({"supplies":both,"materials":{"food":1,"water":2,"power":2}})
	toggle.pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_pending")):
		_fail("Ambiguous configure response did not settle.")
		return
	if confirmations.count != 2 or not toggle.disabled or not status.text.to_lower().contains("unconfirmed"):
		_fail("A mismatched response must be unconfirmed and block further changes.")
		return
	# Restore a newer compatible view and provoke a mismatched upgrade reply.
	var water_v2 := {"roomId":"room.water-treatment", "jobId":"job.treat-water", "resource":"water", "output":12, "power":2, "built":true, "staffed":true, "level":2, "slots":3, "workers":1, "nextUpgrade":{"level":3, "slots":6, "cost":{"metal":16, "construction-material":8}, "affordable":true}}
	dialog._on_snapshot({"supplies":{"enabled":true,"upkeep":4,"stations":[water_v2]},"materials":{"food":1,"water":2,"power":2,"metal":20,"construction-material":20}})
	water_upgrade.pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_pending")):
		_fail("Ambiguous upgrade response did not settle.")
		return
	if confirmations.count != 2 or not water_upgrade.disabled or not status.text.to_lower().contains("unconfirmed"):
		_fail("Mismatched upgrade acknowledgement must stay unconfirmed.")
		return
	var probe := HTTPRequest.new()
	root.add_child(probe)
	if probe.request("%s/mock-stats" % dialog._client.base_url) != OK:
		_fail("Could not inspect the mock command count.")
		return
	var response: Array = await probe.request_completed
	var stats: Variant = JSON.parse_string((response[3] as PackedByteArray).get_string_from_utf8())
	if not stats is Dictionary or int(stats.get("requests", -1)) != 2 or int(stats.get("upgradeRequests", -1)) != 2 or stats.get("enabled") != true or int(stats.get("level", -1)) != 2:
		_fail("Double tap must result in one first command and one later ambiguous command.")
		return
	probe.queue_free()
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	print("PASS: legacy/upgrade offer, costs, capacity, shortfall, priority, dedupe and ambiguous replies")
	quit(0)
