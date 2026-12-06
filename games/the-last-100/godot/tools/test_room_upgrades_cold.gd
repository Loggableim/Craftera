extends SceneTree
const SUPPORT := ["room.storage", "room.workshop", "room.canteen", "room.clinic", "room.security", "room.classroom"]
const SUPPLY := ["room.ventilation", "room.water-treatment", "room.hydroponics", "room.generator"]
func _initialize() -> void: call_deferred("run")
func run() -> void:
	if "--read" in OS.get_cmdline_user_args():
		Last100RunState.ensure_loaded()
		for room in SUPPORT:
			if Last100RunState.support_room_level(room) != 3:
				push_error("Cold process lost " + room)
				quit(1)
				return
		for room in SUPPLY:
			if Last100RunState.supply_room_level(room) != 3:
				push_error("Cold process lost " + room)
				quit(1)
				return
		if Last100RunState.dormitory_state().capacity != 20:
			push_error("Cold process lost dormitory capacity")
			quit(1)
			return
		print("PASS cold process retained all eleven room levels")
		quit()
		return
	Last100RunState.ensure_loaded()
	Last100RunState.set_built_room_ids(SUPPORT + ["room.hydroponics"])
	Last100RunState.set_materials({"wood": 3000, "metal": 3000, "construction-material": 3000})
	for i in 3:
		for room in SUPPORT: assert(Last100RunState.upgrade_support_room(room))
		for room in SUPPLY: assert(Last100RunState.upgrade_supply_room(room))
		assert(Last100RunState.upgrade_dormitory())
	print("PASS wrote all eleven room levels")
	quit()
