class_name Last100RoomDevices
extends RefCounted
## Presentation-only room equipment maintenance → fire-risk loop.
## Mirrors games/the-last-100/presentation/roomDevices.js. appliedToKernel false.

const APPLIED_TO_KERNEL := false
const EXTINGUISHER_ITEM_ID := "item.tool.fire-extinguisher"

## Warm starters + expandable bays with fire-prone gear.
## Wear rates tuned so Advance shows wear in ~2 ticks and fire by ~3–4 (<2 min loop).
const DEVICE_CATALOG := [
	{
		"id": "device.generator",
		"roomId": "room.generator",
		"label": "Generator",
		"startingPresent": true,
		"wearPerDay": 32,
		"useWear": 28,
		"fireBias": 1.2,
	},
	{
		"id": "device.water-pumps",
		"roomId": "room.water-treatment",
		"label": "Water pumps",
		"startingPresent": true,
		"wearPerDay": 22,
		"useWear": 18,
		"fireBias": 0.7,
	},
	{
		"id": "device.vent-heater",
		"roomId": "room.ventilation",
		"label": "Vent heater",
		"startingPresent": true,
		"wearPerDay": 26,
		"useWear": 20,
		"fireBias": 1.0,
	},
	{
		"id": "device.workshop-bench",
		"roomId": "room.workshop",
		"label": "Workshop bench",
		"startingPresent": false,
		"wearPerDay": 24,
		"useWear": 22,
		"fireBias": 0.9,
	},
	{
		"id": "device.canteen-cooker",
		"roomId": "room.canteen",
		"label": "Canteen cooker",
		"startingPresent": false,
		"wearPerDay": 30,
		"useWear": 26,
		"fireBias": 1.3,
	},
	{
		"id": "device.clinic-sterilizer",
		"roomId": "room.clinic",
		"label": "Clinic sterilizer",
		"startingPresent": false,
		"wearPerDay": 20,
		"useWear": 16,
		"fireBias": 0.8,
	},
	{
		"id": "device.security-terminal",
		"roomId": "room.security",
		"label": "Security terminal",
		"startingPresent": false,
		"wearPerDay": 16,
		"useWear": 14,
		"fireBias": 0.6,
	},
]

## Maintenance below this reads as failing (HUD caution + Incident wear).
const FAILING_MAINTENANCE := 55.0
## At or below this, ignition is forced so the fire loop is playable without RNG stalls.
const FORCE_IGNITE_MAINTENANCE := 20.0

const USE_TAGS_BY_GAME := {
	"power-balance": ["device.generator"],
	"pipe-patch": ["device.water-pumps", "device.vent-heater"],
	"cache-crack": ["device.security-terminal"],
}

## Rooms that get a wall extinguisher prop when their device bay is active.
const EXTINGUISHER_ROOMS := [
	"room.generator",
	"room.water-treatment",
	"room.ventilation",
	"room.workshop",
	"room.canteen",
	"room.clinic",
	"room.security",
]


static func create_state(built_room_ids: Array = []) -> Dictionary:
	return ensure_devices({"schemaVersion": 1, "appliedToKernel": false, "devices": {}, "lastIncidentDeviceId": ""}, built_room_ids)


static func ensure_devices(state: Dictionary, built_room_ids: Array = []) -> Dictionary:
	var next: Dictionary = state.duplicate(true) if not state.is_empty() else {}
	if not next.has("devices") or not (next["devices"] is Dictionary):
		next["devices"] = {}
	next["schemaVersion"] = 1
	next["appliedToKernel"] = false
	if not next.has("lastIncidentDeviceId"):
		next["lastIncidentDeviceId"] = ""
	var devices: Dictionary = next["devices"]
	var active_ids: Dictionary = {}
	for entry in DEVICE_CATALOG:
		var room_id: String = str(entry["roomId"])
		var device_id: String = str(entry["id"])
		var starting: bool = bool(entry["startingPresent"])
		if not _room_active(room_id, built_room_ids, starting):
			if devices.has(device_id):
				devices.erase(device_id)
			continue
		active_ids[device_id] = true
		if not devices.has(device_id):
			devices[device_id] = _fresh_device(entry)
		else:
			var row: Dictionary = devices[device_id]
			row["id"] = device_id
			row["roomId"] = room_id
			row["label"] = str(entry["label"])
			row["maintenance"] = clampf(float(row.get("maintenance", 100)), 0.0, 100.0)
			row["fireRisk"] = clampf(float(row.get("fireRisk", 0)), 0.0, 100.0)
			row["onFire"] = bool(row.get("onFire", false))
			row["appliedToKernel"] = false
			devices[device_id] = row
	next["devices"] = devices
	return next


static func tick(state: Dictionary, days: int, day: int, built_room_ids: Array = [], android_wear: Variant = null) -> Dictionary:
	var next := ensure_devices(state, built_room_ids)
	var ignited: Array = []
	var steps: int = maxi(0, days)
	var devices: Dictionary = next["devices"]
	for d in range(steps):
		for device_id in devices.keys():
			var device: Dictionary = devices[device_id]
			var entry := _catalog_entry(str(device_id))
			if entry.is_empty():
				continue
			if bool(device.get("onFire", false)):
				device["maintenance"] = clampf(float(device.get("maintenance", 0)) - 12.0, 0.0, 100.0)
				_recompute_fire_risk(device, entry)
				devices[device_id] = device
				continue
			var wear := float(entry["wearPerDay"])
			if android_wear is Dictionary:
				wear = float(android_wear.get(device_id, 0.0))
			if wear <= 0.0:
				continue
			device["maintenance"] = clampf(float(device.get("maintenance", 100)) - wear, 0.0, 100.0)
			_recompute_fire_risk(device, entry)
			if _maybe_ignite(device, entry, "%s:%s" % [str(day + d), device_id]):
				ignited.append(device_id)
				next["lastIncidentDeviceId"] = device_id
			devices[device_id] = device
	next["devices"] = devices
	next["ignited"] = ignited
	return next


static func record_workshop_craft(state: Dictionary, day: int, built_room_ids: Array = []) -> Dictionary:
	return record_manual_use(state, "device.workshop-bench", 12.0, "craft:%s" % day, built_room_ids)


static func record_manual_use(state: Dictionary, id: String, wear: float, attempt: String, built_room_ids: Array = []) -> Dictionary:
	var next := ensure_devices(state, built_room_ids)
	var devices: Dictionary = next["devices"]
	next["ignited"] = []
	if not devices.has(id):
		return next
	var device: Dictionary = devices[id]
	if bool(device.get("onFire", false)):
		return next
	var entry := _catalog_entry(id)
	device["maintenance"] = clampf(float(device.get("maintenance", 100)) - wear, 0.0, 100.0)
	_recompute_fire_risk(device, entry)
	if _maybe_ignite(device, entry, attempt):
		next["ignited"] = [id]
		next["lastIncidentDeviceId"] = id
	devices[id] = device
	return next


static func record_use(state: Dictionary, game_id: String, built_room_ids: Array = []) -> Dictionary:
	var next := ensure_devices(state, built_room_ids)
	var device_ids: Array = USE_TAGS_BY_GAME.get(game_id, [])
	var ignited: Array = []
	var devices: Dictionary = next["devices"]
	for device_id in device_ids:
		if not devices.has(device_id):
			continue
		var device: Dictionary = devices[device_id]
		var entry := _catalog_entry(str(device_id))
		if entry.is_empty():
			continue
		device["maintenance"] = clampf(float(device.get("maintenance", 100)) - float(entry["useWear"]), 0.0, 100.0)
		_recompute_fire_risk(device, entry)
		if _maybe_ignite(device, entry, "use:%s:%s" % [game_id, device_id]):
			ignited.append(device_id)
			next["lastIncidentDeviceId"] = device_id
		devices[device_id] = device
	next["devices"] = devices
	next["ignited"] = ignited
	return next


static func list_burning(state: Dictionary) -> Array:
	var out: Array = []
	var devices: Dictionary = state.get("devices", {}) if state.get("devices", {}) is Dictionary else {}
	for device_id in devices.keys():
		var row: Dictionary = devices[device_id]
		if bool(row.get("onFire", false)):
			out.append(row)
	return out


static func list_failing(state: Dictionary) -> Array:
	var out: Array = []
	var devices: Dictionary = state.get("devices", {}) if state.get("devices", {}) is Dictionary else {}
	for device_id in devices.keys():
		var row: Dictionary = devices[device_id]
		if bool(row.get("onFire", false)):
			continue
		if float(row.get("maintenance", 100)) < FAILING_MAINTENANCE:
			out.append(row)
	return out


static func alert_lines(state: Dictionary) -> Array:
	var alerts: Array = []
	for row in list_burning(state):
		alerts.append({
			"text": "FIRE — %s in %s · open Incident" % [str(row.get("label", "device")), _short_room(str(row.get("roomId", "")))],
			"severity": "critical",
		})
	for row in list_failing(state):
		var maint: int = int(round(float(row.get("maintenance", 100))))
		var wear: int = 100 - maint
		alerts.append({
			"text": "Wear %s%% — %s (maint %s)" % [str(wear), str(row.get("label", "device")), str(maint)],
			"severity": "caution",
		})
	return alerts


## Compact bunker readout: "FIRE Gen" or "Gen 68% · Pumps 88% · Vent 74%".
static func status_line(state: Dictionary) -> String:
	var burning := list_burning(state)
	if not burning.is_empty():
		var bits: PackedStringArray = PackedStringArray()
		for row in burning:
			bits.append("FIRE %s" % _short_label(str(row.get("label", "device"))))
		return " · ".join(bits)
	var devices: Dictionary = state.get("devices", {}) if state.get("devices", {}) is Dictionary else {}
	var bits2: PackedStringArray = PackedStringArray()
	for device_id in ["device.generator", "device.water-pumps", "device.vent-heater"]:
		if not devices.has(device_id):
			continue
		var row: Dictionary = devices[device_id]
		var maint: int = int(round(float(row.get("maintenance", 100))))
		bits2.append("%s %s%%" % [_short_label(str(row.get("label", device_id))), str(maint)])
	if bits2.is_empty():
		return ""
	return "Gear: " + " · ".join(bits2)


static func extinguish(state: Dictionary, room_id: String = "", device_id: String = "", built_room_ids: Array = []) -> Dictionary:
	var next := ensure_devices(state, built_room_ids)
	var cleared: Array = []
	var devices: Dictionary = next["devices"]
	for id in devices.keys():
		var device: Dictionary = devices[id]
		if not bool(device.get("onFire", false)):
			continue
		if device_id != "" and str(device.get("id", "")) != device_id:
			continue
		if room_id != "" and str(device.get("roomId", "")) != room_id:
			continue
		device["onFire"] = false
		device["fireRisk"] = clampf(float(device.get("fireRisk", 0)) - 50.0, 0.0, 100.0)
		# Keep extinguished gear below FAILING_MAINTENANCE so guidance still prompts repair,
		# while preventing immediate next-day forced re-ignition.
		device["maintenance"] = clampf(maxf(42.0, float(device.get("maintenance", 0)) + 10.0), 0.0, 100.0)
		_recompute_fire_risk(device, _catalog_entry(str(id)))
		devices[id] = device
		cleared.append(id)
	next["devices"] = devices
	next["cleared"] = cleared
	next["appliedToKernel"] = false
	return next


static func service(state: Dictionary, device_id: String, built_room_ids: Array = []) -> Dictionary:
	var next := ensure_devices(state, built_room_ids)
	var devices: Dictionary = next["devices"]
	if not devices.has(device_id):
		next["ok"] = false
		return next
	var device: Dictionary = devices[device_id]
	if bool(device.get("onFire", false)):
		next["ok"] = false
		next["reason"] = "on-fire"
		return next
	device["maintenance"] = 100.0
	device["fireRisk"] = 0.0
	devices[device_id] = device
	next["devices"] = devices
	next["ok"] = true
	next["deviceId"] = device_id
	next["appliedToKernel"] = false
	return next


static func force_wear(state: Dictionary, device_id: String, amount: float, built_room_ids: Array = []) -> Dictionary:
	var next := ensure_devices(state, built_room_ids)
	var devices: Dictionary = next["devices"]
	if not devices.has(device_id):
		return next
	var device: Dictionary = devices[device_id]
	var entry := _catalog_entry(device_id)
	device["maintenance"] = clampf(float(device.get("maintenance", 100)) - amount, 0.0, 100.0)
	_recompute_fire_risk(device, entry)
	devices[device_id] = device
	next["devices"] = devices
	return next


static func _is_plural_label(label: String) -> bool:
	return label.strip_edges().to_lower().ends_with("s")


static func build_fire_incident(state: Dictionary) -> Dictionary:
	var burning := list_burning(state)
	if not burning.is_empty():
		var row: Dictionary = burning[0]
		var label := str(row.get("label", "Device"))
		var plural := _is_plural_label(label)
		return {
			"eventId": "event.room-fire",
			"title": "%s on fire" % label,
			"prompt": "%s in %s %s burning. Use a fire extinguisher from loot, or spend spare parts on a foam jury-rig. Leaving it spreads smoke and draws attention." % [
				label,
				_short_room(str(row.get("roomId", ""))),
				"are" if plural else "is",
			],
			"severity": "critical",
			"polarity": "negative",
			"appliedToKernel": false,
			"deviceId": str(row.get("id", "")),
			"roomId": str(row.get("roomId", "")),
			"choices": [
				{
					"id": "extinguish-item",
					"label": "Use fire extinguisher",
					"hint": "Spend one extinguisher item. Clears the fire.",
					"immediateTags": ["fire-extinguished", "extinguisher-spend"],
					"delayed": [],
				},
				{
					"id": "extinguish-parts",
					"label": "Jury-rig foam (spare parts)",
					"hint": "Spend 1 spare part. Clears the fire.",
					"immediateTags": ["fire-extinguished", "spare-parts-spend"],
					"delayed": [],
				},
				{
					"id": "let-burn",
					"label": "Seal the bay and wait",
					"hint": "Morale drop. Attraction rises.",
					"immediateTags": ["fire-ignored", "morale-down", "attraction-up"],
					"delayed": [{"afterDays": 1, "tags": ["infrastructure-damage"]}],
				},
			],
		}
	var failing := list_failing(state)
	if not failing.is_empty():
		var worn: Dictionary = failing[0]
		var label := str(worn.get("label", "Device"))
		var plural := _is_plural_label(label)
		return {
			"eventId": "event.device-wear",
			"title": "%s %s service" % [label, "need" if plural else "needs"],
			"prompt": "%s %s wearing down (maintenance %s). Service %s with spare parts before fire risk spikes, or keep running %s hot." % [
				label,
				"are" if plural else "is",
				str(int(round(float(worn.get("maintenance", 0))))),
				"them" if plural else "it",
				"them" if plural else "it",
			],
			"severity": "moderate",
			"polarity": "negative",
			"appliedToKernel": false,
			"deviceId": str(worn.get("id", "")),
			"roomId": str(worn.get("roomId", "")),
			"choices": [
				{
					"id": "service-parts",
					"label": "Service with spare parts",
					"hint": "Spend 1 spare part. Restores maintenance.",
					"immediateTags": ["device-serviced", "spare-parts-spend"],
					"delayed": [],
				},
				{
					"id": "run-hot",
					"label": "Keep running %s hot" % ("them" if plural else "it"),
					"hint": "Wear rises. Fire risk climbs.",
					"immediateTags": ["device-run-hot"],
					"delayed": [{"afterDays": 1, "tags": ["fire-risk"]}],
				},
			],
		}
	return {}


static func extinguisher_item_stub() -> Dictionary:
	return {
		"instanceId": "item.tool.fire-extinguisher:good",
		"itemId": EXTINGUISHER_ITEM_ID,
		"name": "Fire extinguisher",
		"category": "tools",
		"conditionId": "good",
		"conditionLabel": "Serviceable",
		"stats": {"charges": 1, "durability": 40},
		"tradeValue": 18,
		"breakChance": 0.05,
		"tags": ["fire-safety"],
		"sprite": "tools/conditions/ratchet_set__good.png",
		"spriteBase": "tools/ratchet_set.png",
		"grantsResource": null,
		"appliedToKernel": false,
	}


static func _room_active(room_id: String, built_room_ids: Array, starting_present: bool) -> bool:
	if starting_present:
		return true
	return built_room_ids.has(room_id)


static func _fresh_device(entry: Dictionary) -> Dictionary:
	return {
		"id": str(entry["id"]),
		"roomId": str(entry["roomId"]),
		"label": str(entry["label"]),
		"maintenance": 100.0,
		"fireRisk": 0.0,
		"onFire": false,
		"appliedToKernel": false,
	}


static func _catalog_entry(device_id: String) -> Dictionary:
	for entry in DEVICE_CATALOG:
		if str(entry["id"]) == device_id:
			return entry
	return {}


static func _recompute_fire_risk(device: Dictionary, entry: Dictionary) -> void:
	var deficit: float = maxf(0.0, 55.0 - float(device.get("maintenance", 100)))
	var bias: float = float(entry.get("fireBias", 1.0))
	var risk: float = round(deficit * 1.6 * bias)
	if bool(device.get("onFire", false)):
		risk = maxf(risk, 90.0)
	device["fireRisk"] = clampf(risk, 0.0, 100.0)


static func _maybe_ignite(device: Dictionary, entry: Dictionary, day_seed: String) -> bool:
	if bool(device.get("onFire", false)):
		return false
	## Deterministic: critically worn gear ignites so Advance → fire is playable.
	if float(device.get("maintenance", 100)) <= FORCE_IGNITE_MAINTENANCE:
		device["onFire"] = true
		device["fireRisk"] = 100.0
		return true
	if float(device.get("fireRisk", 0)) < 70.0:
		return false
	var seed := "%s:%s" % [day_seed, str(entry.get("id", ""))]
	var hash: int = 0
	for i in range(seed.length()):
		hash = (hash * 31 + seed.unicode_at(i)) % 2147483647
	var roll: int = absi(hash) % 100
	var chance: int = mini(90, 35 + int(float(device.get("fireRisk", 0)) - 70.0) * 3)
	if roll < chance:
		device["onFire"] = true
		device["fireRisk"] = 100.0
		return true
	return false


static func _short_room(room_id: String) -> String:
	if room_id.begins_with("room."):
		return room_id.substr(5)
	return room_id


static func _short_label(label: String) -> String:
	match label:
		"Generator":
			return "Gen"
		"Water pumps":
			return "Pumps"
		"Vent heater":
			return "Vent"
		"Workshop bench":
			return "Shop"
		"Canteen cooker":
			return "Cooker"
		"Clinic sterilizer":
			return "Clinic"
		"Security terminal":
			return "Sec"
		_:
			return label
