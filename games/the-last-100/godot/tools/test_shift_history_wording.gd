extends SceneTree

var failures := 0

func _initialize() -> void:
	call_deferred("_run")

func _check(ok: bool, message: String) -> void:
	if not ok:
		failures += 1
		push_error(message)

func _run() -> void:
	var view: Variant = load("res://scenes/ventilation_view.tscn").instantiate()
	view.configure_station("food")
	root.add_child(view)
	var state := {"crew": [{"id": "mira", "displayName": "Mira"}], "operatorId": "mira", "active": true, "condition": 90,
		"blockerText": "", "resourceStock": 9, "powerStock": 12, "waterStock": 8, "resourceDemand": 4,
		"ratedOutput": 8, "ratedPowerCost": 2, "ratedWaterCost": 1}
	var cases := [
		["Use Expand to build Hydroponics before assigning a grower.", "Hydroponics was not built"],
		["Assign a crew member to tend the grow beds.", "No crew member was assigned"],
		["Assign a crew member to run the shift.", "No crew member was assigned"],
		["This crew member is already working another shift.", "assigned to another shift"],
		["Too little water for the grow beds after the pump shift.", "not enough water"],
		["Not enough power after upkeep and other shifts.", "not enough power"],
		["The shift needs 5 power including daily upkeep.", "not enough power"],
		["Power ran short after reserving daily upkeep and ventilation.", "not enough power"],
		["Fire in the water pumps. Open Incident to put it out.", "fire"],
		["Fire in the vent. Open Incident to put it out.", "fire"],
		["Service the water pumps before starting the shift.", "unavailable"],
		["Service the vent before starting the shift.", "unavailable"],
		["Use an unsafe future command.", "unavailable"],
	]
	view.open(state)
	await process_frame
	for c in cases:
		state["lastShift"] = {"ran": false, "blockerText": c[0], "day": 7, "operatorNameAtShift": "Mira"}
		view.apply_snapshot(state)
		var text: String = view._result.text
		_check(text.to_lower().contains(str(c[1]).to_lower()), "Historical reason missing: " + text)
		_check(not text.contains("Use ") and not text.contains("Assign ") and not text.contains("Open Incident") and not text.contains("Service "), "Historical reason must not issue current commands: " + text)
		_check(text.contains("Day 7") and text.contains("Assigned: Mira") and not text.contains("−2"), "Blocked attribution/day or amounts changed: " + text)
		_check(view._readiness.text.contains("Ready"), "Current readiness must remain separate from past result")
	state["active"] = false
	state["blockerText"] = "Assign a crew member to tend the grow beds."
	view.apply_snapshot(state)
	_check(view._readiness.text == state["blockerText"], "Current instructions must remain unchanged")
	state["active"] = true
	state["lastShift"] = {"ran": true, "resourceProduced": 8, "powerSpent": 2, "waterSpent": 1, "day": 8, "operatorNameAtShift": "Mira"}
	view.apply_snapshot(state)
	_check(view._result.text.contains("+8") and view._result.text.contains("−2") and view._result.text.contains("−1") and view._result.text.contains("Day 8") and view._result.text.contains("Operator: Mira"), "Successful historical amounts or attribution changed")
	if failures == 0: print("PASS historical reasons, current readiness, identity and amounts")
	quit(0 if failures == 0 else 1)
