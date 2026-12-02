class_name Last100RunState
extends RefCounted
## Presentation-only continuous run bag for THE LAST 100.
## Persists loot materials, item instances, built bays, attraction/morale/day/flags
## to user:// so phone and desktop keep one addictive loop across scenes.
## Never writes the JavaScript kernel. appliedToKernel stays false.

const SAVE_PATH := "user://last100_run_state.json"
const APPLIED_TO_KERNEL := false

## Materials tracked in the presentation bag (content naming).
const MATERIAL_KEYS := [
	"metal",
	"wood",
	"construction-material",
	"spare-parts",
	"food",
	"fuel",
	"ammunition",
	"electronics",
	"gold",
]

## First expandable bay cost from content/rooms.json (room.storage build.materials).
const STORAGE_BAY_ID := "room.storage"
const STORAGE_BAY_COST := {
	"wood": 8,
	"construction-material": 8,
}

const ATTRACTION_ATTACK_HINT := 0.25
const RAID_ATTRACTION_BUMP := 0.05
const BUILD_ATTRACTION_BUMP := 0.03

static var materials: Dictionary = {}
static var item_instances: Array = []
## CamelCase alias matching JSON / inventory callers (itemInstances).
static var itemInstances: Array:
	get:
		return item_instances
	set(value):
		item_instances = value if value is Array else []
static var built_room_ids: Array = []
## CamelCase alias matching JSON / Expand callers (builtRoomIds).
static var builtRoomIds: Array:
	get:
		return built_room_ids
	set(value):
		built_room_ids = value if value is Array else []
static var attraction: float = 0.0
static var morale: float = 50.0
static var day: int = 1
static var flags: Dictionary = {}
static var streak: int = 0
static var best_streak: int = 0
static var goals_rotation: int = 0
static var goals_completed: Dictionary = {}
## Session-only delta from the latest mini-game finish (not persisted).
static var last_mats_gained: Dictionary = {}
static var _loaded: bool = false


static func applied_to_kernel() -> bool:
	return APPLIED_TO_KERNEL


static func ensure_loaded() -> void:
	if _loaded:
		return
	if not load_from_disk():
		reset()
	_loaded = true


static func ensure_sample_inventory() -> void:
	## Stub 5 conditioned rolls when the bag has no item instances yet.
	ensure_loaded()
	if not item_instances.is_empty():
		return
	item_instances = _sample_item_rolls()
	save()


static func reset() -> void:
	materials = _empty_materials()
	item_instances = []
	built_room_ids = []
	attraction = 0.0
	morale = 50.0
	day = 1
	flags = {}
	streak = 0
	best_streak = 0
	goals_rotation = 0
	goals_completed = {}
	last_mats_gained = {}
	_loaded = true


static func save() -> bool:
	ensure_loaded()
	var payload := {
		"schemaVersion": 1,
		"appliedToKernel": false,
		"materials": materials.duplicate(true),
		"itemInstances": item_instances.duplicate(true),
		"builtRoomIds": built_room_ids.duplicate(true),
		"attraction": attraction,
		"morale": morale,
		"day": day,
		"flags": flags.duplicate(true),
		"streak": streak,
		"bestStreak": best_streak,
		"goalsRotation": goals_rotation,
		"goalsCompleted": goals_completed.duplicate(true),
	}
	var file := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if file == null:
		return false
	file.store_string(JSON.stringify(payload))
	file.close()
	return true


static func load_from_disk() -> bool:
	if not FileAccess.file_exists(SAVE_PATH):
		return false
	var file := FileAccess.open(SAVE_PATH, FileAccess.READ)
	if file == null:
		return false
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	if not (parsed is Dictionary):
		return false
	_apply_payload(parsed as Dictionary)
	_loaded = true
	return true


## Alias used by callers that expect load(). Creates an empty bag when missing.
static func load() -> bool:
	var ok := load_from_disk()
	if not ok:
		reset()
	_loaded = true
	return ok


static func load_or_create() -> void:
	ensure_loaded()


static func get_materials() -> Dictionary:
	ensure_loaded()
	return materials.duplicate(true)


static func set_materials(bag: Dictionary) -> void:
	ensure_loaded()
	materials = _empty_materials()
	for key in bag.keys():
		var resource := str(key)
		if MATERIAL_KEYS.has(resource):
			materials[resource] = maxi(0, int(bag[key]))


static func get_built_room_ids() -> Array:
	ensure_loaded()
	return built_room_ids.duplicate()


static func set_built_room_ids(ids: Array) -> void:
	ensure_loaded()
	built_room_ids = []
	for room_id in ids:
		var id := str(room_id)
		if id != "" and not built_room_ids.has(id):
			built_room_ids.append(id)


static func set_attraction(value: float) -> void:
	ensure_loaded()
	attraction = maxf(0.0, value)


static func bump_attraction(delta: float) -> void:
	ensure_loaded()
	attraction = maxf(0.0, attraction + delta)


static func material_amount(resource: String) -> int:
	ensure_loaded()
	return int(materials.get(resource, 0))


static func add_material(resource: String, amount: int) -> void:
	ensure_loaded()
	if amount == 0 or not MATERIAL_KEYS.has(resource):
		return
	var next: int = maxi(0, material_amount(resource) + amount)
	materials[resource] = next


static func spend_materials(cost: Dictionary) -> bool:
	ensure_loaded()
	if not can_afford(cost):
		return false
	for key in cost.keys():
		var resource := str(key)
		if not MATERIAL_KEYS.has(resource):
			continue
		add_material(resource, -int(cost[key]))
	return true


static func can_afford(cost: Dictionary) -> bool:
	ensure_loaded()
	for key in cost.keys():
		var resource := str(key)
		if not MATERIAL_KEYS.has(resource):
			continue
		if material_amount(resource) < int(cost[key]):
			return false
	return true


static func can_afford_storage_bay() -> bool:
	return can_afford(STORAGE_BAY_COST) and not has_built_room(STORAGE_BAY_ID)


static func has_built_room(room_id: String) -> bool:
	ensure_loaded()
	return built_room_ids.has(room_id)


static func mark_built_room(room_id: String, bump_attraction: bool = true) -> bool:
	ensure_loaded()
	var id := str(room_id).strip_edges()
	if id == "" or has_built_room(id):
		return false
	built_room_ids.append(id)
	if bump_attraction:
		attraction = maxf(0.0, attraction + BUILD_ATTRACTION_BUMP)
	save()
	return true


static func try_build_room(room_id: String, cost: Dictionary) -> bool:
	ensure_loaded()
	var id := str(room_id).strip_edges()
	if id == "" or has_built_room(id):
		return false
	if not spend_materials(cost):
		return false
	built_room_ids.append(id)
	attraction = maxf(0.0, attraction + BUILD_ATTRACTION_BUMP)
	save()
	return true


static func add_item_instance(drop: Dictionary) -> void:
	ensure_loaded()
	if drop.is_empty():
		return
	var instance := _normalize_item_instance(drop)
	if str(instance.get("itemId", "")) == "":
		return
	item_instances.append(instance)


## Apply a finished mini-game result into the presentation bag (not the kernel).
static func apply_minigame_result(result: Dictionary) -> void:
	ensure_loaded()
	if result.is_empty():
		return
	last_mats_gained = {}
	var rewards_raw: Variant = result.get("rewards", [])
	var rewards: Array = rewards_raw if rewards_raw is Array else []
	for reward_item in rewards:
		if typeof(reward_item) != TYPE_DICTIONARY:
			continue
		var reward: Dictionary = reward_item
		if str(reward.get("kind", "")) == "infra-damage":
			continue
		var resource: String = str(reward.get("resource", ""))
		var amount: int = int(reward.get("amount", 0))
		if amount > 0 and MATERIAL_KEYS.has(resource):
			last_mats_gained[resource] = int(last_mats_gained.get(resource, 0)) + amount
		add_material(resource, amount)
	var drops_raw: Variant = result.get("itemDrops", [])
	if drops_raw is Array:
		for drop_item in drops_raw:
			if typeof(drop_item) == TYPE_DICTIONARY:
				add_item_instance(drop_item as Dictionary)
	var game_id: String = str(result.get("gameId", ""))
	if game_id == "raid-hold":
		attraction = maxf(0.0, attraction + RAID_ATTRACTION_BUMP)
		flags["flag.raid-fought"] = true
	bump_streak(int(result.get("score", 0)) > 0)
	save()


## Short end-screen sting line for mats gained this finish (session bag only).
static func last_mats_gained_line() -> String:
	ensure_loaded()
	if last_mats_gained.is_empty():
		return ""
	var bits: PackedStringArray = PackedStringArray()
	var total: int = 0
	for key in MATERIAL_KEYS:
		var amount: int = int(last_mats_gained.get(key, 0))
		if amount <= 0:
			continue
		total += amount
		match key:
			"spare-parts":
				bits.append("+scrap %s" % str(amount))
			"construction-material":
				bits.append("+mats %s" % str(amount))
			"food":
				bits.append("+food %s" % str(amount))
			"fuel":
				bits.append("+fuel %s" % str(amount))
			"ammunition":
				bits.append("+ammo %s" % str(amount))
			"electronics":
				bits.append("+parts %s" % str(amount))
			"gold":
				bits.append("+gold %s" % str(amount))
			_:
				bits.append("+%s %s" % [key, str(amount)])
	if bits.is_empty():
		return ""
	if total > 0:
		return "+mats · " + " · ".join(bits)
	return " · ".join(bits)


static func bump_streak(success: bool) -> int:
	ensure_loaded()
	if success:
		streak += 1
	else:
		streak = 0
	best_streak = maxi(best_streak, streak)
	save()
	return streak


## Lightweight incident tag → bag/flag/attraction updates. Display honesty only.
static func apply_event_tags(immediate_tags: Array, event_id: String = "") -> void:
	ensure_loaded()
	for raw in immediate_tags:
		var tag := str(raw)
		match tag:
			"scrap-loss":
				add_material("spare-parts", -1)
			"scrap-gain":
				add_material("spare-parts", 1)
			"attraction-down":
				attraction = maxf(0.0, attraction - 0.02)
			"attraction-up", "raid-pressure":
				attraction = maxf(0.0, attraction + 0.04)
			"morale-down":
				morale = clampf(morale - 4.0, 0.0, 100.0)
			"morale-up", "morale-mixed":
				morale = clampf(morale + (2.0 if tag == "morale-up" else -1.0), 0.0, 100.0)
			"population-up":
				flags["flag.refugees-taken"] = true
				attraction = maxf(0.0, attraction + 0.03)
			_:
				if tag.begins_with("flag."):
					flags[tag] = true
	if event_id != "":
		flags["seen.%s" % event_id] = true
	save()


static func advance_day(days: int = 1) -> void:
	ensure_loaded()
	day = maxi(1, day + maxi(0, days))
	save()


static func hud_summary() -> String:
	ensure_loaded()
	var mats: int = _material_total()
	var items: int = item_instances.size()
	var rooms: int = built_room_ids.size()
	var mats_bit := "mats %s" % str(mats)
	if items > 0:
		mats_bit += " · items %s" % str(items)
	if rooms > 0:
		mats_bit += " · bays %s" % str(rooms)
	var streak_bit := " · streak %s" % str(streak) if streak > 0 else ""
	return "Day %s · %s · attract %.2f%s" % [str(day), mats_bit, attraction, streak_bit]


static func auto_hint() -> String:
	ensure_loaded()
	if attraction >= ATTRACTION_ATTACK_HINT:
		return "Threat rising — try Attack / Hold the ridge."
	if can_afford_storage_bay():
		return "Materials ready — Expand storage bay."
	return ""


## Prefix presentation HUD alerts with run summary + optional hint.
static func merge_into_hud(hud: Dictionary) -> Dictionary:
	ensure_loaded()
	var next: Dictionary = hud.duplicate(true)
	var alerts: Array = []
	var summary := {"text": hud_summary(), "severity": "info"}
	alerts.append(summary)
	var goals_line := Last100PresentationGoals.active_summary()
	if goals_line != "":
		alerts.append({"text": goals_line, "severity": "info"})
	var hint := auto_hint()
	if hint != "":
		var severity := "caution" if attraction >= ATTRACTION_ATTACK_HINT else "info"
		alerts.append({"text": hint, "severity": severity})
	var existing: Variant = next.get("alerts", [])
	if existing is Array:
		alerts.append_array(existing as Array)
	next["alerts"] = alerts
	# Optional chip hints from the presentation bag (food/gold only; not kernel).
	var chips_raw: Variant = next.get("chips", {})
	var chips: Dictionary = chips_raw if chips_raw is Dictionary else {}
	next["chips"] = chips
	var resources_raw: Variant = next.get("resources", {})
	var resources: Dictionary = resources_raw if resources_raw is Dictionary else {}
	next["resources"] = resources
	var bag_food: int = material_amount("food")
	if bag_food > 0:
		var food: int = _as_int(chips.get("hud.chip.food", resources.get("food", 0))) + bag_food
		chips["hud.chip.food"] = food
		resources["food"] = food
	var bag_gold: int = material_amount("gold")
	if bag_gold > 0:
		var gold_chip: int = _as_int(chips.get("hud.chip.gold", resources.get("gold", 0))) + bag_gold
		chips["hud.chip.gold"] = gold_chip
		resources["gold"] = gold_chip
	return next


static func _empty_materials() -> Dictionary:
	var bag := {}
	for key in MATERIAL_KEYS:
		bag[key] = 0
	return bag


static func _apply_payload(data: Dictionary) -> void:
	materials = _empty_materials()
	var mats_raw: Variant = data.get("materials", {})
	if mats_raw is Dictionary:
		for key in MATERIAL_KEYS:
			materials[key] = maxi(0, int((mats_raw as Dictionary).get(key, 0)))
	item_instances = []
	var items_raw: Variant = data.get("itemInstances", data.get("item_instances", []))
	if items_raw is Array:
		for row in items_raw:
			if typeof(row) != TYPE_DICTIONARY:
				continue
			var instance := _normalize_item_instance(row as Dictionary)
			if str(instance.get("itemId", "")) == "":
				continue
			item_instances.append(instance)
	built_room_ids = []
	var rooms_raw: Variant = data.get("builtRoomIds", data.get("built_room_ids", []))
	if rooms_raw is Array:
		for room_id in rooms_raw:
			var id := str(room_id)
			if id != "" and not built_room_ids.has(id):
				built_room_ids.append(id)
	attraction = maxf(0.0, float(data.get("attraction", 0.0)))
	morale = clampf(float(data.get("morale", 50.0)), 0.0, 100.0)
	day = maxi(1, int(data.get("day", 1)))
	var flags_raw: Variant = data.get("flags", {})
	flags = (flags_raw as Dictionary).duplicate(true) if flags_raw is Dictionary else {}
	streak = maxi(0, int(data.get("streak", 0)))
	best_streak = maxi(streak, int(data.get("bestStreak", data.get("best_streak", 0))))
	goals_rotation = maxi(0, int(data.get("goalsRotation", data.get("goals_rotation", 0))))
	goals_completed = {}
	var goals_raw: Variant = data.get("goalsCompleted", data.get("goals_completed", {}))
	if goals_raw is Dictionary:
		goals_completed = (goals_raw as Dictionary).duplicate(true)


static func _material_total() -> int:
	var total := 0
	for key in MATERIAL_KEYS:
		total += int(materials.get(key, 0))
	return total


static func _as_int(value: Variant) -> int:
	if typeof(value) == TYPE_INT:
		return value
	if typeof(value) == TYPE_FLOAT:
		return int(value)
	if typeof(value) == TYPE_STRING and str(value).is_valid_int():
		return int(value)
	return 0


static func _normalize_item_instance(drop: Dictionary) -> Dictionary:
	## Keep conditioned loot fields for the inventory panel (sprite path, stats, border tier).
	var item_id := str(drop.get("itemId", drop.get("id", "")))
	var condition_id := str(drop.get("conditionId", "good"))
	var sprite_raw: Variant = drop.get("sprite", "")
	var sprite: String = ""
	var sprite_base := str(drop.get("spriteBase", ""))
	if typeof(sprite_raw) == TYPE_STRING:
		sprite = str(sprite_raw)
	elif typeof(sprite_raw) == TYPE_DICTIONARY:
		var sprite_dict: Dictionary = sprite_raw
		sprite = str(sprite_dict.get("conditioned", sprite_dict.get("path", "")))
		if sprite_base == "":
			sprite_base = str(sprite_dict.get("base", ""))
	var instance := {
		"itemId": item_id,
		"conditionId": condition_id,
		"conditionLabel": str(drop.get("conditionLabel", condition_id)),
		"name": str(drop.get("name", item_id)),
		"category": str(drop.get("category", "")),
		"sprite": sprite,
		"spriteBase": sprite_base,
		"tradeValue": int(drop.get("tradeValue", 0)),
		"stats": {},
		"tags": [],
		"appliedToKernel": false,
	}
	if drop.has("instanceId"):
		instance["instanceId"] = str(drop.get("instanceId"))
	else:
		instance["instanceId"] = "%s:%s" % [item_id, condition_id]
	var stats_raw: Variant = drop.get("stats", {})
	if stats_raw is Dictionary:
		instance["stats"] = (stats_raw as Dictionary).duplicate(true)
	var tags_raw: Variant = drop.get("tags", [])
	if tags_raw is Array:
		instance["tags"] = (tags_raw as Array).duplicate()
	if drop.has("grantsResource"):
		instance["grantsResource"] = drop.get("grantsResource")
	if drop.has("breakChance"):
		instance["breakChance"] = float(drop.get("breakChance"))
	return instance


static func _sample_item_rolls() -> Array:
	## Five conditioned stubs spanning poor / good / top / ultrarare for the inventory demo.
	return [
		{
			"instanceId": "item.weapon.pipe-spear:poor",
			"itemId": "item.weapon.pipe-spear",
			"name": "Pipe spear",
			"category": "weapons",
			"conditionId": "poor",
			"conditionLabel": "Worn",
			"stats": {"damage": 6.6, "range": 1.1, "durability": 22.0},
			"tradeValue": 7,
			"breakChance": 0.28,
			"tags": [],
			"sprite": "weapons/conditions/pipe_spear__poor.png",
			"spriteBase": "weapons/pipe_spear.png",
			"grantsResource": null,
			"appliedToKernel": false,
		},
		{
			"instanceId": "item.armor.welded-vest:good",
			"itemId": "item.armor.welded-vest",
			"name": "Welded vest",
			"category": "armor",
			"conditionId": "good",
			"conditionLabel": "Serviceable",
			"stats": {"defense": 14, "mobility": 6, "durability": 50},
			"tradeValue": 30,
			"breakChance": 0.08,
			"tags": [],
			"sprite": "armor/conditions/welded_vest__good.png",
			"spriteBase": "armor/welded_vest.png",
			"grantsResource": null,
			"appliedToKernel": false,
		},
		{
			"instanceId": "item.food.ration-brick:top",
			"itemId": "item.food.ration-brick",
			"name": "Ration brick",
			"category": "food",
			"conditionId": "top",
			"conditionLabel": "Mint",
			"stats": {"nutrition": 18.9, "morale": 5.4, "spoilDays": 122.0},
			"tradeValue": 14,
			"breakChance": 0.02,
			"tags": [],
			"sprite": "food/conditions/ration_brick__top.png",
			"spriteBase": "food/ration_brick.png",
			"grantsResource": null,
			"appliedToKernel": false,
		},
		{
			"instanceId": "item.elec.relay-board:ultrarare",
			"itemId": "item.elec.relay-board",
			"name": "Relay board",
			"category": "electronics",
			"conditionId": "ultrarare",
			"conditionLabel": "Relic",
			"stats": {"powerDraw": 11.1, "signal": 22.2, "durability": 74.0},
			"tradeValue": 96,
			"breakChance": 0.0,
			"tags": ["ultrarare", "attraction-beacon"],
			"sprite": "electronics/conditions/relay_board__ultrarare.png",
			"spriteBase": "electronics/relay_board.png",
			"grantsResource": {"resource": "electronics", "amount": 2},
			"appliedToKernel": false,
		},
		{
			"instanceId": "item.tool.ratchet-set:good",
			"itemId": "item.tool.ratchet-set",
			"name": "Ratchet set",
			"category": "tools",
			"conditionId": "good",
			"conditionLabel": "Serviceable",
			"stats": {"efficiency": 14, "precision": 10, "durability": 50},
			"tradeValue": 28,
			"breakChance": 0.08,
			"tags": [],
			"sprite": "tools/conditions/ratchet_set__good.png",
			"spriteBase": "tools/ratchet_set.png",
			"grantsResource": null,
			"appliedToKernel": false,
		},
	]
