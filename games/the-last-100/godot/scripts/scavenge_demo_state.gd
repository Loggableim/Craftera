class_name Last100ScavengeDemoState
extends RefCounted
## Presentation-only leftovers from the Scavenge Sweep demo.
## Food chip bumps are local display. Kernel stocks are not changed.

static var last_result: Dictionary = {}
static var presentation_food_bonus: int = 0
static var presentation_scrap_bonus: int = 0
static var has_result: bool = false


static func reset() -> void:
	last_result = {}
	presentation_food_bonus = 0
	presentation_scrap_bonus = 0
	has_result = false


static func record_finish(result: Dictionary) -> void:
	last_result = result.duplicate(true)
	has_result = true
	var food: int = 0
	var scrap: int = 0
	var rewards_raw: Variant = result.get("rewards", [])
	var rewards: Array = rewards_raw if rewards_raw is Array else []
	for reward_item in rewards:
		if typeof(reward_item) != TYPE_DICTIONARY:
			continue
		var reward: Dictionary = reward_item
		var resource: String = str(reward.get("resource", ""))
		var amount: int = int(reward.get("amount", 0))
		if resource == "food":
			food += amount
		elif resource == "spare-parts":
			scrap += amount
	presentation_food_bonus += food
	presentation_scrap_bonus += scrap


static func reward_summary(result: Dictionary = {}) -> String:
	var source: Dictionary = result if not result.is_empty() else last_result
	if source.is_empty():
		return "No scavenge result yet."
	var parts: Array[String] = []
	parts.append("Score %s (presentation only)." % str(source.get("score", 0)))
	var rewards_raw: Variant = source.get("rewards", [])
	var rewards: Array = rewards_raw if rewards_raw is Array else []
	if rewards.is_empty():
		parts.append("No resource grant.")
	else:
		var bits: Array[String] = []
		for reward_item in rewards:
			if typeof(reward_item) != TYPE_DICTIONARY:
				continue
			var reward: Dictionary = reward_item
			bits.append("%s +%s" % [str(reward.get("label", reward.get("resource", "?"))), str(reward.get("amount", 0))])
		parts.append("Reward: %s." % ", ".join(bits))
	parts.append("appliedToKernel false. HUD food bump is local presentation only.")
	if presentation_scrap_bonus > 0:
		parts.append("Scrap (spare-parts) +%s is text-only; no scrap chip." % str(presentation_scrap_bonus))
	return " ".join(parts)


static func apply_presentation_bonus(snapshot: Dictionary) -> Dictionary:
	## Copy a host HUD dictionary and add local food bonus. Gold is unchanged.
	var next: Dictionary = snapshot.duplicate(true)
	if presentation_food_bonus <= 0:
		return next
	var chips_raw: Variant = next.get("chips", {})
	var chips: Dictionary = chips_raw if chips_raw is Dictionary else {}
	next["chips"] = chips
	var resources_raw: Variant = next.get("resources", {})
	var resources: Dictionary = resources_raw if resources_raw is Dictionary else {}
	next["resources"] = resources
	var food: int = _as_int(chips.get("hud.chip.food", resources.get("food", 0)))
	food += presentation_food_bonus
	chips["hud.chip.food"] = food
	resources["food"] = food
	var alerts_raw: Variant = next.get("alerts", [])
	var alerts: Array = alerts_raw if alerts_raw is Array else []
	var note: String = "Scavenge demo food +%s (presentation only, not kernel)." % str(presentation_food_bonus)
	var prefixed: Array = [{"text": note, "severity": "info"}]
	prefixed.append_array(alerts)
	next["alerts"] = prefixed
	return next


static func _as_int(value: Variant) -> int:
	if typeof(value) == TYPE_INT:
		return value
	if typeof(value) == TYPE_FLOAT:
		return int(value)
	if typeof(value) == TYPE_STRING and str(value).is_valid_int():
		return int(value)
	return 0
