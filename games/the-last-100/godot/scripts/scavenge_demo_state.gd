class_name Last100ScavengeDemoState
extends RefCounted
## Presentation leftovers from bunker mini-game demos (scavenge / pipe / power /
## ruin / cache / raid). Desktop finishes can POST minigame-reward to the Node
## sidecar so host tier grants land in the live kernel (appliedToKernel true).
## Android / sidecar-down stay presentation-only. Local bag still stocks Expand.

## Host table ids for desktop sidecar grants (host/minigames/*.json).
const HOST_SCAVENGE_ID := "minigame.scavenge"
const HOST_RAID_ID := "minigame.raid"
const HOST_PIPE_ID := "minigame.pipe-patch"
const HOST_POWER_ID := "minigame.power-balance"
const HOST_RUIN_ID := "minigame.ruin-crawl"
const HOST_CACHE_ID := "minigame.cache-crack"

static var last_result: Dictionary = {}
static var presentation_food_bonus: int = 0
static var presentation_scrap_bonus: int = 0
static var presentation_fuel_bonus: int = 0
static var presentation_infra_notes: Array[String] = []
static var has_result: bool = false
## True after a successful desktop sidecar minigame-reward for the last finish.
static var last_applied_to_kernel: bool = false
static var last_kernel_minigame_id: String = ""
static var last_kernel_rewards: Dictionary = {}


static func reset() -> void:
	last_result = {}
	presentation_food_bonus = 0
	presentation_scrap_bonus = 0
	presentation_fuel_bonus = 0
	presentation_infra_notes = []
	has_result = false
	last_applied_to_kernel = false
	last_kernel_minigame_id = ""
	last_kernel_rewards = {}


static func host_minigame_id_for(game_id: String) -> String:
	## Desktop host reward tables for bunker mini-games (host/minigames/*.json).
	match game_id:
		"scavenge-sweep", "scavengeSweep", "minigame.scavenge":
			return HOST_SCAVENGE_ID
		"raid-hold", "raidHold", "minigame.raid":
			return HOST_RAID_ID
		"pipe-patch", "pipePatch", "minigame.pipe-patch", "minigame.pipe":
			return HOST_PIPE_ID
		"power-balance", "powerBalance", "minigame.power-balance", "minigame.power":
			return HOST_POWER_ID
		"ruin-crawl", "ruinCrawl", "minigame.ruin-crawl", "minigame.ruin":
			return HOST_RUIN_ID
		"cache-crack", "cacheCrack", "minigame.cache-crack", "minigame.cache":
			return HOST_CACHE_ID
		_:
			return ""


static func record_finish(result: Dictionary, android_power_balance: bool = false) -> void:
	last_result = result.duplicate(true)
	has_result = true
	last_applied_to_kernel = false
	last_kernel_minigame_id = ""
	last_kernel_rewards = {}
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
	# Continuous presentation run bag (user://). Not a kernel write by itself.
	Last100RunState.apply_minigame_result(result, android_power_balance)
	# Presentation goals / streak live in user:// — not kernel quests.
	Last100PresentationGoals.note_minigame_finish(result)


static func mark_kernel_applied(minigame_id: String, rewards: Dictionary = {}, score: int = -1) -> void:
	## Called when the desktop sidecar confirms produce into the live kernel.
	last_applied_to_kernel = true
	last_kernel_minigame_id = minigame_id.strip_edges()
	last_kernel_rewards = rewards.duplicate(true) if not rewards.is_empty() else {}
	if not last_result.is_empty():
		last_result["appliedToKernel"] = true
		last_result["hostMinigameId"] = last_kernel_minigame_id
		if score >= 0:
			last_result["hostScore"] = score
		if not last_kernel_rewards.is_empty():
			last_result["hostRewards"] = last_kernel_rewards.duplicate(true)


static func reward_preview(game_id: String) -> String:
	## Honest loot table shown before a run.
	match game_id:
		"scavenge-sweep":
			return (
				"Early loot run for the small bunker — not full 100-pop management. "
				+ "Bands: score 0–19 none · 20–49 scrap 1 · 50–79 scrap 1 + food 1 · 80–100 scrap 2 + food 2. "
				+ "Desktop sidecar posts host minigame.scavenge tiers into the kernel when connected; "
				+ "otherwise presentation bag only."
			)
		"pipe-patch":
			return (
				"Early repair mission that stocks the small bunker — not full 100-pop management. "
				+ "Close the inlet→outlet chain: wear.damaged −25 materials/repair. Perfect (0 wrong) also infrastructure-fault −25. "
				+ "Desktop sidecar posts host minigame.pipe-patch repair tiers (spare-parts / metal) into the kernel when connected; "
				+ "otherwise presentation bag / text only."
			)
		"power-balance":
			return (
				"Early generator mission for the small bunker — not full 100-pop management. "
				+ "Green hits 0–3 none · 4–6 fuel 1 · 7–8 fuel 2. "
				+ "Desktop sidecar posts host minigame.power-balance fuel tiers into the kernel when connected; "
				+ "otherwise presentation bag only."
			)
		"ruin-crawl":
			return (
				"Six ruin sites. Enter loot, skip hazards. Construction / metal / wood / medicine bands. "
				+ "Desktop sidecar posts host minigame.ruin-crawl tiers into the kernel when connected; "
				+ "otherwise presentation bag only."
			)
		"cache-crack":
			return (
				"Five dials (0–3). Match the published code for spare-parts / electronics / construction-material; top band may grant Gold. "
				+ "Desktop sidecar posts host minigame.cache-crack tiers into the kernel when connected; "
				+ "otherwise presentation bag only."
			)
		"raid-hold":
			return (
				"Five raid waves. Match pressure: Place turret (rush) · Reinforce (sustained) · Hold fire (light). "
				+ "Bands: 0–19 none · 20–49 scrap 1 · 50–79 scrap 1 + ammo 1 · 80–100 scrap 2 + ammo 2. "
				+ "Desktop sidecar posts host minigame.raid tiers into the kernel when connected; "
				+ "otherwise presentation bag only."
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
	parts.append("%s result: score %s." % [game_id, str(score)])
	var loot_line: String = _loot_line(source)
	if loot_line != "":
		parts.append(loot_line)
	else:
		parts.append("No presentation loot this round (scrap / food / fuel / materials unchanged).")
	var kernel_applied: bool = last_applied_to_kernel or bool(source.get("appliedToKernel", false))
	if kernel_applied:
		var host_id: String = last_kernel_minigame_id
		if host_id == "":
			host_id = str(source.get("hostMinigameId", HOST_SCAVENGE_ID))
		parts.append(
			"appliedToKernel true — desktop sidecar granted host %s tiers into the live kernel." % host_id
		)
		var host_line: String = _host_reward_line(source)
		if host_line != "":
			parts.append(host_line)
	else:
		parts.append("appliedToKernel false — kernel stocks unchanged (sidecar down or Android).")
	if presentation_scrap_bonus > 0:
		parts.append("Scrap (spare-parts) +%s is in the presentation bag for Expand." % str(presentation_scrap_bonus))
	if presentation_fuel_bonus > 0:
		parts.append("Fuel +%s stocks the presentation bag and bumps the Power chip." % str(presentation_fuel_bonus))
	if presentation_infra_notes.size() > 0:
		parts.append("Materials/repair notes: %s (text-only)." % ", ".join(presentation_infra_notes))
	parts.append("Close returns to the bunker cutaway.")
	return " ".join(parts)


static func _host_reward_line(source: Dictionary) -> String:
	var rewards_raw: Variant = source.get("hostRewards", last_kernel_rewards)
	if not (rewards_raw is Dictionary):
		return ""
	var rewards: Dictionary = rewards_raw as Dictionary
	if rewards.is_empty():
		return ""
	var bits: Array[String] = []
	for key in rewards.keys():
		var amount: int = int(rewards[key])
		if amount <= 0:
			continue
		bits.append("%s +%s" % [str(key), str(amount)])
	if bits.is_empty():
		return ""
	return "Host kernel grants: %s." % ", ".join(bits)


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
	## Alert-only food note. Chip bumps are owned by Last100RunState.merge_into_hud
	## (session bag) so presentation_food_bonus does not double-count after record_finish.
	## When the desktop sidecar owns HUD chips, keep the note but do not imply kernel miss.
	var next: Dictionary = Last100PresentationGoals.apply_goal_alerts(snapshot)
	if presentation_food_bonus <= 0:
		return next
	var alerts_raw: Variant = next.get("alerts", [])
	var alerts: Array = alerts_raw if alerts_raw is Array else []
	var note: String
	if last_applied_to_kernel:
		note = "Mini-game bag food +%s (presentation bag). Kernel food came from sidecar host tiers." % str(presentation_food_bonus)
	else:
		note = "Mini-game demo food +%s (presentation only, not kernel)." % str(presentation_food_bonus)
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
