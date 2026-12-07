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
const FLOOR_EXPANSION_FLAG := "floor-expansion-v1"
const FLOOR_EXPANSION_COST := {"metal": 2, "wood": 2, "construction-material": 4}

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
static var crew_leader_id: String = ""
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
static var crisis_days: int = 0
static var run_outcome: String = ""
static var run_outcome_reason: String = ""
static var endless_mode: bool = false
## Durable Android-v2 Scavenge receipts, keyed by an explicitly allocated run ID.
static var scavenge_runs: Dictionary = {}
## Separate Android Ruin receipts; legacy saves have no journal.
static var ruin_runs: Dictionary = {}
## Durable Android Cache receipts; absent in legacy saves.
static var cache_runs: Dictionary = {}
## Durable offline Raid receipts, absent in legacy saves.
static var raid_runs: Dictionary = {}
## Durable offline Power Balance receipts; absent in legacy saves.
static var power_runs: Dictionary = {}
## Durable offline Convoy Run receipts and garage progression; absent in legacy saves.
static var convoy_runs: Dictionary = {}
static var convoy_unlocked_vehicles: Array = ["buggy-mk1"]
static var convoy_selected_vehicle: String = "buggy-mk1"
static var convoy_clean_runs: int = 0
static var _scavenge_staging: bool = false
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
static var _loaded: bool = false
## Session-only: desktop Inventory overlaid materials from sidecar snapshot.materials.
static var kernel_materials_synced: bool = false
## Fire extinguisher loot id (also Last100RoomDevices.EXTINGUISHER_ITEM_ID).
const EXTINGUISHER_ITEM_ID := "item.tool.fire-extinguisher"
const WORKSHOP_ROOM_ID := "room.workshop"
const EXTINGUISHER_COST := {"metal": 1, "construction-material": 1}
const RELAY_BOOST_COST := {"electronics": 1, "metal": 1}
const RELAY_BOOST_POWER := 10
const RELAY_BOOST_MORALE := 6.0
const VICTORY_TARGET_DAY := 30
const CRISIS_LIMIT_DAYS := 3
const OFFLINE_STARTER_ITEMS_FLAG := "starter-inventory-issued"
const FOUNDING_POLICY_FLAG := "founding-policy-v1"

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
	var is_new := not FileAccess.file_exists(SAVE_PATH)
	if not load_from_disk():
		reset()
		if is_new:
			flags[FOUNDING_POLICY_FLAG] = {"status": "pending"}
	_loaded = true


static func ensure_sample_inventory(once: bool = false) -> bool:
	ensure_loaded()
	if _scavenge_staging:
		return false
	if once and flags.has(OFFLINE_STARTER_ITEMS_FLAG):
		return true
	if not once and not item_instances.is_empty():
		return true
	var before_items := item_instances.duplicate(true)
	var before_flags := flags.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_seeded := survival_chips_seeded
	if once:
		flags[OFFLINE_STARTER_ITEMS_FLAG] = true
	if item_instances.is_empty():
		if once:
			# An explicit, modest Android starter kit; the extinguisher is earned.
			for item in _sample_item_rolls():
				if str(item.get("itemId", "")) in ["item.food.ration-brick", "item.tool.ratchet-set"]:
					item_instances.append(item.duplicate(true))
		else:
			item_instances = _sample_item_rolls()
	if not save():
		item_instances = before_items
		flags = before_flags
		survival_chips = before_chips
		survival_chips_seeded = before_seeded
		return false
	return true


static func reset() -> void:
	materials = _empty_materials()
	item_instances = []
	built_room_ids = []
	room_devices = Last100RoomDevices.create_state([])
	crew_roster = []
	crew_leader_id = ""
	attraction = 0.0
	morale = 50.0
	day = 1
	flags = {}
	streak = 0
	best_streak = 0
	goals_rotation = 0
	goals_completed = {}
	crisis_days = 0
	run_outcome = ""
	run_outcome_reason = ""
	endless_mode = false
	scavenge_runs = {}
	ruin_runs = {}
	cache_runs = {}
	raid_runs = {}
	power_runs = {}
	convoy_runs = {}
	convoy_unlocked_vehicles = ["buggy-mk1"]
	convoy_selected_vehicle = "buggy-mk1"
	convoy_clean_runs = 0
	_scavenge_staging = false
	bunker_scar_level = 0
	last_mats_gained = {}
	pending_bay_fanfare_id = ""
	pending_attack_toast = ""
	pending_attack_scar_focus = false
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
	sync_room_upgrades_from_host(snapshot, false)
	save()
	return true


## Mirror authoritative desktop sidecar room upgrade levels (all 11 rooms) so
## 3D transparent upgrade overlays and Expand previews match the live kernel.
static func sync_room_upgrades_from_host(snapshot: Dictionary, persist: bool = true) -> bool:
	ensure_loaded()
	if snapshot.is_empty():
		return false
	var raw_upgrades: Variant = snapshot.get("roomUpgrades", null)
	if not (raw_upgrades is Dictionary):
		return false
	var by_room: Variant = (raw_upgrades as Dictionary).get("byRoomId", null)
	if not (by_room is Dictionary) or (by_room as Dictionary).is_empty():
		return false
	var map: Dictionary = by_room as Dictionary
	var supply_next: Dictionary = {}
	for room_id in SUPPLY_ROOMS:
		var entry: Variant = map.get(room_id, null)
		if entry is Dictionary:
			supply_next[room_id] = clampi(_coerce_nonneg_int((entry as Dictionary).get("level", 0)), 0, 3)
	flags[SUPPLY_UPGRADE_FLAG] = supply_next
	var support_next: Dictionary = {}
	for room_id in SUPPORT_ROOMS:
		var entry: Variant = map.get(room_id, null)
		if entry is Dictionary:
			support_next[room_id] = clampi(_coerce_nonneg_int((entry as Dictionary).get("level", 0)), 0, 3)
	flags[SUPPORT_UPGRADE_FLAG] = support_next
	var dorm_entry: Variant = map.get("room.dormitory", null)
	if dorm_entry is Dictionary:
		var dorm_level := clampi(_coerce_nonneg_int((dorm_entry as Dictionary).get("level", 0)), 0, 3)
		var existing := dormitory_state()
		var beds: Array = existing.get("beds", []).duplicate()
		var capacity: int = DORMITORY_CAPACITIES[dorm_level]
		while beds.size() < capacity:
			beds.append("")
		if beds.size() > capacity:
			beds = beds.slice(0, capacity)
		flags[DORMITORY_FLAG] = {"upgraded": dorm_level > 0, "level": dorm_level, "beds": beds}
	if persist:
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
	if _scavenge_staging:
		return true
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
		"crewLeaderId": crew_leader_id,
		"attraction": attraction,
		"morale": morale,
		"day": day,
		"flags": flags.duplicate(true),
		"streak": streak,
		"bestStreak": best_streak,
		"goalsRotation": goals_rotation,
		"goalsCompleted": goals_completed.duplicate(true),
		"scavengeRuns": scavenge_runs.duplicate(true),
		"ruinRuns": ruin_runs.duplicate(true),
		"cacheRuns": cache_runs.duplicate(true),
		"raidRuns": raid_runs.duplicate(true),
		"powerRuns": power_runs.duplicate(true),
		"convoyRuns": convoy_runs.duplicate(true),
		"convoyUnlockedVehicles": convoy_unlocked_vehicles.duplicate(true),
		"convoySelectedVehicle": convoy_selected_vehicle,
		"convoyCleanRuns": convoy_clean_runs,
		"bunkerScarLevel": bunker_scar_level,
		"crisisDays": crisis_days,
		"runOutcome": run_outcome,
		"runOutcomeReason": run_outcome_reason,
		"endlessMode": endless_mode,
		"survivalChips": get_survival_chips(),
		"survivalChipsSeeded": survival_chips_seeded,
	}
	var temp_path := SAVE_PATH + ".tmp"
	var file := FileAccess.open(temp_path, FileAccess.WRITE)
	if file == null:
		return false
	var written: bool = file.store_string(JSON.stringify(payload))
	file.flush()
	var write_error := file.get_error()
	file.close()
	if written and write_error == OK and DirAccess.rename_absolute(temp_path, SAVE_PATH) == OK:
		return true
	DirAccess.remove_absolute(temp_path)
	return false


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
static func apply_attack_skip(save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	var before := {"materials": materials.duplicate(true), "chips": survival_chips.duplicate(true),
		"seeded": survival_chips_seeded, "deltas": last_chip_deltas.duplicate(true),
		"attraction": attraction, "morale": morale, "scar": bunker_scar_level,
		"flags": flags.duplicate(true), "toast": pending_attack_toast, "focus": pending_attack_scar_focus}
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
	if not _scavenge_commit_save(save_override):
		materials = before.materials
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_chip_deltas = before.deltas
		attraction = before.attraction
		morale = before.morale
		bunker_scar_level = before.scar
		flags = before.flags
		pending_attack_toast = before.toast
		pending_attack_scar_focus = before.focus
		return {"ok": false, "reason": "save failed"}
	return {
		"ok": true,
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
	if not held and bunker_scar_level >= SCAR_MAX and morale <= 15.0:
		run_outcome = "game_over"
		run_outcome_reason = "Raiders breached the battered shelter and broke crew morale."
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


static func floor_unlocked() -> bool:
	ensure_loaded()
	var value: Variant = flags.get(FLOOR_EXPANSION_FLAG)
	return value is Dictionary and value.size() == 1 and value.get("unlocked") is bool and value.get("unlocked") == true


static func try_unlock_floor() -> bool:
	# The desktop host owns its own economy; this is a local offline transaction.
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging or flags.has(FLOOR_EXPANSION_FLAG) or not can_afford(FLOOR_EXPANSION_COST):
		return false
	var before_materials := materials.duplicate(true)
	var before_flags := flags.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_seeded := survival_chips_seeded
	for resource in FLOOR_EXPANSION_COST:
		materials[resource] = int(materials.get(resource, 0)) - int(FLOOR_EXPANSION_COST[resource])
	flags[FLOOR_EXPANSION_FLAG] = {"unlocked": true}
	if not save():
		materials = before_materials
		flags = before_flags
		survival_chips = before_chips
		survival_chips_seeded = before_seeded
		return false
	return true


static func try_build_room(room_id: String, cost: Dictionary) -> bool:
	ensure_loaded()
	var id := str(room_id).strip_edges()
	if kernel_materials_synced or _scavenge_staging or id == "" or has_built_room(id) or not can_afford(cost):
		return false
	var before_materials := materials.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_seeded := survival_chips_seeded
	var before_deltas := last_chip_deltas.duplicate(true)
	var before_devices := room_devices.duplicate(true)
	var before_attraction := attraction
	last_chip_deltas = {}
	spend_materials(cost)
	## New bay online — small Power bump so Expand always moves a survival chip.
	bump_survival_chip("power", 1)
	built_room_ids.append(id)
	ensure_room_devices()
	bump_attraction(BUILD_ATTRACTION_BUMP)
	if not save():
		materials = before_materials
		survival_chips = before_chips
		survival_chips_seeded = before_seeded
		last_chip_deltas = before_deltas
		room_devices = before_devices
		attraction = before_attraction
		built_room_ids.pop_back()
		return false
	note_bay_fanfare(id)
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


static func extinguisher_craft_block_reason() -> String:
	return _extinguisher_craft_block_reason(OS.has_feature("android"))


static func _workshop_base_block_reason(android_wear: bool) -> String:
	ensure_loaded()
	if kernel_materials_synced:
		return "Workshop crafting is available in the offline bunker."
	if not has_built_room(WORKSHOP_ROOM_ID):
		return "Build the Workshop under Expand."
	if android_wear and bool(room_devices.get("devices", {}).get("device.workshop-bench", {}).get("onFire", false)):
		return "The workshop bench is on fire. Open Incident before crafting."
	return ""


static func _extinguisher_craft_block_reason(android_wear: bool) -> String:
	var base_reason := _workshop_base_block_reason(android_wear)
	if base_reason != "":
		return base_reason
	if has_extinguisher_item():
		return "An extinguisher is already ready in your inventory."
	if not can_afford(EXTINGUISHER_COST):
		return "Collect metal and construction material in Ruin Crawl."
	return ""


static func _relay_boost_block_reason(android_wear: bool) -> String:
	var base_reason := _workshop_base_block_reason(android_wear)
	if base_reason != "":
		return base_reason
	if not can_afford(RELAY_BOOST_COST):
		return "Need 1 electronics and 1 metal to craft a relay boost."
	return ""


static func craft_fire_extinguisher() -> Dictionary:
	return _craft_fire_extinguisher(OS.has_feature("android"))


static func craft_relay_boost() -> Dictionary:
	return _craft_relay_boost(OS.has_feature("android"))


static func _craft_relay_boost(android_wear: bool) -> Dictionary:
	if _scavenge_staging:
		return {"ok": false, "reason": "Finish the current expedition before crafting."}
	var reason := _relay_boost_block_reason(android_wear)
	if reason != "":
		return {"ok": false, "reason": reason}
	var before := {
		"materials": materials.duplicate(true), "chips": survival_chips.duplicate(true),
		"seeded": survival_chips_seeded, "deltas": last_chip_deltas.duplicate(true),
		"devices": room_devices.duplicate(true), "flags": flags.duplicate(true), "morale": morale,
	}
	if not spend_materials(RELAY_BOOST_COST):
		return {"ok": false, "reason": "Not enough materials."}
	ensure_survival_chips()
	bump_survival_chip("power", RELAY_BOOST_POWER)
	bump_morale(RELAY_BOOST_MORALE)
	if android_wear:
		room_devices = Last100RoomDevices.record_workshop_craft(room_devices, day, built_room_ids)
		if not room_devices.get("ignited", []).is_empty():
			flags["flag.room-fire"] = true
			morale = clampf(morale - 2.0, 0.0, 100.0)
	if not save():
		materials = before.materials
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_chip_deltas = before.deltas
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		return {"ok": false, "reason": "The save could not be written. Try again."}
	return {"ok": true, "powerAdded": RELAY_BOOST_POWER, "moraleAdded": RELAY_BOOST_MORALE}


static func _craft_fire_extinguisher(android_wear: bool) -> Dictionary:
	if _scavenge_staging:
		return {"ok": false, "reason": "Finish the current expedition before crafting."}
	var reason := _extinguisher_craft_block_reason(android_wear)
	if reason != "":
		return {"ok": false, "reason": reason}
	var previous_materials := materials.duplicate(true)
	var previous_items := item_instances.duplicate(true)
	var previous_chips := survival_chips.duplicate(true)
	var previous_seeded := survival_chips_seeded
	var previous_deltas := last_chip_deltas.duplicate(true)
	var previous_devices := room_devices.duplicate(true)
	var previous_flags := flags.duplicate(true)
	var previous_morale := morale
	if not spend_materials(EXTINGUISHER_COST):
		return {"ok": false, "reason": "Not enough materials."}
	add_item_instance(Last100RoomDevices.extinguisher_item_stub())
	if android_wear:
		room_devices = Last100RoomDevices.record_workshop_craft(room_devices, day, built_room_ids)
		if not room_devices.get("ignited", []).is_empty():
			flags["flag.room-fire"] = true
			morale = clampf(morale - 2.0, 0.0, 100.0)
	if not save():
		item_instances = previous_items
		materials = previous_materials
		survival_chips = previous_chips
		survival_chips_seeded = previous_seeded
		last_chip_deltas = previous_deltas
		room_devices = previous_devices
		flags = previous_flags
		morale = previous_morale
		return {"ok": false, "reason": "The save could not be written. Try again."}
	return {"ok": true}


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


## A new explicit expedition reserves a durable ID before play. The optional
## callback is solely a save-failure seam for tests; production omits it.
static func begin_scavenge_run(run_id: String, seed: String, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if run_id.strip_edges() == "" or run_id.length() > 128 or seed.strip_edges() == "":
		return {"ok": false, "reason": "invalid run identity"}
	if scavenge_runs.has(run_id):
		var existing: Variant = scavenge_runs[run_id]
		if not existing is Dictionary or str(existing.get("seed", "")) != seed or int(existing.get("rulesVersion", 0)) != 2:
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": (existing as Dictionary).duplicate(true)}
	var before := scavenge_runs.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_chips_seeded := survival_chips_seeded
	scavenge_runs[run_id] = {"runId": run_id, "status": "open", "seed": seed, "rulesVersion": 2, "inputs": []}
	if not _scavenge_commit_save(save_override):
		scavenge_runs = before
		survival_chips = before_chips
		survival_chips_seeded = before_chips_seeded
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": (scavenge_runs[run_id] as Dictionary).duplicate(true)}


static func get_scavenge_receipt(run_id: String) -> Dictionary:
	ensure_loaded()
	var row: Variant = scavenge_runs.get(run_id, {})
	return (row as Dictionary).duplicate(true) if row is Dictionary else {}


## Only journaled expeditions support resume. Older OPEN entries had no
## input journal and cannot safely be reconstructed or paid retroactively.
static func find_open_scavenge_run() -> Dictionary:
	ensure_loaded()
	var ids: Array = scavenge_runs.keys()
	ids.sort()
	for run_id in ids:
		var entry: Variant = scavenge_runs[run_id]
		if entry is Dictionary and str(entry.get("status", "")) == "open" and entry.has("inputs"):
			return (entry as Dictionary).duplicate(true)
	return {}


## Replay only explicitly stored inputs; JSON numbers must be restored to ints.
static func _replay_open_scavenge(entry: Dictionary) -> Dictionary:
	if str(entry.get("status", "")) != "open" or int(entry.get("rulesVersion", 0)) != 2 or not entry.get("inputs", null) is Array:
		return {"ok": false, "reason": "invalid open run"}
	var seed := str(entry.get("seed", ""))
	if seed.strip_edges() == "":
		return {"ok": false, "reason": "invalid seed"}
	var rules := preload("res://scripts/scavenge_sweep_rules_v2.gd")
	var state: Dictionary = rules.create_game(seed)
	var inputs: Array = entry["inputs"]
	if inputs.size() > int(state.get("timeLimit", 8)):
		return {"ok": false, "reason": "invalid inputs"}
	for raw in inputs:
		if not raw is Dictionary:
			return {"ok": false, "reason": "invalid input"}
		var input: Dictionary = (raw as Dictionary).duplicate(true)
		for key in ["step", "lane"]:
			if input.has(key) and typeof(input[key]) == TYPE_FLOAT:
				var number: float = input[key]
				if is_finite(number) and number == floor(number):
					input[key] = int(number)
		var old_step := int(state.get("step", 0))
		state = rules.apply_input(state, input)
		if int(state.get("step", 0)) != old_step + 1:
			return {"ok": false, "reason": "invalid input"}
	return {"ok": true, "state": state}


static func resume_scavenge_run(run_id: String) -> Dictionary:
	var entry := get_scavenge_receipt(run_id)
	if str(entry.get("runId", "")) != run_id:
		return {"ok": false, "reason": "unknown run"}
	var replay := _replay_open_scavenge(entry)
	if not bool(replay.get("ok", false)):
		return replay
	return {"ok": true, "state": replay["state"], "receipt": entry}


## Persist the accepted action before the caller updates the displayed state.
static func append_scavenge_input(run_id: String, input: Dictionary, save_override: Callable = Callable()) -> Dictionary:
	var resumed := resume_scavenge_run(run_id)
	if not bool(resumed.get("ok", false)):
		return resumed
	var rules := preload("res://scripts/scavenge_sweep_rules_v2.gd")
	var state: Dictionary = resumed["state"]
	var old_step := int(state.get("step", 0))
	if old_step >= int(state.get("timeLimit", 8)):
		return {"ok": false, "reason": "run complete"}
	var next: Dictionary = rules.apply_input(state, input)
	if int(next.get("step", 0)) != old_step + 1:
		return {"ok": false, "reason": "invalid input"}
	var before := scavenge_runs.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_chips_seeded := survival_chips_seeded
	var entry: Dictionary = scavenge_runs[run_id]
	entry["inputs"] = (next["inputs"] as Array).duplicate(true)
	scavenge_runs[run_id] = entry
	if not _scavenge_commit_save(save_override):
		scavenge_runs = before
		survival_chips = before_chips
		survival_chips_seeded = before_chips_seeded
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "state": next, "receipt": entry.duplicate(true)}


static func cancel_scavenge_run(run_id: String, save_override: Callable = Callable()) -> Dictionary:
	var entry := get_scavenge_receipt(run_id)
	if str(entry.get("runId", "")) != run_id or str(entry.get("status", "")) != "open" or not entry.has("inputs"):
		return {"ok": false, "reason": "not an open run"}
	var before := scavenge_runs.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_chips_seeded := survival_chips_seeded
	entry["status"] = "cancelled"
	scavenge_runs[run_id] = entry
	if not _scavenge_commit_save(save_override):
		scavenge_runs = before
		survival_chips = before_chips
		survival_chips_seeded = before_chips_seeded
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "receipt": entry.duplicate(true)}


static func _scavenge_commit_save(save_override: Callable) -> bool:
	return bool(save_override.call()) if save_override.is_valid() else save()


static func _scavenge_inputs_key(raw: Variant) -> String:
	if not raw is Array:
		return ""
	var normalized: Array = []
	for row in raw:
		if not row is Dictionary:
			return ""
		var copy: Dictionary = (row as Dictionary).duplicate(true)
		for key in ["step", "lane"]:
			if copy.has(key) and typeof(copy[key]) == TYPE_FLOAT:
				var number: float = copy[key]
				if is_finite(number) and number == floor(number):
					copy[key] = int(number)
		normalized.append(copy)
	return JSON.stringify(normalized)


static func _scavenge_rewards_key(raw: Variant) -> String:
	if not raw is Array:
		return ""
	var normalized: Array = []
	for row in raw:
		if not row is Dictionary:
			return ""
		var copy: Dictionary = (row as Dictionary).duplicate(true)
		if copy.has("amount") and typeof(copy["amount"]) == TYPE_FLOAT:
			var amount: float = copy["amount"]
			if is_finite(amount) and amount == floor(amount):
				copy["amount"] = int(amount)
		normalized.append(copy)
	return JSON.stringify(normalized)


## Verify replay before committing effects and terminal receipt together.
static func commit_scavenge_run(run_id: String, result: Dictionary, inputs: Array, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	var entry: Dictionary = get_scavenge_receipt(run_id)
	if entry.is_empty() or int(entry.get("rulesVersion", 0)) != 2:
		return {"ok": false, "reason": "unknown run"}
	if str(result.get("gameId", "")) != "scavenge-sweep" or result.get("rulesVersion", 0) != 2 or str(result.get("seed", "")) != str(entry.get("seed", "")):
		return {"ok": false, "reason": "run identity conflict"}
	var rules := preload("res://scripts/scavenge_sweep_rules_v2.gd")
	var replay: Dictionary = rules.create_game(str(entry["seed"]))
	if inputs.size() != int(replay.get("timeLimit", 8)):
		return {"ok": false, "reason": "incomplete run"}
	for input in inputs:
		if not input is Dictionary:
			return {"ok": false, "reason": "invalid input"}
		# JSON loads numbers as floats; restore only exact integral fields before
		# replaying a persisted receipt. Leave all other keys for rules validation.
		var normalized_input: Dictionary = (input as Dictionary).duplicate(true)
		for key in ["step", "lane"]:
			if normalized_input.has(key) and typeof(normalized_input[key]) == TYPE_FLOAT:
				var number: float = normalized_input[key]
				if is_finite(number) and number == floor(number):
					normalized_input[key] = int(number)
		var previous_step := int(replay.get("step", 0))
		replay = rules.apply_input(replay, normalized_input)
		if int(replay.get("step", 0)) != previous_step + 1:
			return {"ok": false, "reason": "invalid input"}
	var verified: Dictionary = rules.finish(replay)
	if str(verified.get("resultDigest", "")) != str(result.get("resultDigest", "")) or str(verified.get("transcriptDigest", "")) != str(result.get("transcriptDigest", "")) or verified.get("score", -1) != result.get("score", -2) or _scavenge_rewards_key(verified.get("rewards", [])) != _scavenge_rewards_key(result.get("rewards", [])):
		return {"ok": false, "reason": "result mismatch"}
	var normalized_inputs: Array = replay.get("inputs", [])
	if str(entry.get("status", "")) == "local_applied":
		if not entry.get("result", {}) is Dictionary:
			return {"ok": false, "reason": "invalid receipt"}
		if str((entry.get("result", {}) as Dictionary).get("resultDigest", "")) != str(verified.get("resultDigest", "")) or _scavenge_inputs_key(entry.get("inputs", [])) != _scavenge_inputs_key(normalized_inputs):
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": entry}
	if str(entry.get("status", "")) != "open":
		return {"ok": false, "reason": "invalid run status"}
	if entry.has("inputs") and _scavenge_inputs_key(entry["inputs"]) != _scavenge_inputs_key(normalized_inputs):
		return {"ok": false, "reason": "uncommitted inputs"}
	Last100PresentationGoals.ensure_loaded()
	var before := {
		"materials": materials.duplicate(true), "items": item_instances.duplicate(true),
		"devices": room_devices.duplicate(true), "flags": flags.duplicate(true),
		"morale": morale, "attraction": attraction, "streak": streak, "best": best_streak,
		"chips": survival_chips.duplicate(true), "chips_seeded": survival_chips_seeded,
		"last_mats": last_mats_gained.duplicate(true), "last_chips": last_chip_deltas.duplicate(true),
		"goals_rotation": goals_rotation, "goals": goals_completed.duplicate(true),
		"runs": scavenge_runs.duplicate(true),
		"toast": Last100PresentationGoals.pending_toast, "pulse": Last100PresentationGoals.pending_pulse,
	}
	# Snapshot the effective chip values after preserving the original rollback state.
	# Empty legacy chip dictionaries acquire defaults before applying any reward.
	ensure_survival_chips()
	var chips_before := survival_chips.duplicate(true)
	_scavenge_staging = true
	apply_minigame_result(verified)
	Last100PresentationGoals.note_minigame_finish(verified)
	_scavenge_staging = false
	var chip_deltas := {}
	for key in SURVIVAL_CHIP_KEYS:
		var difference := int(survival_chips.get(key, 0)) - int(chips_before.get(key, 0))
		if difference != 0:
			chip_deltas[key] = difference
	var receipt := {"runId": run_id, "status": "local_applied", "seed": str(entry["seed"]), "rulesVersion": 2, "result": verified.duplicate(true), "inputs": normalized_inputs.duplicate(true), "chipDeltas": chip_deltas}
	scavenge_runs[run_id] = receipt
	if not _scavenge_commit_save(save_override):
		materials = before.materials
		item_instances = before.items
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		attraction = before.attraction
		streak = before.streak
		best_streak = before.best
		survival_chips = before.chips
		survival_chips_seeded = before.chips_seeded
		last_mats_gained = before.last_mats
		last_chip_deltas = before.last_chips
		goals_rotation = before.goals_rotation
		goals_completed = before.goals
		scavenge_runs = before.runs
		Last100PresentationGoals.pending_toast = before.toast
		Last100PresentationGoals.pending_pulse = before.pulse
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": receipt.duplicate(true)}


## Reserve one durable ID per Android Ruin expedition. Old logs are never paid retroactively.
static func begin_ruin_run(run_id: String, seed: String, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	if run_id.strip_edges() == "" or run_id.length() > 128 or seed.strip_edges() == "":
		return {"ok": false, "reason": "invalid run identity"}
	if ruin_runs.has(run_id):
		var existing: Variant = ruin_runs[run_id]
		if not existing is Dictionary or str(existing.get("seed", "")) != seed or int(existing.get("rulesVersion", 0)) != 1:
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": (existing as Dictionary).duplicate(true)}
	var before := ruin_runs.duplicate(true)
	var chips_before := survival_chips.duplicate(true)
	var seeded_before := survival_chips_seeded
	ruin_runs[run_id] = {"runId": run_id, "status": "open", "seed": seed, "rulesVersion": 1}
	if not _scavenge_commit_save(save_override):
		ruin_runs = before
		survival_chips = chips_before
		survival_chips_seeded = seeded_before
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": (ruin_runs[run_id] as Dictionary).duplicate(true)}


static func get_ruin_receipt(run_id: String) -> Dictionary:
	ensure_loaded()
	var row: Variant = ruin_runs.get(run_id, {})
	return (row as Dictionary).duplicate(true) if row is Dictionary else {}


## Verify six legal actions and derive rewards and item drops from the rules, never from UI.
static func commit_ruin_run(run_id: String, result: Dictionary, inputs: Array, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	var entry := get_ruin_receipt(run_id)
	if entry.is_empty() or int(entry.get("rulesVersion", 0)) != 1:
		return {"ok": false, "reason": "unknown run"}
	if str(result.get("gameId", "")) != "ruin-crawl" or str(result.get("seed", "")) != str(entry.get("seed", "")):
		return {"ok": false, "reason": "run identity conflict"}
	var rules := preload("res://scripts/ruin_crawl_rules.gd")
	var replay: Dictionary = rules.create_game(str(entry["seed"]))
	if inputs.size() != int(replay.get("timeLimit", 6)):
		return {"ok": false, "reason": "incomplete run"}
	var normalized_inputs: Array = []
	for input in inputs:
		if not input is Dictionary:
			return {"ok": false, "reason": "invalid input"}
		var row: Dictionary = (input as Dictionary).duplicate(true)
		if str(row.get("type", "")) not in ["enter", "skip", "pass"]:
			return {"ok": false, "reason": "invalid input"}
		for key in ["step", "site"]:
			if not row.has(key) or typeof(row[key]) not in [TYPE_INT, TYPE_FLOAT]:
				return {"ok": false, "reason": "invalid input"}
			var number: float = float(row[key])
			if not is_finite(number) or number != floor(number) or number != float(replay.get("step", 0)):
				return {"ok": false, "reason": "invalid input"}
			row[key] = int(number)
		var step := int(replay.get("step", 0))
		replay = rules.apply_input(replay, row)
		if int(replay.get("step", 0)) != step + 1:
			return {"ok": false, "reason": "invalid input"}
		normalized_inputs.append(row)
	var verified: Dictionary = rules.finish(replay)
	if str(verified.get("resultDigest", "")) != str(result.get("resultDigest", "")) or str(verified.get("transcriptDigest", "")) != str(result.get("transcriptDigest", "")) or int(verified.get("score", -1)) != int(result.get("score", -2)) or _scavenge_rewards_key(verified.get("rewards", [])) != _scavenge_rewards_key(result.get("rewards", [])):
		return {"ok": false, "reason": "result mismatch"}
	if str(entry.get("status", "")) == "local_applied":
		if not entry.get("result", {}) is Dictionary or str((entry.get("result", {}) as Dictionary).get("resultDigest", "")) != str(verified.get("resultDigest", "")) or _ruin_inputs_key(entry.get("inputs", [])) != _ruin_inputs_key(normalized_inputs):
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": entry}
	if str(entry.get("status", "")) != "open":
		return {"ok": false, "reason": "invalid run status"}
	Last100PresentationGoals.ensure_loaded()
	var before := {"materials": materials.duplicate(true), "items": item_instances.duplicate(true),
		"devices": room_devices.duplicate(true), "flags": flags.duplicate(true), "morale": morale,
		"attraction": attraction, "streak": streak, "best": best_streak,
		"chips": survival_chips.duplicate(true), "seeded": survival_chips_seeded,
		"last_mats": last_mats_gained.duplicate(true), "last_chips": last_chip_deltas.duplicate(true),
		"goals_rotation": goals_rotation, "goals": goals_completed.duplicate(true),
		"runs": ruin_runs.duplicate(true), "toast": Last100PresentationGoals.pending_toast,
		"pulse": Last100PresentationGoals.pending_pulse}
	ensure_survival_chips()
	var chips_before := survival_chips.duplicate(true)
	_scavenge_staging = true
	apply_minigame_result(verified)
	Last100PresentationGoals.note_minigame_finish(verified)
	_scavenge_staging = false
	var deltas := {}
	for key in SURVIVAL_CHIP_KEYS:
		var difference := int(survival_chips.get(key, 0)) - int(chips_before.get(key, 0))
		if difference != 0:
			deltas[key] = difference
	var receipt := {"runId": run_id, "status": "local_applied", "seed": str(entry["seed"]), "rulesVersion": 1,
		"result": verified.duplicate(true), "inputs": normalized_inputs.duplicate(true), "chipDeltas": deltas}
	ruin_runs[run_id] = receipt
	if not _scavenge_commit_save(save_override):
		materials = before.materials
		item_instances = before.items
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		attraction = before.attraction
		streak = before.streak
		best_streak = before.best
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_mats_gained = before.last_mats
		last_chip_deltas = before.last_chips
		goals_rotation = before.goals_rotation
		goals_completed = before.goals
		ruin_runs = before.runs
		Last100PresentationGoals.pending_toast = before.toast
		Last100PresentationGoals.pending_pulse = before.pulse
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": receipt.duplicate(true)}


static func _ruin_inputs_key(raw: Variant) -> String:
	if not raw is Array:
		return ""
	var normalized := []
	for input in raw:
		if not input is Dictionary:
			return ""
		var row: Dictionary = (input as Dictionary).duplicate(true)
		for key in ["step", "site"]:
			if row.has(key) and typeof(row[key]) == TYPE_FLOAT:
				var number: float = row[key]
				if is_finite(number) and number == floor(number):
					row[key] = int(number)
		normalized.append(row)
	return JSON.stringify(normalized)


## Reserve one durable ID per Android Cache run. Old logs are never paid retroactively.
static func begin_cache_run(run_id: String, seed: String, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	if run_id.strip_edges() == "" or run_id.length() > 128 or seed.strip_edges() == "":
		return {"ok": false, "reason": "invalid run identity"}
	if cache_runs.has(run_id):
		var existing: Variant = cache_runs[run_id]
		if not existing is Dictionary or str(existing.get("seed", "")) != seed or int(existing.get("rulesVersion", 0)) != 1:
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": (existing as Dictionary).duplicate(true)}
	var before := cache_runs.duplicate(true)
	var chips_before := survival_chips.duplicate(true)
	var seeded_before := survival_chips_seeded
	cache_runs[run_id] = {"runId": run_id, "status": "open", "seed": seed, "rulesVersion": 1}
	if not _scavenge_commit_save(save_override):
		cache_runs = before
		survival_chips = chips_before
		survival_chips_seeded = seeded_before
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": (cache_runs[run_id] as Dictionary).duplicate(true)}


static func get_cache_receipt(run_id: String) -> Dictionary:
	ensure_loaded()
	var row: Variant = cache_runs.get(run_id, {})
	return (row as Dictionary).duplicate(true) if row is Dictionary else {}


## Verify legal Cache actions and derive rewards from the rules, never from UI.
static func commit_cache_run(run_id: String, result: Dictionary, inputs: Array, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	var entry := get_cache_receipt(run_id)
	if entry.is_empty() or int(entry.get("rulesVersion", 0)) != 1:
		return {"ok": false, "reason": "unknown run"}
	if str(result.get("gameId", "")) != "cache-crack" or str(result.get("seed", "")) != str(entry.get("seed", "")):
		return {"ok": false, "reason": "run identity conflict"}
	var rules := preload("res://scripts/cache_crack_rules.gd")
	var replay: Dictionary = rules.create_game(str(entry["seed"]))
	if inputs.is_empty() or inputs.size() > 5:
		return {"ok": false, "reason": "incomplete run"}
	var normalized_inputs: Array = []
	for input in inputs:
		if not input is Dictionary or bool(replay.get("confirmed", false)) or int(replay.get("step", 0)) >= 5:
			return {"ok": false, "reason": "invalid input"}
		var row: Dictionary = (input as Dictionary).duplicate(true)
		var kind := str(row.get("type", ""))
		if kind not in ["set", "confirm"]:
			return {"ok": false, "reason": "invalid input"}
		if kind == "set":
			for key in ["step", "dial", "value"]:
				if not row.has(key) or typeof(row[key]) not in [TYPE_INT, TYPE_FLOAT]:
					return {"ok": false, "reason": "invalid input"}
				var number: float = float(row[key])
				if not is_finite(number) or number != floor(number):
					return {"ok": false, "reason": "invalid input"}
				row[key] = int(number)
			if int(row.step) != int(replay.step) or int(row.dial) != int(replay.step) or int(row.value) < 0 or int(row.value) > 3:
				return {"ok": false, "reason": "invalid input"}
		var step := int(replay.get("step", 0))
		replay = rules.apply_input(replay, row)
		if (kind == "set" and int(replay.get("step", 0)) != step + 1) or (kind == "confirm" and not bool(replay.get("confirmed", false))):
			return {"ok": false, "reason": "invalid input"}
		normalized_inputs.append(row)
	if not bool(replay.get("confirmed", false)) and int(replay.get("step", 0)) != 5:
		return {"ok": false, "reason": "incomplete run"}
	var verified: Dictionary = rules.finish(replay)
	if str(verified.get("resultDigest", "")) != str(result.get("resultDigest", "")) or str(verified.get("transcriptDigest", "")) != str(result.get("transcriptDigest", "")) or int(verified.get("score", -1)) != int(result.get("score", -2)) or _scavenge_rewards_key(verified.get("rewards", [])) != _scavenge_rewards_key(result.get("rewards", [])):
		return {"ok": false, "reason": "result mismatch"}
	if str(entry.get("status", "")) == "local_applied":
		if not entry.get("result", {}) is Dictionary or str((entry.get("result", {}) as Dictionary).get("resultDigest", "")) != str(verified.get("resultDigest", "")) or _cache_inputs_key(entry.get("inputs", [])) != _cache_inputs_key(normalized_inputs):
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": entry}
	if str(entry.get("status", "")) != "open":
		return {"ok": false, "reason": "invalid run status"}
	Last100PresentationGoals.ensure_loaded()
	var before := {"materials": materials.duplicate(true), "items": item_instances.duplicate(true),
		"devices": room_devices.duplicate(true), "flags": flags.duplicate(true), "morale": morale,
		"attraction": attraction, "streak": streak, "best": best_streak,
		"chips": survival_chips.duplicate(true), "seeded": survival_chips_seeded,
		"last_mats": last_mats_gained.duplicate(true), "last_chips": last_chip_deltas.duplicate(true),
		"goals_rotation": goals_rotation, "goals": goals_completed.duplicate(true),
		"runs": cache_runs.duplicate(true), "toast": Last100PresentationGoals.pending_toast,
		"pulse": Last100PresentationGoals.pending_pulse}
	ensure_survival_chips()
	var chips_before := survival_chips.duplicate(true)
	_scavenge_staging = true
	apply_minigame_result(verified)
	Last100PresentationGoals.note_minigame_finish(verified)
	_scavenge_staging = false
	var deltas := {}
	for key in SURVIVAL_CHIP_KEYS:
		var difference := int(survival_chips.get(key, 0)) - int(chips_before.get(key, 0))
		if difference != 0:
			deltas[key] = difference
	var receipt := {"runId": run_id, "status": "local_applied", "seed": str(entry["seed"]), "rulesVersion": 1,
		"result": verified.duplicate(true), "inputs": normalized_inputs.duplicate(true), "chipDeltas": deltas}
	cache_runs[run_id] = receipt
	if not _scavenge_commit_save(save_override):
		materials = before.materials
		item_instances = before.items
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		attraction = before.attraction
		streak = before.streak
		best_streak = before.best
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_mats_gained = before.last_mats
		last_chip_deltas = before.last_chips
		goals_rotation = before.goals_rotation
		goals_completed = before.goals
		cache_runs = before.runs
		Last100PresentationGoals.pending_toast = before.toast
		Last100PresentationGoals.pending_pulse = before.pulse
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": receipt.duplicate(true)}


static func _cache_inputs_key(raw: Variant) -> String:
	if not raw is Array:
		return ""
	var normalized := []
	for input in raw:
		if not input is Dictionary:
			return ""
		var row: Dictionary = (input as Dictionary).duplicate(true)
		for key in ["step", "dial", "value"]:
			if row.has(key) and typeof(row[key]) == TYPE_FLOAT:
				var number: float = row[key]
				if is_finite(number) and number == floor(number):
					row[key] = int(number)
		normalized.append(row)
	return JSON.stringify(normalized)


## Reserve one durable ID per Android Raid defense. Old logs are never paid retroactively.
static func begin_raid_run(run_id: String, seed: String, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	if run_id.strip_edges() == "" or run_id.length() > 128 or seed.strip_edges() == "":
		return {"ok": false, "reason": "invalid run identity"}
	if raid_runs.has(run_id):
		var existing: Variant = raid_runs[run_id]
		if not existing is Dictionary or str(existing.get("seed", "")) != seed or int(existing.get("rulesVersion", 0)) != 1:
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": (existing as Dictionary).duplicate(true)}
	var before := raid_runs.duplicate(true)
	var chips_before := survival_chips.duplicate(true)
	var seeded_before := survival_chips_seeded
	raid_runs[run_id] = {"runId": run_id, "status": "open", "seed": seed, "rulesVersion": 1}
	if not _scavenge_commit_save(save_override):
		raid_runs = before
		survival_chips = chips_before
		survival_chips_seeded = seeded_before
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": (raid_runs[run_id] as Dictionary).duplicate(true)}


static func get_raid_receipt(run_id: String) -> Dictionary:
	ensure_loaded()
	var row: Variant = raid_runs.get(run_id, {})
	return (row as Dictionary).duplicate(true) if row is Dictionary else {}


## Verify five legal raid responses and derive rewards from the rules, never from UI.
static func commit_raid_run(run_id: String, result: Dictionary, inputs: Array, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	var entry := get_raid_receipt(run_id)
	if entry.is_empty() or int(entry.get("rulesVersion", 0)) != 1:
		return {"ok": false, "reason": "unknown run"}
	if str(result.get("gameId", "")) != "raid-hold" or str(result.get("seed", "")) != str(entry.get("seed", "")):
		return {"ok": false, "reason": "run identity conflict"}
	var rules := preload("res://scripts/raid_hold_rules.gd")
	var replay: Dictionary = rules.create_game(str(entry["seed"]))
	if inputs.size() != int(replay.get("timeLimit", 5)):
		return {"ok": false, "reason": "incomplete run"}
	var normalized_inputs: Array = []
	for input in inputs:
		if not input is Dictionary:
			return {"ok": false, "reason": "invalid input"}
		var row: Dictionary = (input as Dictionary).duplicate(true)
		if str(row.get("type", "")) not in ["place_turret", "reinforce", "hold_fire"]:
			return {"ok": false, "reason": "invalid input"}
		for key in ["step", "wave"]:
			if not row.has(key) or typeof(row[key]) not in [TYPE_INT, TYPE_FLOAT]:
				return {"ok": false, "reason": "invalid input"}
			var number: float = float(row[key])
			if not is_finite(number) or number != floor(number) or number != float(replay.get("step", 0)):
				return {"ok": false, "reason": "invalid input"}
			row[key] = int(number)
		var step := int(replay.get("step", 0))
		replay = rules.apply_input(replay, row)
		if int(replay.get("step", 0)) != step + 1:
			return {"ok": false, "reason": "invalid input"}
		normalized_inputs.append(row)
	var verified: Dictionary = rules.finish(replay)
	if str(verified.get("resultDigest", "")) != str(result.get("resultDigest", "")) or str(verified.get("transcriptDigest", "")) != str(result.get("transcriptDigest", "")) or int(verified.get("score", -1)) != int(result.get("score", -2)) or _scavenge_rewards_key(verified.get("rewards", [])) != _scavenge_rewards_key(result.get("rewards", [])):
		return {"ok": false, "reason": "result mismatch"}
	if str(entry.get("status", "")) == "local_applied":
		if not entry.get("result", {}) is Dictionary or str((entry.get("result", {}) as Dictionary).get("resultDigest", "")) != str(verified.get("resultDigest", "")) or _raid_inputs_key(entry.get("inputs", [])) != _raid_inputs_key(normalized_inputs):
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": entry}
	if str(entry.get("status", "")) != "open":
		return {"ok": false, "reason": "invalid run status"}
	Last100PresentationGoals.ensure_loaded()
	var before := {"materials": materials.duplicate(true), "items": item_instances.duplicate(true),
		"devices": room_devices.duplicate(true), "flags": flags.duplicate(true), "morale": morale,
		"attraction": attraction, "streak": streak, "best": best_streak,
		"chips": survival_chips.duplicate(true), "seeded": survival_chips_seeded,
		"last_mats": last_mats_gained.duplicate(true), "last_chips": last_chip_deltas.duplicate(true),
		"goals_rotation": goals_rotation, "goals": goals_completed.duplicate(true),
		"runs": raid_runs.duplicate(true), "toast": Last100PresentationGoals.pending_toast,
		"pulse": Last100PresentationGoals.pending_pulse, "scar": bunker_scar_level,
		"attack_toast": pending_attack_toast, "attack_focus": pending_attack_scar_focus}
	ensure_survival_chips()
	var chips_before := survival_chips.duplicate(true)
	_scavenge_staging = true
	apply_minigame_result(verified)
	Last100PresentationGoals.note_minigame_finish(verified)
	_scavenge_staging = false
	var deltas := {}
	for key in SURVIVAL_CHIP_KEYS:
		var difference := int(survival_chips.get(key, 0)) - int(chips_before.get(key, 0))
		if difference != 0:
			deltas[key] = difference
	var receipt := {"runId": run_id, "status": "local_applied", "seed": str(entry["seed"]), "rulesVersion": 1,
		"result": verified.duplicate(true), "inputs": normalized_inputs.duplicate(true), "chipDeltas": deltas,
		"moraleDelta": morale - float(before.morale), "scar": bunker_scar_level}
	raid_runs[run_id] = receipt
	if not _scavenge_commit_save(save_override):
		materials = before.materials
		item_instances = before.items
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		attraction = before.attraction
		streak = before.streak
		best_streak = before.best
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_mats_gained = before.last_mats
		last_chip_deltas = before.last_chips
		goals_rotation = before.goals_rotation
		goals_completed = before.goals
		raid_runs = before.runs
		bunker_scar_level = before.scar
		pending_attack_toast = before.attack_toast
		pending_attack_scar_focus = before.attack_focus
		Last100PresentationGoals.pending_toast = before.toast
		Last100PresentationGoals.pending_pulse = before.pulse
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": receipt.duplicate(true)}


static func _raid_inputs_key(raw: Variant) -> String:
	if not raw is Array:
		return ""
	var normalized := []
	for input in raw:
		if not input is Dictionary:
			return ""
		var row: Dictionary = (input as Dictionary).duplicate(true)
		for key in ["step", "wave"]:
			if row.has(key) and typeof(row[key]) == TYPE_FLOAT:
				var number: float = row[key]
				if is_finite(number) and number == floor(number):
					row[key] = int(number)
		normalized.append(row)
	return JSON.stringify(normalized)


## Reserve one durable ID per Android Power Balance run. Old logs are never paid retroactively.
static func begin_power_run(run_id: String, seed: String, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	if run_id.strip_edges() == "" or run_id.length() > 128 or seed.strip_edges() == "":
		return {"ok": false, "reason": "invalid run identity"}
	if power_runs.has(run_id):
		var existing: Variant = power_runs[run_id]
		if not existing is Dictionary or str(existing.get("seed", "")) != seed or int(existing.get("rulesVersion", 0)) != 1:
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": (existing as Dictionary).duplicate(true)}
	var before := power_runs.duplicate(true)
	var chips_before := survival_chips.duplicate(true)
	var seeded_before := survival_chips_seeded
	power_runs[run_id] = {"runId": run_id, "status": "open", "seed": seed, "rulesVersion": 1}
	if not _scavenge_commit_save(save_override):
		power_runs = before
		survival_chips = chips_before
		survival_chips_seeded = seeded_before
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": (power_runs[run_id] as Dictionary).duplicate(true)}


static func get_power_receipt(run_id: String) -> Dictionary:
	ensure_loaded()
	var row: Variant = power_runs.get(run_id, {})
	return (row as Dictionary).duplicate(true) if row is Dictionary else {}


## Verify eight legal adjustments and derive fuel rewards from the rules, never from UI.
static func commit_power_run(run_id: String, result: Dictionary, inputs: Array, save_override: Callable = Callable()) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	var entry := get_power_receipt(run_id)
	if entry.is_empty() or int(entry.get("rulesVersion", 0)) != 1:
		return {"ok": false, "reason": "unknown run"}
	if str(result.get("gameId", "")) != "power-balance" or str(result.get("seed", "")) != str(entry.get("seed", "")):
		return {"ok": false, "reason": "run identity conflict"}
	var rules := preload("res://scripts/power_balance_rules.gd")
	var replay: Dictionary = rules.create_game(str(entry["seed"]))
	if inputs.size() != int(replay.get("timeLimit", 8)):
		return {"ok": false, "reason": "incomplete run"}
	var normalized_inputs: Array = []
	for input in inputs:
		if not input is Dictionary:
			return {"ok": false, "reason": "invalid input"}
		var row: Dictionary = (input as Dictionary).duplicate(true)
		if str(row.get("type", "")) != "nudge" or not row.has("direction") or typeof(row.direction) not in [TYPE_INT, TYPE_FLOAT]:
			return {"ok": false, "reason": "invalid input"}
		var number: float = float(row.direction)
		if not is_finite(number) or number != floor(number) or number < -1.0 or number > 1.0:
			return {"ok": false, "reason": "invalid input"}
		row.direction = int(number)
		var step := int(replay.get("step", 0))
		replay = rules.apply_input(replay, row)
		if int(replay.get("step", 0)) != step + 1:
			return {"ok": false, "reason": "invalid input"}
		normalized_inputs.append(row)
	var verified: Dictionary = rules.finish(replay)
	if str(verified.get("resultDigest", "")) != str(result.get("resultDigest", "")) or str(verified.get("transcriptDigest", "")) != str(result.get("transcriptDigest", "")) or int(verified.get("score", -1)) != int(result.get("score", -2)) or _scavenge_rewards_key(verified.get("rewards", [])) != _scavenge_rewards_key(result.get("rewards", [])):
		return {"ok": false, "reason": "result mismatch"}
	if str(entry.get("status", "")) == "local_applied":
		if not entry.get("result", {}) is Dictionary or str((entry.get("result", {}) as Dictionary).get("resultDigest", "")) != str(verified.get("resultDigest", "")) or _power_inputs_key(entry.get("inputs", [])) != _power_inputs_key(normalized_inputs):
			return {"ok": false, "reason": "run identity conflict"}
		return {"ok": true, "duplicate": true, "receipt": entry}
	if str(entry.get("status", "")) != "open":
		return {"ok": false, "reason": "invalid run status"}
	Last100PresentationGoals.ensure_loaded()
	var before := {"materials": materials.duplicate(true), "items": item_instances.duplicate(true),
		"devices": room_devices.duplicate(true), "flags": flags.duplicate(true), "morale": morale,
		"attraction": attraction, "streak": streak, "best": best_streak,
		"chips": survival_chips.duplicate(true), "seeded": survival_chips_seeded,
		"last_mats": last_mats_gained.duplicate(true), "last_chips": last_chip_deltas.duplicate(true),
		"goals_rotation": goals_rotation, "goals": goals_completed.duplicate(true),
		"runs": power_runs.duplicate(true), "toast": Last100PresentationGoals.pending_toast,
		"pulse": Last100PresentationGoals.pending_pulse}
	ensure_survival_chips()
	var chips_before := survival_chips.duplicate(true)
	_scavenge_staging = true
	apply_minigame_result(verified, true)
	Last100PresentationGoals.note_minigame_finish(verified)
	_scavenge_staging = false
	var deltas := {}
	for key in SURVIVAL_CHIP_KEYS:
		var difference := int(survival_chips.get(key, 0)) - int(chips_before.get(key, 0))
		if difference != 0:
			deltas[key] = difference
	var receipt := {"runId": run_id, "status": "local_applied", "seed": str(entry["seed"]), "rulesVersion": 1,
		"result": verified.duplicate(true), "inputs": normalized_inputs.duplicate(true), "chipDeltas": deltas}
	power_runs[run_id] = receipt
	if not _scavenge_commit_save(save_override):
		materials = before.materials
		item_instances = before.items
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		attraction = before.attraction
		streak = before.streak
		best_streak = before.best
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_mats_gained = before.last_mats
		last_chip_deltas = before.last_chips
		goals_rotation = before.goals_rotation
		goals_completed = before.goals
		power_runs = before.runs
		Last100PresentationGoals.pending_toast = before.toast
		Last100PresentationGoals.pending_pulse = before.pulse
		return {"ok": false, "reason": "save failed"}
	return {"ok": true, "duplicate": false, "receipt": receipt.duplicate(true)}


static func _power_inputs_key(raw: Variant) -> String:
	if not raw is Array:
		return ""
	var normalized := []
	for input in raw:
		if not input is Dictionary:
			return ""
		var row: Dictionary = (input as Dictionary).duplicate(true)
		for key in ["direction"]:
			if row.has(key) and typeof(row[key]) == TYPE_FLOAT:
				var number: float = row[key]
				if is_finite(number) and number == floor(number):
					row[key] = int(number)
		normalized.append(row)
	return JSON.stringify(normalized)


## Apply a finished mini-game result into the presentation bag (not the kernel).
## Each play scene guards its own finish. Separate plays can have identical replay digests.
static func apply_minigame_result(result: Dictionary, android_power_balance: bool = false) -> void:
	ensure_loaded()
	if result.is_empty():
		return
	last_mats_gained = {}
	last_chip_deltas = {}
	ensure_survival_chips()
	var game_id: String = str(result.get("gameId", result.get("game_id", "")))
	var fuel_only := android_power_balance and game_id == "power-balance"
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
			if not fuel_only or resource != "fuel":
				_apply_material_to_survival_chip(resource, amount)
	var drops_raw: Variant = result.get("itemDrops", result.get("item_drops", []))
	if drops_raw is Array:
		for drop_item in drops_raw:
			if typeof(drop_item) == TYPE_DICTIONARY:
				add_item_instance(drop_item as Dictionary)
	if game_id == "raid-hold":
		## Raid raises attraction, then scar/morale from hold vs breach.
		bump_attraction(RAID_ATTRACTION_BUMP)
		var score: int = _coerce_nonneg_int(result.get("score", 0))
		apply_raid_outcome(score, score >= 50)
	## Mini-games that stress bunker gear add wear (presentation fire-risk loop).
	if not fuel_only:
		record_device_use(game_id)
	bump_streak(_coerce_nonneg_int(result.get("score", 0)) > 0)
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


static func device_choice_block_reason(immediate_tags: Array, device_id: String = "") -> String:
	if not device_id.is_empty():
		var device: Dictionary = room_devices.get("devices", {}).get(device_id, {})
		if immediate_tags.has("fire-extinguished") or immediate_tags.has("fire-ignored"):
			if not bool(device.get("onFire", false)):
				return "This device is no longer on fire. Reopen Incident to check the bunker."
		elif immediate_tags.has("device-serviced") or immediate_tags.has("device-run-hot"):
			if device.is_empty() or bool(device.get("onFire", false)) or float(device.get("maintenance", 100)) >= Last100RoomDevices.FAILING_MAINTENANCE:
				return "This device is unavailable for service. Reopen Incident to check the bunker."
	if immediate_tags.has("extinguisher-spend") and not has_extinguisher_item():
		return "No extinguisher in stock. Craft one at the Workshop."
	if immediate_tags.has("spare-parts-spend") and material_amount("spare-parts") < 1:
		return "No spare parts in stock. Bring some back from Scavenge."
	return ""


## Lightweight incident tag → bag/flag/attraction updates. Display honesty only.
static func apply_event_tags(immediate_tags: Array, event_id: String = "", expected_device_id: String = "") -> bool:
	ensure_loaded()
	var device_id := expected_device_id if not expected_device_id.is_empty() else str(room_devices.get("lastIncidentDeviceId", ""))
	if _scavenge_staging or device_choice_block_reason(immediate_tags, device_id) != "":
		return false
	var before := {"devices": room_devices.duplicate(true), "flags": flags.duplicate(true),
		"materials": materials.duplicate(true), "items": item_instances.duplicate(true),
		"chips": survival_chips.duplicate(true), "seeded": survival_chips_seeded,
		"deltas": last_chip_deltas.duplicate(true), "morale": morale, "attraction": attraction}
	ensure_room_devices()
	ensure_survival_chips()
	last_chip_deltas = {}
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
	if save():
		return true
	room_devices = before.devices
	flags = before.flags
	materials = before.materials
	item_instances = before.items
	survival_chips = before.chips
	survival_chips_seeded = before.seeded
	last_chip_deltas = before.deltas
	morale = before.morale
	attraction = before.attraction
	return false


const VENTILATION_SHIFT_FLAG := "ventilation-shift-v1"
const VENTILATION_AIR_OUTPUT := 8
const VENTILATION_POWER_COST := 3
const VENTILATION_SHIFT_WEAR := 18
const WATER_TREATMENT_SHIFT_FLAG := "water-treatment-shift-v1"
const WATER_TREATMENT_OUTPUT := 8
const WATER_TREATMENT_POWER_COST := 2
const WATER_TREATMENT_SHIFT_WEAR := 16
const HYDROPONICS_SHIFT_FLAG := "hydroponics-shift-v1"
const HYDROPONICS_ROOM_ID := "room.hydroponics"
const HYDROPONICS_FOOD_OUTPUT := 6
const HYDROPONICS_WATER_COST := 2
const HYDROPONICS_POWER_COST := 2

const SUPPLY_UPGRADE_FLAG := "supply-room-upgrades-v1"
const SUPPLY_ROOMS := ["room.ventilation", "room.water-treatment", "room.hydroponics", "room.generator"]
const SUPPLY_UPGRADE_COSTS := [{"wood": 4, "metal": 3, "construction-material": 4}, {"wood": 6, "metal": 6, "construction-material": 6}, {"wood": 10, "metal": 16, "construction-material": 12}]
const SUPPLY_OUTPUT_MULTIPLIERS := [2, 3, 4, 8]


static func supply_room_level(room: String) -> int:
	ensure_loaded()
	if not room in SUPPLY_ROOMS:
		return 0
	var raw: Variant = flags.get(SUPPLY_UPGRADE_FLAG, {})
	if not raw is Dictionary:
		return 0
	return clampi(int(raw.get(room, 0)), 0, 3)


static func supply_room_output(room: String, base: int) -> int:
	return base * SUPPLY_OUTPUT_MULTIPLIERS[supply_room_level(room)] / 2


static func upgrade_supply_room(room: String) -> bool:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging or not room in SUPPLY_ROOMS:
		return false
	if room == HYDROPONICS_ROOM_ID and not has_built_room(room):
		return false
	var level := supply_room_level(room)
	if level >= 3 or not can_afford(SUPPLY_UPGRADE_COSTS[level]):
		return false
	var before_flags := flags.duplicate(true)
	var before_materials := materials.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_seeded := survival_chips_seeded
	var before_deltas := last_chip_deltas.duplicate(true)
	if not spend_materials(SUPPLY_UPGRADE_COSTS[level]):
		return false
	var raw: Variant = flags.get(SUPPLY_UPGRADE_FLAG, {})
	var upgrades: Dictionary = raw.duplicate(true) if raw is Dictionary else {}
	upgrades[room] = level + 1
	flags[SUPPLY_UPGRADE_FLAG] = upgrades
	if not save():
		flags = before_flags
		materials = before_materials
		survival_chips = before_chips
		survival_chips_seeded = before_seeded
		last_chip_deltas = before_deltas
		return false
	return true


const SUPPORT_UPGRADE_FLAG := "support-room-upgrades-v1"
const SUPPORT_ROOMS := ["room.storage", "room.workshop", "room.canteen", "room.clinic", "room.security", "room.classroom"]
const SUPPORT_BONUS_AMOUNTS := [0, 1, 2, 6]


static func support_room_level(room: String) -> int:
	ensure_loaded()
	if not room in SUPPORT_ROOMS:
		return 0
	var raw: Variant = flags.get(SUPPORT_UPGRADE_FLAG, {})
	if not raw is Dictionary:
		return 0
	return clampi(int(raw.get(room, 0)), 0, 3)


static func upgrade_support_room(room: String) -> bool:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging or not room in SUPPORT_ROOMS or not has_built_room(room):
		return false
	var level := support_room_level(room)
	if level >= 3 or not can_afford(SUPPLY_UPGRADE_COSTS[level]):
		return false
	var old := {"flags": flags.duplicate(true), "materials": materials.duplicate(true),
		"chips": survival_chips.duplicate(true), "seeded": survival_chips_seeded, "deltas": last_chip_deltas.duplicate(true)}
	if not spend_materials(SUPPLY_UPGRADE_COSTS[level]):
		return false
	var raw: Variant = flags.get(SUPPORT_UPGRADE_FLAG, {})
	var upgrades: Dictionary = raw.duplicate(true) if raw is Dictionary else {}
	upgrades[room] = level + 1
	flags[SUPPORT_UPGRADE_FLAG] = upgrades
	if not save():
		flags = old.flags
		materials = old.materials
		survival_chips = old.chips
		survival_chips_seeded = old.seeded
		last_chip_deltas = old.deltas
		return false
	return true


static func _apply_support_room_bonuses() -> Dictionary:
	var bonuses := {}
	var burning := burning_room_ids()
	for room in SUPPORT_ROOMS:
		if not has_built_room(room) or room in burning:
			continue
		var amount: int = SUPPORT_BONUS_AMOUNTS[support_room_level(room)]
		if amount <= 0:
			continue
		match room:
			"room.storage": add_material("construction-material", amount)
			"room.workshop": add_material("spare-parts", amount)
			"room.canteen": bump_survival_chip("food", amount * 2)
			"room.clinic", "room.security", "room.classroom": morale = minf(100.0, morale + float(amount) * 0.5)
		bonuses[room] = amount * 2 if room == "room.canteen" else amount
	return bonuses


static func _unique_crew_member(id: String) -> Dictionary:
	if id.is_empty():
		return {}
	var found: Dictionary = {}
	var count := 0
	for row in crew_roster:
		if row is Dictionary and str(row.get("id", "")).strip_edges() == id:
			found = row
			count += 1
	return found.duplicate(true) if count == 1 else {}


static func ventilation_state() -> Dictionary:
	ensure_loaded()
	var raw: Variant = flags.get(VENTILATION_SHIFT_FLAG, {})
	var shift: Dictionary = raw if raw is Dictionary else {}
	var id := str(shift.get("operatorId", "")).strip_edges()
	var person := _unique_crew_member(id)
	if person.is_empty():
		id = ""
	var devices := Last100RoomDevices.ensure_devices(room_devices, built_room_ids)
	var rows: Dictionary = devices.get("devices", {})
	var vent: Variant = rows.get("device.vent-heater")
	var power := int(survival_chips.get("power", DEFAULT_SURVIVAL_CHIPS.power))
	var blocker := ""
	if id.is_empty():
		blocker = "vacant"
	elif not vent is Dictionary:
		blocker = "device-unavailable"
	elif bool(vent.get("onFire", false)):
		blocker = "fire"
	elif float(vent.get("maintenance", 0)) <= 0:
		blocker = "device-unavailable"
	elif power < ADVANCE_POWER_DRAIN + VENTILATION_POWER_COST:
		blocker = "power"
	var active := blocker.is_empty()
	var mouths := presentation_mouths()
	return {
		"operatorId": id, "operatorName": str(person.get("displayName", "")) if not person.is_empty() else "",
		"active": active, "blocker": blocker,
		"projected": {"airProduced": supply_room_output("room.ventilation", VENTILATION_AIR_OUTPUT) if active else 0,
			"powerSpent": VENTILATION_POWER_COST if active else 0,
			"airNeeded": mouths, "foodNeeded": mouths * ADVANCE_FOOD_PER_MOUTH,
			"waterNeeded": mouths * ADVANCE_WATER_PER_MOUTH, "basePowerNeeded": ADVANCE_POWER_DRAIN},
		"lastDay": (shift.get("lastDay", {}) as Dictionary).duplicate(true) if shift.get("lastDay") is Dictionary else {},
	}


static func set_ventilation_operator(resident_id: String) -> bool:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return false
	var id := resident_id.strip_edges()
	if not id.is_empty() and (_unique_crew_member(id).is_empty() or water_treatment_state().operatorId == id or hydroponics_state().operatorId == id):
		return false
	var before := flags.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_seeded := survival_chips_seeded
	var raw: Variant = flags.get(VENTILATION_SHIFT_FLAG, {})
	var previous: Dictionary = raw if raw is Dictionary else {}
	flags[VENTILATION_SHIFT_FLAG] = {"operatorId": id, "lastDay": previous.get("lastDay", {}).duplicate(true) if previous.get("lastDay") is Dictionary else {}}
	if not save():
		flags = before
		survival_chips = before_chips
		survival_chips_seeded = before_seeded
		return false
	return true


static func _reconcile_ventilation(clear_assignment: bool = false) -> void:
	if not flags.has(VENTILATION_SHIFT_FLAG):
		return
	var raw: Variant = flags.get(VENTILATION_SHIFT_FLAG)
	if not raw is Dictionary:
		return
	var shift: Dictionary = raw
	var id := str(shift.get("operatorId", "")).strip_edges()
	if clear_assignment or (not id.is_empty() and _unique_crew_member(id).is_empty()):
		shift["operatorId"] = ""
		flags[VENTILATION_SHIFT_FLAG] = shift


static func water_treatment_state() -> Dictionary:
	ensure_loaded()
	var raw: Variant = flags.get(WATER_TREATMENT_SHIFT_FLAG, {})
	var shift: Dictionary = raw if raw is Dictionary else {}
	var id := str(shift.get("operatorId", "")).strip_edges()
	var person := _unique_crew_member(id)
	if person.is_empty():
		id = ""
	var devices := Last100RoomDevices.ensure_devices(room_devices, built_room_ids)
	var rows: Dictionary = devices.get("devices", {})
	var pump: Variant = rows.get("device.water-pumps")
	var vent := ventilation_state()
	var vent_power := VENTILATION_POWER_COST if bool(vent.active) else 0
	var power := int(survival_chips.get("power", DEFAULT_SURVIVAL_CHIPS.power))
	var blocker := ""
	if id.is_empty():
		blocker = "vacant"
	elif id == str(vent.operatorId):
		blocker = "operator-conflict"
	elif not pump is Dictionary:
		blocker = "device-unavailable"
	elif bool(pump.get("onFire", false)):
		blocker = "fire"
	elif float(pump.get("maintenance", 0)) <= 0:
		blocker = "device-unavailable"
	elif power < ADVANCE_POWER_DRAIN + vent_power + WATER_TREATMENT_POWER_COST:
		blocker = "power"
	var active := blocker.is_empty()
	return {
		"operatorId": id, "operatorName": str(person.get("displayName", "")) if not person.is_empty() else "",
		"active": active, "blocker": blocker,
		"projected": {"waterProduced": supply_room_output("room.water-treatment", WATER_TREATMENT_OUTPUT) if active else 0,
			"powerSpent": WATER_TREATMENT_POWER_COST if active else 0,
			"waterNeeded": presentation_mouths() * ADVANCE_WATER_PER_MOUTH,
			"basePowerNeeded": ADVANCE_POWER_DRAIN, "ventPowerReserved": vent_power},
		"lastDay": (shift.get("lastDay", {}) as Dictionary).duplicate(true) if shift.get("lastDay") is Dictionary else {},
	}


static func set_water_treatment_operator(resident_id: String) -> bool:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return false
	var id := resident_id.strip_edges()
	if not id.is_empty() and (_unique_crew_member(id).is_empty() or ventilation_state().operatorId == id or hydroponics_state().operatorId == id):
		return false
	var before := flags.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_seeded := survival_chips_seeded
	var raw: Variant = flags.get(WATER_TREATMENT_SHIFT_FLAG, {})
	var previous: Dictionary = raw if raw is Dictionary else {}
	flags[WATER_TREATMENT_SHIFT_FLAG] = {"operatorId": id, "lastDay": previous.get("lastDay", {}).duplicate(true) if previous.get("lastDay") is Dictionary else {}}
	if not save():
		flags = before
		survival_chips = before_chips
		survival_chips_seeded = before_seeded
		return false
	return true


static func _reconcile_water_treatment(clear_assignment: bool = false) -> void:
	if not flags.has(WATER_TREATMENT_SHIFT_FLAG):
		return
	var raw: Variant = flags.get(WATER_TREATMENT_SHIFT_FLAG)
	if not raw is Dictionary:
		return
	var shift: Dictionary = raw
	var id := str(shift.get("operatorId", "")).strip_edges()
	if clear_assignment or (not id.is_empty() and _unique_crew_member(id).is_empty()):
		shift["operatorId"] = ""
		flags[WATER_TREATMENT_SHIFT_FLAG] = shift


static func hydroponics_state() -> Dictionary:
	ensure_loaded()
	var raw: Variant = flags.get(HYDROPONICS_SHIFT_FLAG, {})
	var shift: Dictionary = raw if raw is Dictionary else {}
	var id := str(shift.get("operatorId", "")).strip_edges()
	var person := _unique_crew_member(id)
	if person.is_empty():
		id = ""
	var vent := ventilation_state()
	var pump := water_treatment_state()
	var vent_power := VENTILATION_POWER_COST if vent.active else 0
	var pump_power := WATER_TREATMENT_POWER_COST if pump.active else 0
	var water_available := int(survival_chips.get("water", DEFAULT_SURVIVAL_CHIPS.water)) + int(pump.projected.waterProduced)
	var power := int(survival_chips.get("power", DEFAULT_SURVIVAL_CHIPS.power))
	var blocker := ""
	if not has_built_room(HYDROPONICS_ROOM_ID):
		blocker = "not-built"
	elif id.is_empty():
		blocker = "vacant"
	elif id == str(vent.operatorId) or id == str(pump.operatorId):
		blocker = "operator-conflict"
	elif power < ADVANCE_POWER_DRAIN + vent_power + pump_power + HYDROPONICS_POWER_COST:
		blocker = "power"
	elif water_available < HYDROPONICS_WATER_COST:
		blocker = "water"
	var active := blocker.is_empty()
	return {
		"operatorId": id, "operatorName": str(person.get("displayName", "")) if not person.is_empty() else "",
		"active": active, "blocker": blocker,
		"projected": {"foodProduced": supply_room_output(HYDROPONICS_ROOM_ID, HYDROPONICS_FOOD_OUTPUT) if active else 0,
			"powerSpent": HYDROPONICS_POWER_COST if active else 0, "waterSpent": HYDROPONICS_WATER_COST if active else 0,
			"foodNeeded": presentation_mouths() * ADVANCE_FOOD_PER_MOUTH,
			"waterNeeded": presentation_mouths() * ADVANCE_WATER_PER_MOUTH,
			"basePowerNeeded": ADVANCE_POWER_DRAIN, "ventPowerReserved": vent_power,
			"pumpPowerReserved": pump_power, "waterAvailable": water_available},
		"lastDay": (shift.get("lastDay", {}) as Dictionary).duplicate(true) if shift.get("lastDay") is Dictionary else {},
	}


static func set_hydroponics_operator(resident_id: String) -> bool:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return false
	var id := resident_id.strip_edges()
	if not id.is_empty() and (not has_built_room(HYDROPONICS_ROOM_ID) or _unique_crew_member(id).is_empty() or ventilation_state().operatorId == id or water_treatment_state().operatorId == id):
		return false
	var before := flags.duplicate(true)
	var before_chips := survival_chips.duplicate(true)
	var before_seeded := survival_chips_seeded
	var raw: Variant = flags.get(HYDROPONICS_SHIFT_FLAG, {})
	var previous: Dictionary = raw if raw is Dictionary else {}
	flags[HYDROPONICS_SHIFT_FLAG] = {"operatorId": id, "lastDay": previous.get("lastDay", {}).duplicate(true) if previous.get("lastDay") is Dictionary else {}}
	if not save():
		flags = before
		survival_chips = before_chips
		survival_chips_seeded = before_seeded
		return false
	return true


static func _reconcile_hydroponics(clear_assignment: bool = false) -> void:
	if not flags.has(HYDROPONICS_SHIFT_FLAG):
		return
	var raw: Variant = flags.get(HYDROPONICS_SHIFT_FLAG)
	if not raw is Dictionary:
		return
	var shift: Dictionary = raw
	var id := str(shift.get("operatorId", "")).strip_edges()
	if clear_assignment or (not id.is_empty() and _unique_crew_member(id).is_empty()):
		shift["operatorId"] = ""
		flags[HYDROPONICS_SHIFT_FLAG] = shift


const OFFLINE_RADIO_FLAG := "offline-radio-v1"


static func _offline_radio_record() -> Dictionary:
	if not flags.has(OFFLINE_RADIO_FLAG):
		return {"callChoice": "", "dealChoice": "", "dueDay": 0, "deliveredDay": 0}
	var raw: Variant = flags.get(OFFLINE_RADIO_FLAG)
	if not raw is Dictionary:
		return {}
	var call: Variant = raw.get("callChoice")
	var deal: Variant = raw.get("dealChoice")
	var due: Variant = raw.get("dueDay")
	var delivered: Variant = raw.get("deliveredDay")
	if not call is String or not deal is String or call not in ["open-call", "quiet-call"] or deal not in ["", "trade", "decline"]:
		return {}
	if typeof(due) not in [TYPE_INT, TYPE_FLOAT] or typeof(delivered) not in [TYPE_INT, TYPE_FLOAT] or not is_finite(float(due)) or not is_finite(float(delivered)) or due < 0 or delivered < 0 or due != floor(due) or delivered != floor(delivered):
		return {}
	if (deal != "trade" and (due != 0 or delivered != 0)) or (deal == "trade" and (due < 1 or (delivered != 0 and delivered < due))):
		return {}
	return {"callChoice": call, "dealChoice": deal, "dueDay": int(due), "deliveredDay": int(delivered)}


static func offline_radio_state() -> Dictionary:
	ensure_loaded()
	var record := _offline_radio_record()
	var phase := "closed"
	if not record.is_empty():
		if record.callChoice == "":
			phase = "call"
		elif record.dealChoice == "":
			phase = "deal"
		elif record.dealChoice == "trade":
			phase = "delivered" if int(record.deliveredDay) > 0 else "waiting"
	var blocker := ""
	if kernel_materials_synced:
		blocker = "host"
	elif _scavenge_staging:
		blocker = "busy"
	elif day < 4:
		blocker = "too-early"
	else:
		var devices := Last100RoomDevices.ensure_devices(room_devices, built_room_ids)
		if not Last100RoomDevices.list_burning(devices).is_empty():
			blocker = "fire"
	return {"phase": phase, "blocker": blocker,
		"power": int(survival_chips.get("power", DEFAULT_SURVIVAL_CHIPS.power)),
		"water": int(survival_chips.get("water", DEFAULT_SURVIVAL_CHIPS.water)),
		"food": int(survival_chips.get("food", DEFAULT_SURVIVAL_CHIPS.food)),
		"callChoice": str(record.get("callChoice", "")), "dealChoice": str(record.get("dealChoice", "")),
		"dueDay": int(record.get("dueDay", 0)), "deliveredDay": int(record.get("deliveredDay", 0))}


static func choose_offline_radio(choice_id: String) -> Dictionary:
	ensure_loaded()
	var state := offline_radio_state()
	if not str(state.blocker).is_empty():
		return {"ok": false, "reason": state.blocker}
	var choice := choice_id.strip_edges()
	if (state.phase == "call" and choice not in ["open-call", "quiet-call"]) or (state.phase == "deal" and choice not in ["trade", "decline"]) or state.phase not in ["call", "deal"]:
		return {"ok": false, "reason": "invalid-choice"}
	var price := 2 if choice == "open-call" else (1 if choice == "quiet-call" else 0)
	if int(state.power) < price:
		return {"ok": false, "reason": "power"}
	if choice == "trade" and int(state.water) < 4:
		return {"ok": false, "reason": "water"}
	var before := {"flags": flags.duplicate(true), "chips": survival_chips.duplicate(true),
		"seeded": survival_chips_seeded, "deltas": last_chip_deltas.duplicate(true), "morale": morale}
	var record := _offline_radio_record()
	if state.phase == "call":
		bump_survival_chip("power", -price)
		if choice == "open-call":
			morale = clampf(morale + 2.0, 0.0, 100.0)
		record.callChoice = choice
	else:
		record.dealChoice = choice
		if choice == "trade":
			bump_survival_chip("water", -4)
			record.dueDay = day + 1
	flags[OFFLINE_RADIO_FLAG] = record
	if not save():
		flags = before.flags
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_chip_deltas = before.deltas
		morale = before.morale
		return {"ok": false, "reason": "save-failed"}
	return {"ok": true, "reason": ""}


const ANDROID_GENERATOR_FLAG := "manual-generator-v1"
const ANDROID_GENERATOR_POWER := 24
const ANDROID_GENERATOR_WEAR := 12
const ANDROID_GENERATOR_RESERVE := 96
const ANDROID_GENERATOR_DEVICE := "device.generator"


static func android_generator_state() -> Dictionary:
	ensure_loaded()
	ensure_room_devices()
	var raw: Variant = flags.get(ANDROID_GENERATOR_FLAG, {})
	var last_run: Dictionary = raw.duplicate(true) if raw is Dictionary else {}
	var device: Dictionary = room_devices.get("devices", {}).get(ANDROID_GENERATOR_DEVICE, {})
	var condition := float(device.get("maintenance", 0))
	var fuel := material_amount("fuel")
	var power := int(get_survival_chips().get("power", 0))
	var output := supply_room_output("room.generator", ANDROID_GENERATOR_POWER)
	var blocker := ""
	if kernel_materials_synced or _scavenge_staging:
		blocker = "unavailable"
	elif bool(device.get("onFire", false)):
		blocker = "fire"
	elif condition <= 0.0:
		blocker = "condition"
	elif fuel < 1:
		blocker = "fuel"
	elif power > ANDROID_GENERATOR_RESERVE - output:
		blocker = "reserve"
	return {"revision": _coerce_nonneg_int(last_run.get("revision", 0)), "lastRun": last_run,
		"condition": condition, "fuel": fuel, "power": power, "blocker": blocker, "output": output}


static func run_android_generator(expected_revision: int) -> Dictionary:
	ensure_loaded()
	var before := {"mats": materials.duplicate(true), "chips": survival_chips.duplicate(true),
		"seeded": survival_chips_seeded, "deltas": last_chip_deltas.duplicate(true),
		"devices": room_devices.duplicate(true), "flags": flags.duplicate(true), "morale": morale}
	var state := android_generator_state()
	if expected_revision != state.revision:
		return {"ok": false, "reason": "stale-run"}
	if state.blocker != "":
		return {"ok": false, "reason": state.blocker}
	add_material("fuel", -1)
	last_chip_deltas = {}
	bump_survival_chip("power", int(state.output))
	var revision := expected_revision + 1
	room_devices = Last100RoomDevices.record_manual_use(room_devices, ANDROID_GENERATOR_DEVICE,
		ANDROID_GENERATOR_WEAR, "manual-generator:%d" % revision, built_room_ids)
	var ignited: bool = room_devices.ignited.has(ANDROID_GENERATOR_DEVICE)
	if ignited:
		flags["flag.room-fire"] = true
		morale = clampf(morale - 2.0, 0.0, 100.0)
	var receipt := {"revision": revision, "day": day, "fuelSpent": 1,
		"powerProduced": int(state.output), "ignited": ignited}
	flags[ANDROID_GENERATOR_FLAG] = receipt
	if not save():
		materials = before.mats
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_chip_deltas = before.deltas
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		return {"ok": false, "reason": "save-failed"}
	return {"ok": true, "receipt": receipt.duplicate(true)}


static func advance_android_day(expected_day: int) -> Dictionary:
	ensure_loaded()
	if kernel_materials_synced or _scavenge_staging:
		return {"ok": false, "reason": "unavailable"}
	if expected_day != day:
		return {"ok": false, "reason": "stale-day"}
	var before := {"day": day, "chips": survival_chips.duplicate(true), "seeded": survival_chips_seeded,
		"deltas": last_chip_deltas.duplicate(true), "devices": room_devices.duplicate(true),
		"flags": flags.duplicate(true), "morale": morale, "attraction": attraction, "materials": materials.duplicate(true),
		"crisis": crisis_days, "outcome": run_outcome, "reason": run_outcome_reason, "endless": endless_mode}
	ensure_survival_chips()
	last_chip_deltas = {}
	var radio_delivery := {}
	var radio_record := _offline_radio_record()
	if not radio_record.is_empty() and radio_record.dealChoice == "trade" and int(radio_record.deliveredDay) == 0 and int(radio_record.dueDay) <= day + 1:
		bump_survival_chip("food", 4)
		radio_record.deliveredDay = day + 1
		flags[OFFLINE_RADIO_FLAG] = radio_record
		radio_delivery = {"food": 4, "day": day + 1}
	_reconcile_ventilation()
	_reconcile_water_treatment()
	_reconcile_hydroponics()
	var shift := ventilation_state()
	var water_shift := water_treatment_state()
	var food_shift := hydroponics_state()
	var active := bool(shift.active)
	if active:
		bump_survival_chip("power", -VENTILATION_POWER_COST)
		bump_survival_chip("air", int(shift.projected.airProduced))
	if water_shift.active:
		bump_survival_chip("power", -WATER_TREATMENT_POWER_COST)
		bump_survival_chip("water", int(water_shift.projected.waterProduced))
	if food_shift.active:
		bump_survival_chip("power", -HYDROPONICS_POWER_COST)
		bump_survival_chip("water", -HYDROPONICS_WATER_COST)
		bump_survival_chip("food", int(food_shift.projected.foodProduced))
	var support_bonuses := _apply_support_room_bonuses()
	var mouths := presentation_mouths()
	var needs := {"food": mouths * ADVANCE_FOOD_PER_MOUTH, "water": mouths * ADVANCE_WATER_PER_MOUTH,
		"air": mouths, "power": ADVANCE_POWER_DRAIN}
	var shortages := {}
	for key in needs:
		var available := int(survival_chips.get(key, 0))
		shortages[key] = maxi(0, int(needs[key]) - available)
		bump_survival_chip(key, -int(needs[key]))
	day += 1
	var wear := {}
	if active:
		wear["device.vent-heater"] = VENTILATION_SHIFT_WEAR
	if water_shift.active:
		wear["device.water-pumps"] = WATER_TREATMENT_SHIFT_WEAR
	var ignited := tick_room_devices(1, wear)
	var critical_shortages := int(int(shortages.get("food", 0)) > 0) + int(int(shortages.get("water", 0)) > 0) + int(int(shortages.get("air", 0)) > 0)
	if critical_shortages > 0:
		crisis_days += 1
		bump_morale(-6.0 * float(critical_shortages))
	else:
		crisis_days = 0
		if not has_room_fire():
			bump_morale(4.0)
	if crisis_days >= CRISIS_LIMIT_DAYS:
		run_outcome = "game_over"
		run_outcome_reason = "Three consecutive days of critical supply collapse — the bunker could no longer hold."
	elif morale <= 0.0:
		run_outcome = "game_over"
		run_outcome_reason = "Crew morale collapsed completely under bunker strain."
	elif not endless_mode and day >= VICTORY_TARGET_DAY and not has_room_fire() and crisis_days == 0:
		run_outcome = "victory"
		run_outcome_reason = "Day %d reached with clean air, water, and food — the shelter endured!" % VICTORY_TARGET_DAY
	var water_receipt := {"day": day, "operatorId": water_shift.operatorId, "active": water_shift.active,
		"operatorNameAtShift": str(water_shift.get("operatorName", "")),
		"blocker": water_shift.blocker, "waterProduced": int(water_shift.projected.waterProduced),
		"powerSpent": WATER_TREATMENT_POWER_COST if water_shift.active else 0,
		"waterNeeded": int(needs.water), "waterDelta": int(last_chip_deltas.get("water", 0)),
		"waterShortage": int(shortages.water)}
	var food_receipt := {"day": day, "operatorId": food_shift.operatorId, "active": food_shift.active,
		"operatorNameAtShift": str(food_shift.get("operatorName", "")),
		"blocker": food_shift.blocker, "foodProduced": int(food_shift.projected.foodProduced),
		"powerSpent": HYDROPONICS_POWER_COST if food_shift.active else 0,
		"waterSpent": HYDROPONICS_WATER_COST if food_shift.active else 0,
		"foodNeeded": int(needs.food), "foodDelta": int(last_chip_deltas.get("food", 0)),
		"foodShortage": int(shortages.food)}
	var receipt := {"day": day, "operatorId": shift.operatorId, "active": active,
		"operatorNameAtShift": str(shift.get("operatorName", "")),
		"blocker": shift.blocker, "airProduced": supply_room_output("room.ventilation", VENTILATION_AIR_OUTPUT) if active else 0,
		"powerSpent": VENTILATION_POWER_COST if active else 0,
		"deltas": last_chip_deltas.duplicate(true), "shortages": shortages, "ignited": ignited.duplicate(),
		"waterShift": water_receipt.duplicate(true), "foodShift": food_receipt.duplicate(true), "radioDelivery": radio_delivery.duplicate(true), "supportBonuses": support_bonuses.duplicate(true)}
	var raw: Variant = flags.get(VENTILATION_SHIFT_FLAG, {})
	var current: Dictionary = raw if raw is Dictionary else {}
	flags[VENTILATION_SHIFT_FLAG] = {"operatorId": str(current.get("operatorId", "")), "lastDay": receipt.duplicate(true)}
	var water_raw: Variant = flags.get(WATER_TREATMENT_SHIFT_FLAG, {})
	var water_current: Dictionary = water_raw if water_raw is Dictionary else {}
	flags[WATER_TREATMENT_SHIFT_FLAG] = {"operatorId": str(water_current.get("operatorId", "")), "lastDay": water_receipt.duplicate(true)}
	var food_raw: Variant = flags.get(HYDROPONICS_SHIFT_FLAG, {})
	var food_current: Dictionary = food_raw if food_raw is Dictionary else {}
	flags[HYDROPONICS_SHIFT_FLAG] = {"operatorId": str(food_current.get("operatorId", "")), "lastDay": food_receipt.duplicate(true)}
	if not save():
		day = before.day
		survival_chips = before.chips
		survival_chips_seeded = before.seeded
		last_chip_deltas = before.deltas
		room_devices = before.devices
		flags = before.flags
		morale = before.morale
		attraction = before.attraction
		materials = before.materials
		crisis_days = before.crisis
		run_outcome = before.outcome
		run_outcome_reason = before.reason
		endless_mode = before.endless
		return {"ok": false, "reason": "save-failed"}
	return {"ok": true, "reason": "", "day": day, "blocker": shift.blocker,
		"deltas": receipt.deltas.duplicate(true), "shortages": shortages.duplicate(true),
		"ignited": ignited.duplicate(), "shift": receipt.duplicate(true), "waterShift": water_receipt.duplicate(true), "foodShift": food_receipt.duplicate(true), "radioDelivery": radio_delivery.duplicate(true), "supportBonuses": support_bonuses}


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
		if not OS.has_feature("android") and not ignited.is_empty():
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


static func tick_room_devices(days: int = 1, android_wear: Variant = null) -> Array:
	ensure_loaded()
	ensure_room_devices()
	var stepped := Last100RoomDevices.tick(room_devices, days, day, built_room_ids, android_wear)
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
	var cleared: Array = result.get("cleared", []) if result.get("cleared", []) is Array else []
	if not cleared.is_empty():
		room_devices = result
		if Last100RoomDevices.list_burning(room_devices).is_empty():
			flags.erase("flag.room-fire")
		else:
			flags["flag.room-fire"] = true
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


static func pending_fire_or_wear_incident(restock_demo_kit: bool = true) -> Dictionary:
	ensure_loaded()
	ensure_room_devices()
	var incident := Last100RoomDevices.build_fire_incident(room_devices)
	if incident.is_empty():
		return {}
	room_devices["lastIncidentDeviceId"] = str(incident.get("deviceId", ""))
	if restock_demo_kit and str(incident.get("eventId", "")) == "event.room-fire":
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
	if crisis_days > 0 and run_outcome.is_empty():
		alerts.append({"text": "CRISIS DAY %d/%d — Resupply Food/Water/Air or the bunker falls!" % [crisis_days, CRISIS_LIMIT_DAYS], "severity": "critical"})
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


static func get_crew_leader() -> Dictionary:
	ensure_loaded()
	return _find_roster_member(crew_leader_id).duplicate(true)


static func set_crew_leader(id: String) -> bool:
	ensure_loaded()
	if _find_roster_member(id).is_empty():
		return false
	var previous_id := crew_leader_id
	crew_leader_id = id
	if save():
		return true
	crew_leader_id = previous_id
	return false


static func commit_founding_policy() -> Dictionary:
	## A legacy save without the marker must never receive a retroactive grant.
	ensure_loaded()
	var raw: Variant = flags.get(FOUNDING_POLICY_FLAG, {})
	if not (raw is Dictionary) or (raw as Dictionary).get("status", "") != "pending":
		return {"ok": true, "reason": ""}
	var leader := get_crew_leader()
	if leader.is_empty():
		return {"ok": false, "reason": "Choose a leader first."}
	var role := str(leader.get("roleTag", "")).strip_edges().to_lower()
	if role != "repair" and role != "scavenge":
		return {"ok": false, "reason": "Choose a repair expert or a generalist leader."}
	ensure_survival_chips()
	if role == "repair" and int(survival_chips.get("food", 0)) < 2:
		return {"ok": false, "reason": "Repair leadership requires 2 food."}
	if role == "scavenge" and int(survival_chips.get("power", 0)) < 2:
		return {"ok": false, "reason": "Supply leadership requires 2 power."}
	var old_chips := survival_chips.duplicate(true)
	var old_materials := materials.duplicate(true)
	var old_flags := flags.duplicate(true)
	var old_deltas := last_chip_deltas.duplicate(true)
	var old_seeded := survival_chips_seeded
	# Lock the actual starting values before later HUD snapshots can seed them.
	survival_chips_seeded = true
	if role == "repair":
		bump_survival_chip("food", -2)
		add_material("spare-parts", 1)
	else:
		bump_survival_chip("food", 2)
		bump_survival_chip("power", -2)
	flags[FOUNDING_POLICY_FLAG] = {"status": "committed", "role": role, "leaderId": crew_leader_id}
	if not save():
		survival_chips = old_chips
		materials = old_materials
		flags = old_flags
		last_chip_deltas = old_deltas
		survival_chips_seeded = old_seeded
		return {"ok": false, "reason": "The founding choice could not be saved. Try again."}
	return {"ok": true, "reason": ""}


static func _find_roster_member(id: String) -> Dictionary:
	if id.is_empty():
		return {}
	for person in crew_roster:
		if person is Dictionary and str(person.get("id", "")) == id:
			return person
	return {}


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


const DORMITORY_FLAG := "dormitory-v1"
const DORMITORY_UPGRADE_COST := {"wood": 4, "metal": 2}
const DORMITORY_COSTS := [{"wood": 4, "metal": 2}, {"wood": 6, "metal": 5, "construction-material": 5}, {"wood": 10, "metal": 14, "construction-material": 10}]
const DORMITORY_CAPACITIES := [4, 6, 10, 20]


static func dormitory_state() -> Dictionary:
	ensure_loaded()
	var raw: Variant = flags.get(DORMITORY_FLAG, {})
	var data: Dictionary = raw if raw is Dictionary else {}
	var legacy_level := 1 if data.get("upgraded", false) == true else 0
	var level := clampi(int(data.get("level", legacy_level)), 0, 3)
	var upgraded := level > 0
	var capacity: int = DORMITORY_CAPACITIES[level]
	var source: Variant = data.get("beds", [])
	var beds: Array[String] = []
	var counts := {}
	for row in crew_roster:
		if row is Dictionary:
			var id := str(row.get("id", "")).strip_edges()
			if id != "":
				counts[id] = int(counts.get(id, 0)) + 1
	var assigned := {}
	for slot in range(capacity):
		var id := ""
		if source is Array and slot < source.size() and source[slot] is String:
			id = str(source[slot]).strip_edges()
		if id == "" or int(counts.get(id, 0)) != 1 or assigned.has(id):
			id = ""
		else:
			assigned[id] = true
		beds.append(id)
	return {"capacity": capacity, "beds": beds, "upgraded": upgraded, "level": level}


static func set_dormitory_bed(slot: int, resident_id: String) -> bool:
	ensure_loaded()
	if _scavenge_staging:
		return false
	var state := dormitory_state()
	var beds: Array = state["beds"]
	if slot < 0 or slot >= beds.size():
		return false
	var id := resident_id.strip_edges()
	if id != "":
		var matches := 0
		for row in crew_roster:
			if row is Dictionary and str(row.get("id", "")).strip_edges() == id:
				matches += 1
		if matches != 1:
			return false
		for i in range(beds.size()):
			if str(beds[i]) == id:
				beds[i] = ""
	beds[slot] = id
	var old_flags := flags.duplicate(true)
	flags[DORMITORY_FLAG] = {"upgraded": state["upgraded"], "level": state["level"], "beds": beds.duplicate()}
	if not save():
		flags = old_flags
		return false
	return true


static func upgrade_dormitory() -> bool:
	ensure_loaded()
	if _scavenge_staging:
		return false
	var state := dormitory_state()
	var level: int = state["level"]
	if level >= 3 or not can_afford(DORMITORY_COSTS[level]):
		return false
	var old_flags := flags.duplicate(true)
	var old_materials := materials.duplicate(true)
	var old_chips := survival_chips.duplicate(true)
	var old_seeded := survival_chips_seeded
	var old_deltas := last_chip_deltas.duplicate(true)
	if not spend_materials(DORMITORY_COSTS[level]):
		return false
	var beds: Array = state["beds"]
	while beds.size() < DORMITORY_CAPACITIES[level + 1]:
		beds.append("")
	flags[DORMITORY_FLAG] = {"upgraded": true, "level": level + 1, "beds": beds}
	if not save():
		flags = old_flags
		materials = old_materials
		survival_chips = old_chips
		survival_chips_seeded = old_seeded
		last_chip_deltas = old_deltas
		return false
	return true


static func _reconcile_dormitory(clear_assignments: bool = false) -> void:
	if not flags.has(DORMITORY_FLAG):
		return
	var state := dormitory_state()
	var beds: Array = state["beds"]
	if clear_assignments:
		for i in range(beds.size()):
			beds[i] = ""
	flags[DORMITORY_FLAG] = {"upgraded": state["upgraded"], "level": state["level"], "beds": beds}


static func set_crew_roster(roster: Array, keep_leader: bool = true) -> void:
	## Replace the full presentation founding roster. Never writes the kernel.
	ensure_loaded()
	var previous_roster := crew_roster.duplicate(true)
	var previous_leader := crew_leader_id
	var previous_flags := flags.duplicate(true)
	var old_vent_id := str(ventilation_state().operatorId)
	var old_water_id := str(water_treatment_state().operatorId)
	var old_food_id := str(hydroponics_state().operatorId)
	var explicit_ids := {}
	crew_roster = []
	for row in roster:
		if typeof(row) != TYPE_DICTIONARY:
			continue
		var person := _normalize_bewohner(row as Dictionary)
		var supplied_id := str(person.get("id", ""))
		if supplied_id == "":
			person["id"] = "bewohner.%s" % str(crew_roster.size() + 1)
		else:
			explicit_ids[supplied_id] = true
		crew_roster.append(person)
	if not keep_leader or _find_roster_member(crew_leader_id).is_empty():
		crew_leader_id = ""
	_reconcile_dormitory(not keep_leader)
	_reconcile_ventilation(not keep_leader or old_vent_id.is_empty() or not explicit_ids.has(old_vent_id))
	_reconcile_water_treatment(not keep_leader or old_water_id.is_empty() or not explicit_ids.has(old_water_id))
	_reconcile_hydroponics(not keep_leader or old_food_id.is_empty() or not explicit_ids.has(old_food_id))
	# Generated replacement IDs cannot inherit an old person's bed.
	if keep_leader and flags.has(DORMITORY_FLAG):
		var state := dormitory_state()
		var beds: Array = state["beds"]
		for i in range(beds.size()):
			if str(beds[i]) != "" and not explicit_ids.has(str(beds[i])):
				beds[i] = ""
		flags[DORMITORY_FLAG] = {"upgraded": state["upgraded"], "level": state["level"], "beds": beds}
	if not save():
		crew_roster = previous_roster
		crew_leader_id = previous_leader
		flags = previous_flags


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
	if _scavenge_staging:
		return {}
	var old_roster := crew_roster.duplicate(true)
	var old_flags := flags.duplicate(true)
	var person := _normalize_bewohner(raw)
	var id := str(person.get("id", ""))
	var generated := id == ""
	var prior_vent_id := str(ventilation_state().operatorId)
	var prior_water_id := str(water_treatment_state().operatorId)
	var prior_food_id := str(hydroponics_state().operatorId)
	if id == "":
		var sequence := crew_roster.size() + 1
		id = "bewohner.%s" % str(sequence)
		while not _find_roster_member(id).is_empty():
			sequence += 1
			id = "bewohner.%s" % str(sequence)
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
	_reconcile_ventilation(generated and id == prior_vent_id)
	_reconcile_water_treatment(generated and id == prior_water_id)
	_reconcile_hydroponics(generated and id == prior_food_id)
	if not save():
		crew_roster = old_roster
		flags = old_flags
		return {}
	return person.duplicate(true)


static func remove_bewohner(id: String) -> bool:
	ensure_loaded()
	var target := str(id).strip_edges()
	if target == "":
		return false
	for i in range(crew_roster.size()):
		var row: Variant = crew_roster[i]
		if row is Dictionary and str((row as Dictionary).get("id", "")) == target:
			var old_roster := crew_roster.duplicate(true)
			var old_leader := crew_leader_id
			var old_flags := flags.duplicate(true)
			crew_roster.remove_at(i)
			if crew_leader_id == target:
				crew_leader_id = ""
			_reconcile_dormitory()
			var raw_shift: Variant = flags.get(VENTILATION_SHIFT_FLAG, {})
			var removed_operator := raw_shift is Dictionary and str(raw_shift.get("operatorId", "")) == target
			_reconcile_ventilation(removed_operator)
			var raw_water: Variant = flags.get(WATER_TREATMENT_SHIFT_FLAG, {})
			var removed_water := raw_water is Dictionary and str(raw_water.get("operatorId", "")) == target
			_reconcile_water_treatment(removed_water)
			var raw_food: Variant = flags.get(HYDROPONICS_SHIFT_FLAG, {})
			var removed_food := raw_food is Dictionary and str(raw_food.get("operatorId", "")) == target
			_reconcile_hydroponics(removed_food)
			if not save():
				crew_roster = old_roster
				crew_leader_id = old_leader
				flags = old_flags
				return false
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
	# Older saves represented the lead with the first roster entry. A saved empty
	# ID represents a crew draft that has yet to select its leader.
	var legacy_lead := str(crew_roster[0].get("id", "")) if not crew_roster.is_empty() else ""
	crew_leader_id = str(data.get("crewLeaderId", legacy_lead))
	if not crew_leader_id.is_empty() and _find_roster_member(crew_leader_id).is_empty():
		crew_leader_id = legacy_lead
	attraction = maxf(0.0, _coerce_nonneg_float(data.get("attraction", 0.0)))
	morale = clampf(_coerce_nonneg_float(data.get("morale", 50.0), 50.0), 0.0, 100.0)
	day = maxi(1, _coerce_nonneg_int(data.get("day", 1), 1))
	bunker_scar_level = clampi(
		_coerce_nonneg_int(data.get("bunkerScarLevel", data.get("bunker_scar_level", 0))),
		0,
		SCAR_MAX
	)
	crisis_days = _coerce_nonneg_int(data.get("crisisDays", data.get("crisis_days", 0)))
	run_outcome = str(data.get("runOutcome", data.get("run_outcome", "")))
	run_outcome_reason = str(data.get("runOutcomeReason", data.get("run_outcome_reason", "")))
	endless_mode = bool(data.get("endlessMode", data.get("endless_mode", false)))
	var flags_raw: Variant = data.get("flags", {})
	flags = (flags_raw as Dictionary).duplicate(true) if flags_raw is Dictionary else {}
	_reconcile_ventilation()
	_reconcile_water_treatment()
	_reconcile_hydroponics()
	streak = _coerce_nonneg_int(data.get("streak", 0))
	best_streak = maxi(streak, _coerce_nonneg_int(data.get("bestStreak", data.get("best_streak", 0))))
	goals_rotation = _coerce_nonneg_int(data.get("goalsRotation", data.get("goals_rotation", 0)))
	goals_completed = {}
	var runs_raw: Variant = data.get("scavengeRuns", {})
	scavenge_runs = (runs_raw as Dictionary).duplicate(true) if runs_raw is Dictionary else {}
	var ruin_raw: Variant = data.get("ruinRuns", {})
	ruin_runs = (ruin_raw as Dictionary).duplicate(true) if ruin_raw is Dictionary else {}
	var cache_raw: Variant = data.get("cacheRuns", {})
	cache_runs = (cache_raw as Dictionary).duplicate(true) if cache_raw is Dictionary else {}
	var raid_raw: Variant = data.get("raidRuns", {})
	raid_runs = (raid_raw as Dictionary).duplicate(true) if raid_raw is Dictionary else {}
	var power_raw: Variant = data.get("powerRuns", {})
	power_runs = (power_raw as Dictionary).duplicate(true) if power_raw is Dictionary else {}
	var convoy_raw: Variant = data.get("convoyRuns", {})
	convoy_runs = (convoy_raw as Dictionary).duplicate(true) if convoy_raw is Dictionary else {}
	var unlocked_raw: Variant = data.get("convoyUnlockedVehicles", ["buggy-mk1"])
	convoy_unlocked_vehicles = ["buggy-mk1"]
	if unlocked_raw is Array:
		for item in unlocked_raw:
			var vid := str(item)
			if Last100ConvoyRunRules.VEHICLES.has(vid) and not convoy_unlocked_vehicles.has(vid):
				convoy_unlocked_vehicles.append(vid)
	var sel_vid := str(data.get("convoySelectedVehicle", "buggy-mk1"))
	convoy_selected_vehicle = sel_vid if convoy_unlocked_vehicles.has(sel_vid) else "buggy-mk1"
	convoy_clean_runs = _coerce_nonneg_int(data.get("convoyCleanRuns", 0))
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


static func continue_endless() -> bool:
	ensure_loaded()
	endless_mode = true
	run_outcome = ""
	run_outcome_reason = ""
	return save()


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


static func convoy_is_vehicle_unlocked(vehicle_id: String) -> bool:
	ensure_loaded()
	return convoy_unlocked_vehicles.has(vehicle_id)


static func convoy_select_vehicle(vehicle_id: String) -> Dictionary:
	ensure_loaded()
	if not convoy_unlocked_vehicles.has(vehicle_id):
		return {"ok": false, "error": "vehicle-locked"}
	convoy_selected_vehicle = vehicle_id
	save()
	return {"ok": true, "vehicleId": convoy_selected_vehicle}


static func convoy_purchase_vehicle(vehicle_id: String) -> Dictionary:
	ensure_loaded()
	if not Last100ConvoyRunRules.VEHICLES.has(vehicle_id):
		return {"ok": false, "error": "unknown-vehicle"}
	if convoy_unlocked_vehicles.has(vehicle_id):
		convoy_selected_vehicle = vehicle_id
		save()
		return {"ok": true, "alreadyUnlocked": true, "vehicleId": vehicle_id}
	var spec: Dictionary = Last100ConvoyRunRules.get_vehicle(vehicle_id)
	if str(spec.get("unlockMode", "")) != "gold":
		return {"ok": false, "error": "not-purchasable-with-gold"}
	var cost: int = int(spec.get("goldCost", 0))
	var chips: Dictionary = get_survival_chips()
	var current_gold: int = int(chips.get("gold", 0))
	if current_gold < cost:
		return {"ok": false, "error": "insufficient-gold", "needed": cost, "have": current_gold}
	survival_chips["gold"] = current_gold - cost
	survival_chips_seeded = true
	last_chip_deltas["gold"] = -cost
	convoy_unlocked_vehicles.append(vehicle_id)
	convoy_selected_vehicle = vehicle_id
	save()
	return {"ok": true, "vehicleId": vehicle_id, "goldSpent": cost, "goldLeft": survival_chips["gold"]}


static func convoy_can_afford_power(vehicle_id: String) -> bool:
	ensure_loaded()
	var spec: Dictionary = Last100ConvoyRunRules.get_vehicle(vehicle_id)
	var cost: int = int(spec.get("powerCost", 6))
	return int(get_survival_chips().get("power", 0)) >= cost


static func convoy_spend_power(vehicle_id: String) -> Dictionary:
	ensure_loaded()
	var spec: Dictionary = Last100ConvoyRunRules.get_vehicle(vehicle_id)
	var cost: int = int(spec.get("powerCost", 6))
	var chips: Dictionary = get_survival_chips()
	var current_power: int = int(chips.get("power", 0))
	if current_power < cost:
		return {"ok": false, "error": "insufficient-power", "needed": cost, "have": current_power}
	survival_chips["power"] = current_power - cost
	survival_chips_seeded = true
	last_chip_deltas["power"] = -cost
	save()
	return {"ok": true, "powerSpent": cost, "powerLeft": survival_chips["power"]}


static func convoy_record_run(run_id: String, result: Dictionary, apply_rewards_offline: bool = true) -> Dictionary:
	ensure_loaded()
	if run_id.strip_edges() == "":
		return {"ok": false, "error": "invalid-run-id"}
	if convoy_runs.has(run_id):
		return {"ok": true, "duplicate": true, "receipt": (convoy_runs[run_id] as Dictionary).duplicate(true)}
	var summary_raw: Variant = result.get("summary", {})
	var summary: Dictionary = summary_raw if summary_raw is Dictionary else {}
	var clean_finish: bool = bool(summary.get("cleanFinish", false))
	var newly_unlocked: Array = []
	if clean_finish:
		convoy_clean_runs += 1
		var vanguard_spec: Dictionary = Last100ConvoyRunRules.get_vehicle("iron-vanguard")
		if convoy_clean_runs >= int(vanguard_spec.get("achievementRuns", 3)) and not convoy_unlocked_vehicles.has("iron-vanguard"):
			convoy_unlocked_vehicles.append("iron-vanguard")
			newly_unlocked.append("iron-vanguard")
	var granted: Dictionary = {}
	if apply_rewards_offline:
		var rewards_raw: Variant = result.get("rewards", [])
		if rewards_raw is Array:
			for row in rewards_raw:
				if typeof(row) != TYPE_DICTIONARY:
					continue
				var res_name := str((row as Dictionary).get("resource", ""))
				var amount: int = int((row as Dictionary).get("amount", 0))
				if res_name != "" and amount > 0:
					materials[res_name] = int(materials.get(res_name, 0)) + amount
					granted[res_name] = int(granted.get(res_name, 0)) + amount
		last_mats_gained = granted.duplicate(true)
	var receipt := {
		"runId": run_id,
		"status": "committed",
		"seed": str(result.get("seed", "")),
		"vehicleId": str(result.get("vehicleId", convoy_selected_vehicle)),
		"score": int(result.get("score", 0)),
		"cleanFinish": clean_finish,
		"rewards": granted,
		"newlyUnlocked": newly_unlocked,
		"transcriptDigest": str(result.get("transcriptDigest", "")),
		"resultDigest": str(result.get("resultDigest", "")),
		"appliedToKernel": false,
	}
	convoy_runs[run_id] = receipt
	var saved: bool = save()
	return {"ok": saved, "duplicate": false, "receipt": receipt.duplicate(true), "newlyUnlocked": newly_unlocked}
