class_name Last100RunState
extends RefCounted
## Presentation continuous run bag for THE LAST 100.
## Persists loot materials, item instances, built bays, attraction/morale/day/flags
## to user:// so phone and desktop keep one addictive loop across scenes.
## Never writes the JavaScript kernel by itself. Desktop Inventory can overlay
## materials from the sidecar snapshot (kernel stocks win — no second bag authority).

const SAVE_PATH := "user://last100_run_state.json"
const APPLIED_TO_KERNEL := false

## Materials tracked in the presentation bag (content naming).
## Includes sand (hydroponics build.materials) so afford checks cannot skip it.
## medicine mirrors host ruin-crawl grants for inventory sync.
const MATERIAL_KEYS := [
	"metal",
	"wood",
	"sand",
	"construction-material",
	"spare-parts",
	"food",
	"fuel",
	"ammunition",
	"electronics",
	"gold",
	"medicine",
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
## Skip abandon / breach / held ridge presentation stakes (not kernel).
const SKIP_ATTRACTION_BUMP := 0.12
const SKIP_MORALE_HIT := 25.0
const SKIP_SCAR_LEVEL := 2
const BREACH_ATTRACTION_BUMP := 0.08
const BREACH_MORALE_HIT := 20.0
const HELD_MORALE_HIT := 8.0
const HELD_STRONG_MORALE_GAIN := 2.0
const SCAR_MAX := 3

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
## Room equipment maintenance + fire-risk bag (presentation only).
static var room_devices: Dictionary = {}
## CamelCase alias matching JSON callers (roomDevices).
static var roomDevices: Dictionary:
	get:
		return room_devices
	set(value):
		room_devices = value if value is Dictionary else {}
## Presentation-only founding Bewohner looks (not kernel residents).
static var crew_roster: Array = []
## CamelCase alias matching JSON callers (crewRoster).
static var crewRoster: Array:
	get:
		return crew_roster
	set(value):
		crew_roster = value if value is Array else []
static var attraction: float = 0.0
static var morale: float = 50.0
static var day: int = 1
static var flags: Dictionary = {}
static var streak: int = 0
static var best_streak: int = 0
static var goals_rotation: int = 0
static var goals_completed: Dictionary = {}
## Cutaway scar intensity 0..3 from Attack Skip / Raid Hold (persisted).
static var bunker_scar_level: int = 0
## Session-only delta from the latest mini-game finish (not persisted).
static var last_mats_gained: Dictionary = {}
## Session-only: Expand just built this bay — bunker plays punch + warm light ramp.
static var pending_bay_fanfare_id: String = ""
## Session-only: Attack Skip / Raid return toast for bunker HUD juice.
static var pending_attack_toast: String = ""
## Session-only: punch camera at security/surface scar on next bunker load.
static var pending_attack_scar_focus: bool = false
## Session-only guard so the same finish cannot double-apply bag rewards.
static var _last_result_digest: String = ""
static var _loaded: bool = false
## Session-only: desktop Inventory overlaid materials from sidecar snapshot.materials.
static var kernel_materials_synced: bool = false
## Fire extinguisher loot id (also Last100RoomDevices.EXTINGUISHER_ITEM_ID).
const EXTINGUISHER_ITEM_ID := "item.tool.fire-extinguisher"

## Presentation survival HUD chips (Food/Water/Air/Power/Gold). Owned locally on
## Android / sidecar-down so Advance + loot rewrite numbers in one session.
## Desktop sidecar path prefers live kernel chips instead (prefer_host_chips).
const SURVIVAL_CHIP_KEYS := ["food", "water", "air", "power", "gold"]
const SURVIVAL_CHIP_IDS := {
	"food": "hud.chip.food",
	"water": "hud.chip.water",
	"air": "hud.chip.air",
	"power": "hud.chip.power",
	"gold": "hud.chip.gold",
}
## Matches embedded Slice A host report seed 1.
const DEFAULT_SURVIVAL_CHIPS := {
	"food": 16,
	"water": 16,
	"air": 0,
	"power": 72,
	"gold": 60,
}
const ADVANCE_FOOD_PER_MOUTH := 1
const ADVANCE_WATER_PER_MOUTH := 1
const ADVANCE_POWER_DRAIN := 2
const FIRE_IGNORED_AIR_DRAIN := 1
const FIRE_IGNORED_POWER_DRAIN := 2

static var survival_chips: Dictionary = {}
static var survival_chips_seeded: bool = false
## Session-only ± deltas for floating bunker HUD feedback (not persisted).
static var last_chip_deltas: Dictionary = {}


static func applied_to_kernel() -> bool:
	## Bag writes never hit the kernel; inventory stock *reads* may be host-synced.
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
	room_devices = Last100RoomDevices.create_state([])
	crew_roster = []
	attraction = 0.0
	morale = 50.0
	day = 1
	flags = {}
	streak = 0
	best_streak = 0
	goals_rotation = 0
	goals_completed = {}
	bunker_scar_level = 0
	last_mats_gained = {}
	pending_bay_fanfare_id = ""
	pending_attack_toast = ""
	pending_attack_scar_focus = false
	_last_result_digest = ""
	kernel_materials_synced = false
	survival_chips = DEFAULT_SURVIVAL_CHIPS.duplicate(true)
	survival_chips_seeded = false
	last_chip_deltas = {}
	_loaded = true


## Overlay materials from a live sidecar snapshot. Kernel stocks win on desktop.
## Returns true when materials were applied from host (inventory may mark appliedToKernel).
static func sync_materials_from_host(snapshot: Dictionary) -> bool:
	ensure_loaded()
	if snapshot.is_empty():
		return false
	var bag_raw: Variant = snapshot.get("materials", null)
	if not (bag_raw is Dictionary):
		var hud_raw: Variant = snapshot.get("hud", null)
		if hud_raw is Dictionary:
			bag_raw = (hud_raw as Dictionary).get("materials", null)
	if not (bag_raw is Dictionary):
		return false
	var host_bag: Dictionary = bag_raw as Dictionary
	## Live sidecar snapshots always carry materials (possibly zeros). Refuse empty stubs.
	if not bool(snapshot.get("live", false)) and host_bag.is_empty():
		return false
	var next: Dictionary = _empty_materials()
	for key in MATERIAL_KEYS:
		next[key] = _coerce_nonneg_int(host_bag.get(key, 0))
	materials = next
	kernel_materials_synced = true
	save()
	return true


## Short bag line for Inventory / Expand honesty (positive stocks only).
static func materials_summary(limit: int = 8) -> String:
	ensure_loaded()
	var bits: PackedStringArray = []
	for key in MATERIAL_KEYS:
		var amount: int = _coerce_nonneg_int(materials.get(key, 0))
		if amount <= 0:
			continue
		bits.append("%s %s" % [str(key), str(amount)])
		if bits.size() >= limit:
			break
	if bits.is_empty():
		return "bag empty"
	return " · ".join(bits)


static func save() -> bool:
	## Persist current memory. Never load-from-disk here — that would clobber
	## in-memory bumps (raid attraction, spends) that have not been flushed yet.
	if not _loaded:
		_loaded = true
	var payload := {
		"schemaVersion": 1,
		"appliedToKernel": false,
		"materials": materials.duplicate(true),
		"itemInstances": item_instances.duplicate(true),
		"builtRoomIds": built_room_ids.duplicate(true),
		"roomDevices": room_devices.duplicate(true),
		"crewRoster": crew_roster.duplicate(true),
		"attraction": attraction,
		"morale": morale,
		"day": day,
		"flags": flags.duplicate(true),
		"streak": streak,
		"bestStreak": best_streak,
		"goalsRotation": goals_rotation,
		"goalsCompleted": goals_completed.duplicate(true),
		"bunkerScarLevel": bunker_scar_level,
		"survivalChips": get_survival_chips(),
		"survivalChipsSeeded": survival_chips_seeded,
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
			materials[resource] = _coerce_nonneg_int(bag[key])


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


static func bump_morale(delta: float) -> void:
	ensure_loaded()
	morale = clampf(morale + delta, 0.0, 100.0)


static func raise_bunker_scar(level: int) -> int:
	## Scar only rises (or stays). 0 clean · 1 light · 2 medium · 3 heavy.
	ensure_loaded()
	bunker_scar_level = clampi(maxi(bunker_scar_level, level), 0, SCAR_MAX)
	return bunker_scar_level


## Attack Skip abandon: raiders hit the door — attraction/morale/scar + scrap loss.
static func apply_attack_skip() -> Dictionary:
	ensure_loaded()
	bump_attraction(SKIP_ATTRACTION_BUMP)
	bump_morale(-SKIP_MORALE_HIT)
	raise_bunker_scar(SKIP_SCAR_LEVEL)
	flags["flag.raid-skipped"] = true
	flags["flag.raid-scare"] = true
	var scrap_lost: int = 0
	var have_scrap: int = material_amount("spare-parts")
	if have_scrap > 0:
		scrap_lost = mini(2, have_scrap)
		add_material("spare-parts", -scrap_lost)
	pending_attack_scar_focus = true
	var toast := "SKIPPED RAID · morale −%s · attract +%.2f · scar %s" % [
		str(int(SKIP_MORALE_HIT)),
		SKIP_ATTRACTION_BUMP,
		str(bunker_scar_level),
	]
	if scrap_lost > 0:
		toast += " · −scrap %s" % str(scrap_lost)
	pending_attack_toast = toast
	save()
	return {
		"attraction": attraction,
		"morale": morale,
		"bunkerScarLevel": bunker_scar_level,
		"scrapLost": scrap_lost,
		"toast": toast,
	}


## Raid Hold finish stakes beyond bag rewards: scar the cutaway + morale swing.
static func apply_raid_outcome(score: int, held: bool) -> Dictionary:
	ensure_loaded()
	flags["flag.raid-fought"] = true
	flags["flag.raid-scare"] = true
	var scar_target: int = 1
	var morale_delta: float = -HELD_MORALE_HIT
	if not held:
		scar_target = SCAR_MAX
		morale_delta = -BREACH_MORALE_HIT
		bump_attraction(BREACH_ATTRACTION_BUMP)
		flags["flag.raid-breached"] = true
	elif score >= 70:
		scar_target = 1
		morale_delta = HELD_STRONG_MORALE_GAIN
		flags["flag.raid-held"] = true
	else:
		scar_target = 2
		flags["flag.raid-held"] = true
	raise_bunker_scar(scar_target)
	bump_morale(morale_delta)
	pending_attack_scar_focus = true
	var gate := "HELD" if held else "BREACHED"
	var toast := "%s · morale %s%s · scar %s · attract %.2f" % [
		gate,
		"+" if morale_delta >= 0.0 else "−",
		str(int(absf(morale_delta))),
		str(bunker_scar_level),
		attraction,
	]
	pending_attack_toast = toast
	save()
	return {
		"held": held,
		"score": score,
		"morale": morale,
		"bunkerScarLevel": bunker_scar_level,
		"toast": toast,
	}


static func consume_pending_attack_toast() -> String:
	ensure_loaded()
	var text := pending_attack_toast
	pending_attack_toast = ""
	return text


static func consume_pending_attack_scar_focus() -> bool:
	ensure_loaded()
	var focus := pending_attack_scar_focus
	pending_attack_scar_focus = false
	return focus


static func material_amount(resource: String) -> int:
	ensure_loaded()
	return _coerce_nonneg_int(materials.get(resource, 0))


static func add_material(resource: String, amount: int) -> void:
	ensure_loaded()
	if amount == 0 or not MATERIAL_KEYS.has(resource):
		return
	var next: int = maxi(0, material_amount(resource) + amount)
	materials[resource] = next


static func spend_materials(cost: Dictionary) -> bool:
	## Atomic afford+spend. Unknown cost keys fail closed (no silent skip).
	ensure_loaded()
	if not can_afford(cost):
		return false
	for key in cost.keys():
		var resource := str(key)
		var need: int = _coerce_nonneg_int(cost[key])
		if need <= 0:
			continue
		add_material(resource, -need)
		## Expand spends that map to survival chips (food/fuel/gold) move HUD numbers.
		_apply_material_to_survival_chip(resource, -need)
	return true


static func can_afford(cost: Dictionary) -> bool:
	## Fail closed: every positive cost key must be a known material and in-bag.
	ensure_loaded()
	for key in cost.keys():
		var resource := str(key)
		var need: int = _coerce_nonneg_int(cost[key])
		if need <= 0:
			continue
		if not MATERIAL_KEYS.has(resource):
			return false
		if material_amount(resource) < need:
			return false
	return true


static func can_afford_storage_bay() -> bool:
	return can_afford(STORAGE_BAY_COST) and not has_built_room(STORAGE_BAY_ID)


static func has_built_room(room_id: String) -> bool:
	ensure_loaded()
	return built_room_ids.has(room_id)


static func mark_built_room(room_id: String, bump_attraction_flag: bool = true) -> bool:
	ensure_loaded()
	var id := str(room_id).strip_edges()
	if id == "" or has_built_room(id):
		return false
	built_room_ids.append(id)
	ensure_room_devices()
	if bump_attraction_flag:
		bump_attraction(BUILD_ATTRACTION_BUMP)
	save()
	return true


static func try_build_room(room_id: String, cost: Dictionary) -> bool:
	## Single gated path: built check → afford check → spend → mark → save.
	ensure_loaded()
	var id := str(room_id).strip_edges()
	if id == "" or has_built_room(id):
		return false
	last_chip_deltas = {}
	if not spend_materials(cost):
		return false
	## New bay online — small Power bump so Expand always moves a survival chip.
	bump_survival_chip("power", 1)
	built_room_ids.append(id)
	ensure_room_devices()
	bump_attraction(BUILD_ATTRACTION_BUMP)
	note_bay_fanfare(id)
	save()
	return true


## Queue cutaway fanfare (camera punch + warm light) for the next bunker load.
static func note_bay_fanfare(room_id: String) -> void:
	ensure_loaded()
	var id := str(room_id).strip_edges()
	if id != "":
		pending_bay_fanfare_id = id


static func consume_pending_bay_fanfare() -> String:
	ensure_loaded()
	var id := pending_bay_fanfare_id
	pending_bay_fanfare_id = ""
	return id


## One-shot session loot deltas for bunker-entry toast/burst (clears after read).
static func consume_last_mats_gained() -> Dictionary:
	ensure_loaded()
	var out: Dictionary = last_mats_gained.duplicate(true)
	last_mats_gained = {}
	return out


static func add_item_instance(drop: Dictionary) -> void:
	ensure_loaded()
	if drop.is_empty():
		return
	var instance := _normalize_item_instance(drop)
	if str(instance.get("itemId", "")) == "":
		return
	item_instances.append(instance)


## Slice A inventory use: consume one food card into the presentation food bag.
## Sets last_mats_gained so bunker return juice pulses the Food HUD chip.
## Presentation-only (appliedToKernel false) — never posts the sidecar.
static func use_item_instance(instance_id: String) -> Dictionary:
	ensure_loaded()
	var id := str(instance_id)
	if id == "":
		return {"ok": false, "reason": "missing-id", "appliedToKernel": false}
	var index: int = -1
	var item: Dictionary = {}
	for i in range(item_instances.size()):
		var row: Variant = item_instances[i]
		if typeof(row) != TYPE_DICTIONARY:
			continue
		var entry: Dictionary = row as Dictionary
		if str(entry.get("instanceId", entry.get("instance_id", ""))) != id:
			continue
		index = i
		item = entry
		break
	if index < 0:
		return {"ok": false, "reason": "not-found", "appliedToKernel": false}
	var category := str(item.get("category", ""))
	if category != "food":
		return {
			"ok": false,
			"reason": "not-usable",
			"category": category,
			"name": str(item.get("name", "")),
			"appliedToKernel": false,
		}
	var stats_raw: Variant = item.get("stats", {})
	var nutrition: float = 10.0
	var morale_boost: float = 0.0
	if stats_raw is Dictionary:
		var stats: Dictionary = stats_raw as Dictionary
		nutrition = _coerce_nonneg_float(stats.get("nutrition", 10.0), 10.0)
		morale_boost = _coerce_nonneg_float(stats.get("morale", 0.0), 0.0)
	## ~1 food per 10 nutrition; Mint ration brick (18.9) stocks Food +2.
	var food_gain: int = maxi(1, int(round(nutrition / 10.0)))
	item_instances.remove_at(index)
	last_mats_gained = {}
	last_chip_deltas = {}
	last_mats_gained["food"] = food_gain
	add_material("food", food_gain)
	## Presentation survival chips own HUD Food when not prefer_host.
	_apply_material_to_survival_chip("food", food_gain)
	if morale_boost > 0.0:
		bump_morale(morale_boost)
	save()
	var name := str(item.get("name", "Ration"))
	return {
		"ok": true,
		"action": "consume-food",
		"instanceId": id,
		"itemId": str(item.get("itemId", "")),
		"name": name,
		"category": category,
		"foodGained": food_gain,
		"moraleGained": morale_boost,
		"chipDeltas": last_chip_deltas.duplicate(true),
		"line": "Used %s · Food +%s · Close for HUD Food chip" % [name, str(food_gain)],
		"appliedToKernel": false,
	}


## Apply a finished mini-game result into the presentation bag (not the kernel).
static func apply_minigame_result(result: Dictionary) -> void:
	ensure_loaded()
	if result.is_empty():
		return
	## Same finish digest must not double-apply bag rewards / attraction.
	var digest: String = str(result.get("resultDigest", result.get("result_digest", "")))
	if digest != "" and digest == _last_result_digest:
		return
	last_mats_gained = {}
	last_chip_deltas = {}
	ensure_survival_chips()
	var rewards_raw: Variant = result.get("rewards", [])
	var rewards: Array = rewards_raw if rewards_raw is Array else []
	for reward_item in rewards:
		if typeof(reward_item) != TYPE_DICTIONARY:
			continue
		var reward: Dictionary = reward_item
		if str(reward.get("kind", "")) == "infra-damage":
			continue
		var resource: String = str(reward.get("resource", ""))
		var amount: int = _coerce_nonneg_int(reward.get("amount", 0))
		if amount > 0 and MATERIAL_KEYS.has(resource):
			last_mats_gained[resource] = int(last_mats_gained.get(resource, 0)) + amount
			add_material(resource, amount)
			## food/gold → matching chips; scrap/fuel → Power so scavenges move survival HUD.
			_apply_material_to_survival_chip(resource, amount)
	var drops_raw: Variant = result.get("itemDrops", result.get("item_drops", []))
	if drops_raw is Array:
		for drop_item in drops_raw:
			if typeof(drop_item) == TYPE_DICTIONARY:
				add_item_instance(drop_item as Dictionary)
	var game_id: String = str(result.get("gameId", result.get("game_id", "")))
	if game_id == "raid-hold":
		## Raid raises attraction, then scar/morale from hold vs breach.
		bump_attraction(RAID_ATTRACTION_BUMP)
		var score: int = _coerce_nonneg_int(result.get("score", 0))
		apply_raid_outcome(score, score >= 50)
	## Mini-games that stress bunker gear add wear (presentation fire-risk loop).
	record_device_use(game_id)
	bump_streak(_coerce_nonneg_int(result.get("score", 0)) > 0)
	if digest != "":
		_last_result_digest = digest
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
	ensure_room_devices()
	ensure_survival_chips()
	last_chip_deltas = {}
	var device_id := str(room_devices.get("lastIncidentDeviceId", ""))
	for raw in immediate_tags:
		var tag := str(raw)
		match tag:
			"scrap-loss":
				add_material("spare-parts", -1)
				_apply_material_to_survival_chip("spare-parts", -1)
			"scrap-gain":
				add_material("spare-parts", 1)
				_apply_material_to_survival_chip("spare-parts", 1)
			"spare-parts-spend":
				add_material("spare-parts", -1)
				_apply_material_to_survival_chip("spare-parts", -1)
			"extinguisher-spend":
				_consume_extinguisher_item()
			"fire-extinguished":
				extinguish_room_fire(device_id)
			"device-serviced":
				service_room_device(device_id)
			"device-run-hot":
				if device_id != "":
					room_devices = Last100RoomDevices.force_wear(room_devices, device_id, 18.0, built_room_ids)
			"fire-ignored":
				attraction = maxf(0.0, attraction + 0.05)
				morale = clampf(morale - 6.0, 0.0, 100.0)
				flags["flag.room-fire-ignored"] = true
				bump_survival_chip("air", -FIRE_IGNORED_AIR_DRAIN)
				bump_survival_chip("power", -FIRE_IGNORED_POWER_DRAIN)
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
			"gold-spend":
				bump_survival_chip("gold", -1)
			"food-spend":
				bump_survival_chip("food", -1)
			_:
				if tag.begins_with("flag."):
					flags[tag] = true
	if event_id != "":
		flags["seen.%s" % event_id] = true
	save()


## Ages the presentation day + roomDevices. Returns ignited device ids this step.
## opts.consume_chips: false when desktop sidecar owns kernel chip drain.
static func advance_day(days: int = 1, opts: Dictionary = {}) -> Array:
	ensure_loaded()
	var steps: int = maxi(0, days)
	day = maxi(1, day + steps)
	var ignited: Array = []
	if steps > 0:
		if bool(opts.get("consume_chips", true)):
			_apply_presentation_day_consume(steps)
		else:
			last_chip_deltas = {}
		ignited = tick_room_devices(steps)
		if not ignited.is_empty():
			ensure_fire_response_kit()
	save()
	return ignited


## Guarantee extinguisher + spare-parts so Incident extinguish choices are actionable.
static func ensure_fire_response_kit() -> void:
	ensure_loaded()
	var dirty := false
	if int(materials.get("spare-parts", 0)) < 1:
		add_material("spare-parts", 1)
		dirty = true
	if not has_extinguisher_item():
		item_instances.append(Last100RoomDevices.extinguisher_item_stub())
		dirty = true
	if dirty:
		save()


static func ensure_room_devices() -> void:
	ensure_loaded()
	room_devices = Last100RoomDevices.ensure_devices(room_devices, built_room_ids)


static func tick_room_devices(days: int = 1) -> Array:
	ensure_loaded()
	ensure_room_devices()
	var stepped := Last100RoomDevices.tick(room_devices, days, day, built_room_ids)
	room_devices = stepped
	var ignited: Array = stepped.get("ignited", []) if stepped.get("ignited", []) is Array else []
	if not ignited.is_empty():
		flags["flag.room-fire"] = true
		morale = clampf(morale - 3.0, 0.0, 100.0)
		attraction = maxf(0.0, attraction + 0.03)
	return ignited


static func record_device_use(game_id: String) -> Array:
	ensure_loaded()
	ensure_room_devices()
	var stepped := Last100RoomDevices.record_use(room_devices, game_id, built_room_ids)
	room_devices = stepped
	var ignited: Array = stepped.get("ignited", []) if stepped.get("ignited", []) is Array else []
	if not ignited.is_empty():
		flags["flag.room-fire"] = true
		morale = clampf(morale - 2.0, 0.0, 100.0)
	return ignited


static func extinguish_room_fire(device_id: String = "") -> bool:
	ensure_loaded()
	ensure_room_devices()
	var result := Last100RoomDevices.extinguish(room_devices, "", device_id, built_room_ids)
	room_devices = result
	var cleared: Array = result.get("cleared", []) if result.get("cleared", []) is Array else []
	if cleared.is_empty():
		## Clear any burning device when no id was pinned.
		result = Last100RoomDevices.extinguish(room_devices, "", "", built_room_ids)
		room_devices = result
		cleared = result.get("cleared", []) if result.get("cleared", []) is Array else []
	if not cleared.is_empty():
		flags.erase("flag.room-fire")
		morale = clampf(morale + 2.0, 0.0, 100.0)
		return true
	return false


static func service_room_device(device_id: String) -> bool:
	ensure_loaded()
	ensure_room_devices()
	var id := device_id
	if id == "":
		var failing: Array = Last100RoomDevices.list_failing(room_devices)
		if failing.is_empty():
			return false
		id = str((failing[0] as Dictionary).get("id", ""))
	var result := Last100RoomDevices.service(room_devices, id, built_room_ids)
	room_devices = result
	return bool(result.get("ok", false))


static func has_extinguisher_item() -> bool:
	ensure_loaded()
	for row in item_instances:
		if typeof(row) != TYPE_DICTIONARY:
			continue
		if str((row as Dictionary).get("itemId", "")) == EXTINGUISHER_ITEM_ID:
			return true
	return false


static func _consume_extinguisher_item() -> bool:
	for i in range(item_instances.size()):
		var row: Variant = item_instances[i]
		if typeof(row) != TYPE_DICTIONARY:
			continue
		if str((row as Dictionary).get("itemId", "")) == EXTINGUISHER_ITEM_ID:
			item_instances.remove_at(i)
			return true
	return false


static func pending_fire_or_wear_incident() -> Dictionary:
	ensure_loaded()
	ensure_room_devices()
	var incident := Last100RoomDevices.build_fire_incident(room_devices)
	if incident.is_empty():
		return {}
	room_devices["lastIncidentDeviceId"] = str(incident.get("deviceId", ""))
	if str(incident.get("eventId", "")) == "event.room-fire":
		ensure_fire_response_kit()
	return incident


static func burning_room_ids() -> Array:
	ensure_loaded()
	ensure_room_devices()
	var out: Array = []
	for row in Last100RoomDevices.list_burning(room_devices):
		var room_id := str((row as Dictionary).get("roomId", ""))
		if room_id != "" and not out.has(room_id):
			out.append(room_id)
	return out


static func device_status_line() -> String:
	ensure_loaded()
	ensure_room_devices()
	return Last100RoomDevices.status_line(room_devices)


static func has_room_fire() -> bool:
	return not burning_room_ids().is_empty()


static func has_failing_devices() -> bool:
	ensure_loaded()
	ensure_room_devices()
	return not Last100RoomDevices.list_failing(room_devices).is_empty()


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
	var morale_bit := " · morale %s" % str(int(round(morale)))
	var scar_bit := " · scar %s" % str(bunker_scar_level) if bunker_scar_level > 0 else ""
	return "Day %s · %s · attract %.2f%s%s%s" % [str(day), mats_bit, attraction, morale_bit, scar_bit, streak_bit]


static func auto_hint() -> String:
	ensure_loaded()
	ensure_room_devices()
	if not Last100RoomDevices.list_burning(room_devices).is_empty():
		return "Room on fire — open Incident to extinguish."
	if not Last100RoomDevices.list_failing(room_devices).is_empty():
		return "Equipment wearing out — Incident can service it."
	if bunker_scar_level >= 2:
		return "Bunker scarred — Hold the ridge next raid or Skip will hurt worse."
	if attraction >= ATTRACTION_ATTACK_HINT:
		return "Threat rising — try Attack / Hold the ridge."
	if can_afford_storage_bay():
		return "Materials ready — Expand storage bay."
	return ""


## Prefix presentation HUD alerts with run summary + optional hint.
## opts.prefer_host_chips: true when desktop sidecar owns live kernel chips.
static func merge_into_hud(hud: Dictionary, opts: Dictionary = {}) -> Dictionary:
	ensure_loaded()
	var next: Dictionary = hud.duplicate(true)
	var prefer_host: bool = bool(opts.get("prefer_host_chips", false))
	var alerts: Array = []
	var summary := {"text": hud_summary(), "severity": "info"}
	alerts.append(summary)
	ensure_room_devices()
	for fire_alert in Last100RoomDevices.alert_lines(room_devices):
		alerts.append(fire_alert)
	var goals_line := Last100PresentationGoals.active_summary()
	if goals_line != "":
		alerts.append({"text": goals_line, "severity": "info"})
	var hint := auto_hint()
	if hint != "":
		var severity := "caution"
		if not Last100RoomDevices.list_burning(room_devices).is_empty():
			severity = "critical"
		elif attraction >= ATTRACTION_ATTACK_HINT:
			severity = "caution"
		else:
			severity = "info"
		alerts.append({"text": hint, "severity": severity})
	var existing: Variant = next.get("alerts", [])
	if existing is Array:
		alerts.append_array(existing as Array)
	# Preserve host chips. Never replace a missing/corrupt chips value with {} —
	# that would wipe water/power/air when apply_snapshot replaces the HUD.
	var chips: Dictionary = {}
	var had_chips: bool = false
	var chips_raw: Variant = next.get("chips", null)
	if chips_raw is Dictionary:
		chips = (chips_raw as Dictionary).duplicate(true)
		had_chips = true
	elif next.has("chips"):
		next.erase("chips")
	var resources: Dictionary = {}
	var had_resources: bool = false
	var resources_raw: Variant = next.get("resources", null)
	if resources_raw is Dictionary:
		resources = (resources_raw as Dictionary).duplicate(true)
		had_resources = true
	elif next.has("resources"):
		next.erase("resources")
	# Seed presentation survival chips from the host snapshot once, then own them
	# so Advance / loot rewrite numbers instead of reloading the frozen embedded HUD.
	ensure_survival_chips(next if had_chips or had_resources else {})
	if not prefer_host:
		## Lock ownership even when the first host snapshot lacked chips.
		if not survival_chips_seeded:
			survival_chips_seeded = true
		var delta_line := chip_deltas_line()
		if delta_line != "":
			alerts.insert(1, {"text": "chips %s" % delta_line, "severity": "info"})
		var live: Dictionary = get_survival_chips()
		for key in SURVIVAL_CHIP_KEYS:
			var chip_id: String = str(SURVIVAL_CHIP_IDS.get(key, ""))
			var value: int = int(live.get(key, 0))
			chips[chip_id] = value
			if key == "air":
				resources["oxygen"] = value
				resources["air"] = value
			else:
				resources[key] = value
		had_chips = true
		had_resources = true
		if not last_chip_deltas.is_empty():
			next["chipDeltas"] = last_chip_deltas.duplicate(true)
	next["alerts"] = alerts
	if had_chips:
		next["chips"] = chips
	if had_resources:
		next["resources"] = resources
	# Keep expandable bays lit across Expand / Inventory / Incident / Raid returns.
	# Host HUD reapply goes through apply_snapshot — without this, empty host builtRoomIds wipe progress.
	next["builtRoomIds"] = built_room_ids.duplicate(true)
	return next


## --- Presentation survival chip helpers (Android / sidecar-down feel) ---

static func get_survival_chips() -> Dictionary:
	ensure_loaded()
	ensure_survival_chips()
	var out := {}
	for key in SURVIVAL_CHIP_KEYS:
		out[key] = int(survival_chips.get(key, int(DEFAULT_SURVIVAL_CHIPS.get(key, 0))))
	return out


static func ensure_survival_chips(seed_from: Dictionary = {}) -> void:
	ensure_loaded()
	if survival_chips.is_empty():
		survival_chips = DEFAULT_SURVIVAL_CHIPS.duplicate(true)
	if survival_chips_seeded:
		return
	var seeded := _read_chip_seed(seed_from)
	if seeded.is_empty():
		return
	for key in SURVIVAL_CHIP_KEYS:
		if seeded.has(key):
			survival_chips[key] = maxi(0, int(seeded[key]))
	survival_chips_seeded = true


static func bump_survival_chip(chip_key: String, amount: int) -> int:
	ensure_loaded()
	ensure_survival_chips()
	var key := str(chip_key).strip_edges().to_lower()
	if amount == 0 or not SURVIVAL_CHIP_KEYS.has(key):
		return int(survival_chips.get(key, 0))
	var before: int = int(survival_chips.get(key, 0))
	var after: int = maxi(0, before + amount)
	survival_chips[key] = after
	var applied: int = after - before
	if applied != 0:
		last_chip_deltas[key] = int(last_chip_deltas.get(key, 0)) + applied
	return after


static func consume_last_chip_deltas() -> Dictionary:
	ensure_loaded()
	var out: Dictionary = last_chip_deltas.duplicate(true)
	last_chip_deltas = {}
	return out


static func chip_deltas_line() -> String:
	ensure_loaded()
	if last_chip_deltas.is_empty():
		return ""
	var parts: PackedStringArray = PackedStringArray()
	for key in SURVIVAL_CHIP_KEYS:
		if not last_chip_deltas.has(key):
			continue
		var n: int = int(last_chip_deltas[key])
		if n == 0:
			continue
		var signed: String = ("+%s" % str(n)) if n > 0 else str(n)
		parts.append("%s %s" % [key, signed])
	return ", ".join(parts)


static func presentation_mouths() -> int:
	ensure_loaded()
	var mouths: int = crew_roster.size()
	if mouths <= 0:
		mouths = FOUNDING_MIN_SIZE
	return maxi(1, mouths)


static func _apply_presentation_day_consume(days: int) -> void:
	ensure_survival_chips()
	last_chip_deltas = {}
	var mouths: int = presentation_mouths()
	var steps: int = maxi(0, days)
	if steps <= 0:
		return
	bump_survival_chip("food", -(ADVANCE_FOOD_PER_MOUTH * mouths * steps))
	bump_survival_chip("water", -(ADVANCE_WATER_PER_MOUTH * mouths * steps))
	bump_survival_chip("power", -(ADVANCE_POWER_DRAIN * steps))


static func _apply_material_to_survival_chip(resource: String, amount: int) -> void:
	if amount == 0:
		return
	var chip_key := _material_to_survival_chip(resource)
	if chip_key == "":
		return
	bump_survival_chip(chip_key, amount)


static func _material_to_survival_chip(resource: String) -> String:
	match str(resource):
		"food":
			return "food"
		"water":
			return "water"
		"gold":
			return "gold"
		"fuel", "spare-parts", "construction-material":
			## Scrap/fuel/mats feed the Power chip so loot visibly moves survival HUD.
			return "power"
		_:
			return ""


static func _read_chip_seed(seed_from: Dictionary) -> Dictionary:
	if seed_from.is_empty():
		return {}
	var chips_raw: Variant = seed_from.get("chips", seed_from)
	var chips: Dictionary = chips_raw if chips_raw is Dictionary else {}
	var resources_raw: Variant = seed_from.get("resources", {})
	var resources: Dictionary = resources_raw if resources_raw is Dictionary else {}
	var out := {}
	for key in SURVIVAL_CHIP_KEYS:
		var chip_id: String = str(SURVIVAL_CHIP_IDS.get(key, ""))
		var value: Variant = null
		if chips.has(chip_id):
			value = chips[chip_id]
		elif resources.has(key):
			value = resources[key]
		elif key == "air" and resources.has("oxygen"):
			value = resources["oxygen"]
		if value == null:
			continue
		out[key] = _coerce_nonneg_int(value)
	return out


## Presentation Bewohner tone tables (procedural Color only — CC0 / project-original).
const SKIN_TONES := [
	Color(0.96, 0.86, 0.76),
	Color(0.90, 0.76, 0.62),
	Color(0.78, 0.62, 0.48),
	Color(0.66, 0.50, 0.36),
	Color(0.52, 0.38, 0.26),
	Color(0.40, 0.28, 0.18),
	Color(0.30, 0.20, 0.14),
	Color(0.20, 0.14, 0.10),
]
const HAIR_TONES := [
	Color(0.08, 0.07, 0.06),
	Color(0.22, 0.14, 0.08),
	Color(0.45, 0.28, 0.12),
	Color(0.70, 0.52, 0.22),
	Color(0.78, 0.35, 0.12),
	Color(0.55, 0.55, 0.58),
	Color(0.88, 0.86, 0.82),
	Color(0.12, 0.22, 0.38),
]
const EYE_TONES := [
	Color(0.22, 0.14, 0.08),
	Color(0.35, 0.22, 0.10),
	Color(0.25, 0.40, 0.22),
	Color(0.18, 0.36, 0.55),
	Color(0.45, 0.55, 0.62),
	Color(0.55, 0.35, 0.18),
	Color(0.12, 0.12, 0.12),
	Color(0.62, 0.48, 0.28),
]
const ROLE_TAGS := ["scavenge", "repair", "grow", "guard", "care"]
const ARCHETYPES := ["generalist", "expert"]
## Mirrors content/founding-crew.json (presentation copy — not JS rules).
const FOUNDING_BUDGET := 100
const FOUNDING_MIN_SIZE := 4
const GENERALIST_COST := 8
const EXPERT_COST := 25
const ARCHETYPE_COST := {
	"generalist": 8,
	"expert": 25,
}


static func get_crew_roster() -> Array:
	ensure_loaded()
	return crew_roster.duplicate(true)


static func founding_accept_payload(fallback_template: String = "crew.shape.mixed") -> Dictionary:
	## Sidecar Accept crew body: sealed residents when roster exists, else template only.
	ensure_loaded()
	var template := fallback_template.strip_edges()
	if template == "":
		template = "crew.shape.mixed"
	if crew_roster.is_empty():
		return {"templateId": template}
	var residents: Array = []
	var experts := 0
	var generalists := 0
	for row in crew_roster:
		if not (row is Dictionary):
			continue
		var person: Dictionary = row as Dictionary
		var arch := str(person.get("archetype", "generalist")).strip_edges().to_lower()
		if arch != "expert":
			arch = "generalist"
			generalists += 1
		else:
			experts += 1
		residents.append({
			"id": str(person.get("id", "")),
			"displayName": str(person.get("displayName", "Bewohner")),
			"archetype": arch,
			"roleTag": str(person.get("roleTag", "scavenge")),
			"skinTone": int(person.get("skinTone", 2)),
			"hairTone": int(person.get("hairTone", 1)),
			"eyeTone": int(person.get("eyeTone", 3)),
			"creationPointCost": archetype_cost(arch),
		})
	if residents.is_empty():
		return {"templateId": template}
	if experts == 0 and generalists >= FOUNDING_MIN_SIZE and generalists <= 6:
		template = "crew.shape.scavenger"
	elif experts >= 1 and generalists >= 1:
		template = "crew.shape.mixed"
	return {
		"templateId": template,
		"residents": residents,
	}


static func set_crew_roster(roster: Array) -> void:
	## Replace the full presentation founding roster. Never writes the kernel.
	ensure_loaded()
	crew_roster = []
	for row in roster:
		if typeof(row) != TYPE_DICTIONARY:
			continue
		var person := _normalize_bewohner(row as Dictionary)
		if str(person.get("id", "")) == "":
			person["id"] = "bewohner.%s" % str(crew_roster.size() + 1)
		crew_roster.append(person)
	save()


static func founding_spent() -> int:
	ensure_loaded()
	var spent := 0
	for row in crew_roster:
		if row is Dictionary:
			spent += archetype_cost(str((row as Dictionary).get("archetype", "generalist")))
	return spent


static func founding_remaining() -> int:
	return maxi(0, FOUNDING_BUDGET - founding_spent())


static func archetype_cost(archetype: String) -> int:
	var key := archetype.strip_edges().to_lower()
	if ARCHETYPE_COST.has(key):
		return int(ARCHETYPE_COST[key])
	return GENERALIST_COST


static func upsert_bewohner(raw: Dictionary) -> Dictionary:
	## Save or replace one presentation inhabitant look. Never writes the kernel.
	ensure_loaded()
	var person := _normalize_bewohner(raw)
	var id := str(person.get("id", ""))
	if id == "":
		id = "bewohner.%s" % str(crew_roster.size() + 1)
		person["id"] = id
	var replaced := false
	for i in range(crew_roster.size()):
		var row: Variant = crew_roster[i]
		if row is Dictionary and str((row as Dictionary).get("id", "")) == id:
			crew_roster[i] = person
			replaced = true
			break
	if not replaced:
		crew_roster.append(person)
	save()
	return person.duplicate(true)


static func remove_bewohner(id: String) -> bool:
	ensure_loaded()
	var target := str(id).strip_edges()
	if target == "":
		return false
	for i in range(crew_roster.size()):
		var row: Variant = crew_roster[i]
		if row is Dictionary and str((row as Dictionary).get("id", "")) == target:
			crew_roster.remove_at(i)
			save()
			return true
	return false


static func ensure_starter_bewohner() -> Dictionary:
	## Prefer an existing roster member; otherwise seed a cheap generalist.
	ensure_loaded()
	if not crew_roster.is_empty():
		return (crew_roster[0] as Dictionary).duplicate(true)
	return upsert_bewohner({
		"id": "bewohner.1",
		"displayName": "Ash",
		"archetype": "generalist",
		"roleTag": "scavenge",
		"skinTone": 2,
		"hairTone": 1,
		"eyeTone": 3,
		"creationPointCost": GENERALIST_COST,
	})


static func skin_tone_color(index: int) -> Color:
	return _tone_at(SKIN_TONES, index)


static func hair_tone_color(index: int) -> Color:
	return _tone_at(HAIR_TONES, index)


static func eye_tone_color(index: int) -> Color:
	return _tone_at(EYE_TONES, index)


static func _tone_at(table: Array, index: int) -> Color:
	if table.is_empty():
		return Color.WHITE
	var i: int = clampi(index, 0, table.size() - 1)
	return table[i] as Color


static func _normalize_bewohner(raw: Dictionary) -> Dictionary:
	var archetype := str(raw.get("archetype", "generalist")).strip_edges().to_lower()
	if not ARCHETYPES.has(archetype):
		archetype = "generalist"
	var role := str(raw.get("roleTag", raw.get("role_tag", "scavenge"))).strip_edges().to_lower()
	if not ROLE_TAGS.has(role):
		role = "scavenge"
	var name := str(raw.get("displayName", raw.get("display_name", "Bewohner"))).strip_edges()
	if name == "":
		name = "Bewohner"
	return {
		"id": str(raw.get("id", "")).strip_edges(),
		"displayName": name,
		"archetype": archetype,
		"roleTag": role,
		"skinTone": clampi(_coerce_nonneg_int(raw.get("skinTone", raw.get("skin_tone", 2)), 2), 0, SKIN_TONES.size() - 1),
		"hairTone": clampi(_coerce_nonneg_int(raw.get("hairTone", raw.get("hair_tone", 1)), 1), 0, HAIR_TONES.size() - 1),
		"eyeTone": clampi(_coerce_nonneg_int(raw.get("eyeTone", raw.get("eye_tone", 3)), 3), 0, EYE_TONES.size() - 1),
		"creationPointCost": archetype_cost(archetype),
		"appliedToKernel": false,
	}


static func _empty_materials() -> Dictionary:
	var bag := {}
	for key in MATERIAL_KEYS:
		bag[key] = 0
	return bag


static func _apply_payload(data: Dictionary) -> void:
	## Tolerant load: missing keys keep defaults; floats/strings coerce safely.
	materials = _empty_materials()
	var mats_raw: Variant = data.get("materials", {})
	if mats_raw is Dictionary:
		for key in MATERIAL_KEYS:
			materials[key] = _coerce_nonneg_int((mats_raw as Dictionary).get(key, 0))
	item_instances = []
	## Accept camelCase (JSON) and snake_case aliases.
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
	var devices_raw: Variant = data.get("roomDevices", data.get("room_devices", {}))
	if devices_raw is Dictionary:
		room_devices = Last100RoomDevices.ensure_devices(devices_raw as Dictionary, built_room_ids)
	else:
		room_devices = Last100RoomDevices.create_state(built_room_ids)
	crew_roster = []
	var roster_raw: Variant = data.get("crewRoster", data.get("crew_roster", []))
	if roster_raw is Array:
		for row in roster_raw:
			if typeof(row) == TYPE_DICTIONARY:
				var person := _normalize_bewohner(row as Dictionary)
				if str(person.get("id", "")) != "":
					crew_roster.append(person)
	attraction = maxf(0.0, _coerce_nonneg_float(data.get("attraction", 0.0)))
	morale = clampf(_coerce_nonneg_float(data.get("morale", 50.0), 50.0), 0.0, 100.0)
	day = maxi(1, _coerce_nonneg_int(data.get("day", 1), 1))
	bunker_scar_level = clampi(
		_coerce_nonneg_int(data.get("bunkerScarLevel", data.get("bunker_scar_level", 0))),
		0,
		SCAR_MAX
	)
	var flags_raw: Variant = data.get("flags", {})
	flags = (flags_raw as Dictionary).duplicate(true) if flags_raw is Dictionary else {}
	streak = _coerce_nonneg_int(data.get("streak", 0))
	best_streak = maxi(streak, _coerce_nonneg_int(data.get("bestStreak", data.get("best_streak", 0))))
	goals_rotation = _coerce_nonneg_int(data.get("goalsRotation", data.get("goals_rotation", 0)))
	goals_completed = {}
	var goals_raw: Variant = data.get("goalsCompleted", data.get("goals_completed", {}))
	if goals_raw is Dictionary:
		goals_completed = (goals_raw as Dictionary).duplicate(true)
	survival_chips = DEFAULT_SURVIVAL_CHIPS.duplicate(true)
	survival_chips_seeded = bool(data.get("survivalChipsSeeded", data.get("survival_chips_seeded", false)))
	last_chip_deltas = {}
	var survival_raw: Variant = data.get("survivalChips", data.get("survival_chips", {}))
	if survival_raw is Dictionary and not (survival_raw as Dictionary).is_empty():
		for key in SURVIVAL_CHIP_KEYS:
			survival_chips[key] = _coerce_nonneg_int(
				(survival_raw as Dictionary).get(key, DEFAULT_SURVIVAL_CHIPS.get(key, 0))
			)
		survival_chips_seeded = true


static func _material_total() -> int:
	var total := 0
	for key in MATERIAL_KEYS:
		total += _coerce_nonneg_int(materials.get(key, 0))
	return total


static func _as_int(value: Variant) -> int:
	return _coerce_nonneg_int(value)


static func _coerce_nonneg_int(value: Variant, fallback: int = 0) -> int:
	if value == null:
		return maxi(0, fallback)
	match typeof(value):
		TYPE_INT:
			return maxi(0, value as int)
		TYPE_FLOAT:
			return maxi(0, int(value))
		TYPE_STRING:
			var text := str(value).strip_edges()
			if text.is_valid_int():
				return maxi(0, int(text))
			if text.is_valid_float():
				return maxi(0, int(float(text)))
			return maxi(0, fallback)
		_:
			return maxi(0, fallback)


static func _coerce_nonneg_float(value: Variant, fallback: float = 0.0) -> float:
	if value == null:
		return maxf(0.0, fallback)
	match typeof(value):
		TYPE_INT, TYPE_FLOAT:
			return maxf(0.0, float(value))
		TYPE_STRING:
			var text := str(value).strip_edges()
			if text.is_valid_float():
				return maxf(0.0, float(text))
			return maxf(0.0, fallback)
		_:
			return maxf(0.0, fallback)


static func _normalize_item_instance(drop: Dictionary) -> Dictionary:
	## Keep conditioned loot fields for the inventory panel (sprite path, stats, border tier).
	## Accept itemId / id and conditionId aliases from either casing convention.
	var item_id := str(drop.get("itemId", drop.get("item_id", drop.get("id", ""))))
	var condition_id := str(drop.get("conditionId", drop.get("condition_id", "good")))
	var sprite_raw: Variant = drop.get("sprite", "")
	var sprite: String = ""
	var sprite_base := str(drop.get("spriteBase", drop.get("sprite_base", "")))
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
		"conditionLabel": str(drop.get("conditionLabel", drop.get("condition_label", condition_id))),
		"name": str(drop.get("name", item_id)),
		"category": str(drop.get("category", "")),
		"sprite": sprite,
		"spriteBase": sprite_base,
		"tradeValue": _coerce_nonneg_int(drop.get("tradeValue", drop.get("trade_value", 0))),
		"stats": {},
		"tags": [],
		"appliedToKernel": false,
	}
	if drop.has("instanceId") or drop.has("instance_id"):
		instance["instanceId"] = str(drop.get("instanceId", drop.get("instance_id", "")))
	else:
		instance["instanceId"] = "%s:%s" % [item_id, condition_id]
	var stats_raw: Variant = drop.get("stats", {})
	if stats_raw is Dictionary:
		instance["stats"] = (stats_raw as Dictionary).duplicate(true)
	var tags_raw: Variant = drop.get("tags", [])
	if tags_raw is Array:
		instance["tags"] = (tags_raw as Array).duplicate()
	if drop.has("grantsResource") or drop.has("grants_resource"):
		instance["grantsResource"] = drop.get("grantsResource", drop.get("grants_resource"))
	if drop.has("breakChance") or drop.has("break_chance"):
		instance["breakChance"] = _coerce_nonneg_float(drop.get("breakChance", drop.get("break_chance", 0.0)))
	return instance


static func _sample_item_rolls() -> Array:
	## Conditioned stubs spanning poor / good / top / ultrarare + fire extinguisher for the inventory demo.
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
		Last100RoomDevices.extinguisher_item_stub(),
	]
