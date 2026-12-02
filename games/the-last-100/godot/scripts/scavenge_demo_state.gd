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
	var food := 0
	var scrap := 0
	for reward in result.get("rewards", []):
		if typeof(reward) != TYPE_DICTIONARY:
			continue
		var resource := str(reward.get("resource", ""))
		var amount := int(reward.get("amount", 0))
		if resource == "food":
			food += amount
		elif resource == "spare-parts":
			scrap += amount
	presentation_food_bonus += food
	presentation_scrap_bonus += scrap


static func reward_summary(result: Dictionary = {}) -> String:
	var source := result if not result.is_empty() else last_result
	if source.is_empty():
		return "No scavenge result yet."
	var parts: Array = []
	parts.append("Score %s (presentation only)." % str(source.get("score", 0)))
	var rewards: Array = source.get("rewards", [])
	if rewards.is_empty():
		parts.append("No resource grant.")
	else:
		var bits: Array = []
		for reward in rewards:
			if typeof(reward) != TYPE_DICTIONARY:
				continue
			bits.append("%s +%s" % [str(reward.get("label", reward.get("resource", "?"))), str(reward.get("amount", 0))])
		parts.append("Reward: %s." % ", ".join(bits))
	parts.append("appliedToKernel false. HUD food bump is local presentation only.")
	if presentation_scrap_bonus > 0:
		parts.append("Scrap (spare-parts) +%s is text-only; no scrap chip." % str(presentation_scrap_bonus))
	return " ".join(parts)


static func apply_presentation_bonus(snapshot: Dictionary) -> Dictionary:
	## Copy a host HUD dictionary and add local food bonus. Gold is unchanged.
	var next := snapshot.duplicate(true)
	if presentation_food_bonus <= 0:
		return next
	var chips = next.get("chips", {})
	if typeof(chips) != TYPE_DICTIONARY:
		chips = {}
		next["chips"] = chips
	var resources = next.get("resources", {})
	if typeof(resources) != TYPE_DICTIONARY:
		resources = {}
		next["resources"] = resources
	var food := _as_int(chips.get("hud.chip.food", resources.get("food", 0)))
	food += presentation_food_bonus
	chips["hud.chip.food"] = food
	resources["food"] = food
	var alerts = next.get("alerts", [])
	if typeof(alerts) != TYPE_ARRAY:
		alerts = []
	var note := "Scavenge demo food +%s (presentation only, not kernel)." % str(presentation_food_bonus)
	alerts = [{"text": note, "severity": "info"}] + alerts
	next["alerts"] = alerts
	return next


static func _as_int(value) -> int:
	if typeof(value) == TYPE_INT:
		return value
	if typeof(value) == TYPE_FLOAT:
		return int(value)
	if typeof(value) == TYPE_STRING and str(value).is_valid_int():
		return int(value)
	return 0
