class_name Last100ScavengeDemoState
extends RefCounted
## Presentation-only leftovers from bunker mini-game demos (scavenge / pipe / power).
## Food chip bumps are local display. Kernel stocks are not changed.

static var last_result: Dictionary = {}
static var presentation_food_bonus: int = 0
static var presentation_scrap_bonus: int = 0
static var presentation_fuel_bonus: int = 0
static var presentation_infra_notes: Array[String] = []
static var has_result: bool = false


static func reset() -> void:
	last_result = {}
	presentation_food_bonus = 0
	presentation_scrap_bonus = 0
	presentation_fuel_bonus = 0
	presentation_infra_notes = []
	has_result = false


static func record_finish(result: Dictionary) -> void:
	last_result = result.duplicate(true)
	has_result = true
	var food: int = 0
	var scrap: int = 0
	var fuel: int = 0
	var rewards_raw: Variant = result.get("rewards", [])
	var rewards: Array = rewards_raw if rewards_raw is Array else []
	for reward_item in rewards:
		if typeof(reward_item) != TYPE_DICTIONARY:
			continue
		var reward: Dictionary = reward_item
		var kind: String = str(reward.get("kind", ""))
		if kind == "infra-damage":
			presentation_infra_notes.append("%s −%s" % [
				str(reward.get("tag", "infra")),
				str(reward.get("reduction", 0)),
			])
			continue
		var resource: String = str(reward.get("resource", ""))
		var amount: int = int(reward.get("amount", 0))
		if resource == "food":
			food += amount
		elif resource == "spare-parts":
			scrap += amount
		elif resource == "fuel":
			fuel += amount
	presentation_food_bonus += food
	presentation_scrap_bonus += scrap
	presentation_fuel_bonus += fuel
	# Continuous presentation run bag (user://). Not a kernel write.
	Last100RunState.apply_minigame_result(result)
	# Presentation goals / streak live in user:// — not kernel quests.
	Last100PresentationGoals.note_minigame_finish(result)


static func reward_preview(game_id: String) -> String:
	## Honest loot table shown before a run. appliedToKernel stays false.
	match game_id:
		"scavenge-sweep":
			return (
				"Early loot run for the small bunker — not full 100-pop management. "
				+ "Bands: score 0–19 none · 20–49 scrap 1 · 50–79 scrap 1 + food 1 · 80–100 scrap 2 + food 2. "
				+ "Presentation only — appliedToKernel false."
			)
		"pipe-patch":
			return (
				"Early repair mission that stocks the small bunker — not full 100-pop management. "
				+ "Close the inlet→outlet chain: wear.damaged −25 materials/repair. Perfect (0 wrong) also infrastructure-fault −25. "
				+ "Presentation only — appliedToKernel false."
			)
		"power-balance":
			return (
				"Early generator mission for the small bunker — not full 100-pop management. "
				+ "Green hits 0–3 none · 4–6 fuel 1 · 7–8 fuel 2. "
				+ "Presentation only — appliedToKernel false."
			)
		"raid-hold":
			return (
				"Five raid waves. Match pressure: Place turret (rush) · Reinforce (sustained) · Hold fire (light). "
				+ "Bands: 0–19 none · 20–49 scrap 1 · 50–79 scrap 1 + ammo 1 · 80–100 scrap 2 + ammo 2. "
				+ "Presentation only — appliedToKernel false."
			)
		_:
			return "Presentation loot only — appliedToKernel false. Kernel stocks unchanged."


static func reward_summary(result: Dictionary = {}) -> String:
	var source: Dictionary = result if not result.is_empty() else last_result
	if source.is_empty():
		return "No mini-game result yet."
	var game_id: String = str(source.get("gameId", "mini-game"))
	var parts: Array[String] = []
	var score: int = int(source.get("score", 0))
	parts.append("%s result: score %s (presentation only)." % [game_id, str(score)])
	var loot_line: String = _loot_line(source)
	if loot_line != "":
		parts.append(loot_line)
	else:
		parts.append("No presentation loot this round (scrap / food / fuel / materials unchanged).")
	parts.append("appliedToKernel false — kernel stocks unchanged.")
	if presentation_scrap_bonus > 0:
		parts.append("Scrap (spare-parts) +%s is text-only; no scrap chip." % str(presentation_scrap_bonus))
	if presentation_fuel_bonus > 0:
		parts.append("Fuel +%s is text-only; no fuel chip." % str(presentation_fuel_bonus))
	if presentation_infra_notes.size() > 0:
		parts.append("Materials/repair notes: %s (text-only)." % ", ".join(presentation_infra_notes))
	parts.append("Close returns to the bunker cutaway.")
	return " ".join(parts)


static func _loot_line(source: Dictionary) -> String:
	var rewards_raw: Variant = source.get("rewards", [])
	var rewards: Array = rewards_raw if rewards_raw is Array else []
	if rewards.is_empty():
		return ""
	var scrap: int = 0
	var food: int = 0
	var fuel: int = 0
	var materials: Array[String] = []
	for reward_item in rewards:
		if typeof(reward_item) != TYPE_DICTIONARY:
			continue
		var reward: Dictionary = reward_item
		if str(reward.get("kind", "")) == "infra-damage":
			materials.append("%s −%s" % [str(reward.get("tag", "infra")), str(reward.get("reduction", 0))])
			continue
		var resource: String = str(reward.get("resource", ""))
		var amount: int = int(reward.get("amount", 0))
		if resource == "spare-parts":
			scrap += amount
		elif resource == "food":
			food += amount
		elif resource == "fuel":
			fuel += amount
		else:
			materials.append("%s +%s" % [str(reward.get("label", resource)), str(amount)])
	var bits: Array[String] = []
	if scrap > 0:
		bits.append("scrap +%s" % str(scrap))
	if food > 0:
		bits.append("food +%s" % str(food))
	if fuel > 0:
		bits.append("fuel +%s" % str(fuel))
	if materials.size() > 0:
		bits.append("materials/repair: %s" % ", ".join(materials))
	if bits.is_empty():
		return ""
	return "Presentation loot: %s." % ", ".join(bits)


static func apply_presentation_bonus(snapshot: Dictionary) -> Dictionary:
	## Copy a host HUD dictionary and add local food bonus. Gold is unchanged.
	var next: Dictionary = Last100PresentationGoals.apply_goal_alerts(snapshot)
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
	var note: String = "Mini-game demo food +%s (presentation only, not kernel)." % str(presentation_food_bonus)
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
