extends SceneTree

func _initialize() -> void:
 call_deferred("run")

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func run() -> void:
 Last100RunState.reset()
 Last100RunState.ensure_survival_chips()
 Last100RunState.ensure_room_devices()
 Last100RunState.survival_chips.power = 1
 Last100RunState.set_materials({"spare-parts": 2})
 Last100RunState.room_devices.devices["device.vent-heater"].maintenance = 46
 var launch = load("res://scripts/scavenge_demo_launch.gd").new()
 var text: String = launch._guidance_text(false, true, true, false, false)
 if Last100RunState.android_generator_state().blocker != "fuel" or not text.contains("Power Balance"):
  fail("Power 1, fuel 0 and worn vent must lead to fuel: " + text); return
 Last100RunState.set_materials({"spare-parts": 2, "fuel": 1})
 text = launch._guidance_text(false, true, true, false, false)
 if Last100RunState.android_generator_state().blocker != "" or not text.contains("generator"):
  fail("Power 1 and fuel 1 with working generator must lead to generator: " + text); return
 Last100RunState.room_devices.devices["device.generator"].maintenance = 0
 text = launch._guidance_text(false, true, true, false, false)
 if Last100RunState.android_generator_state().blocker != "condition" or not text.contains("Incident") or text.contains("Run the generator"):
  fail("Broken generator must direct to repair: " + text); return
 Last100RunState.kernel_materials_synced = true
 text = launch._guidance_text(false, true, true, false, false)
 if Last100RunState.android_generator_state().blocker != "unavailable" or text.contains("Run the generator"):
  fail("Unavailable generator must not promise a start: " + text); return
 Last100RunState.kernel_materials_synced = false
 Last100RunState.room_devices.devices["device.generator"].maintenance = 100
 Last100RunState.survival_chips.power = 2
 text = launch._guidance_text(false, true, true, false, false)
 if not text.contains("service worn equipment"):
  fail("At sufficient base power, ordinary wear remains first: " + text); return
 Last100RunState.survival_chips.power = 1
 Last100RunState.room_devices.devices["device.generator"].onFire = true
 text = launch._guidance_text(true, true, true, true, false)
 if not text.contains("extinguisher"):
  fail("Fire must remain first: " + text); return
 Last100RunState.room_devices.devices["device.generator"].onFire = false
 Last100RunState.set_crew_roster([{"id":"p0"},{"id":"p1"},{"id":"p2"},{"id":"p3"}], false)
 Last100RunState.survival_chips.food = 0
 Last100RunState.survival_chips.water = 10
 Last100RunState.survival_chips.air = 10
 Last100RunState.survival_chips.power = 1
 var day: Dictionary = Last100RunState.advance_android_day(1)
 if not day.get("ok", false) or int(day.shortages.food) == 0:
  fail("Could not produce real confirmed food shortage"); return
 text = launch._guidance_text(false, true, true, false, false)
 if not text.contains("Food shortage"):
  fail("Confirmed active shortage must precede power: " + text); return
 print("PASS critical power: fuel, ready, broken, unavailable, wear, fire and confirmed shortage")
 launch.free()
 quit(0)
