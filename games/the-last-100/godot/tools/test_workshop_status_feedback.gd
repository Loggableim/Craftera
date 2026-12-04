extends SceneTree

func _initialize() -> void:
 call_deferred("run")

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func tap(point: Vector2) -> void:
 var down := InputEventScreenTouch.new()
 down.index = 0
 down.position = point
 down.pressed = true
 root.push_input(down, false)
 await process_frame
 var up := InputEventScreenTouch.new()
 up.index = 0
 up.position = point
 up.pressed = false
 root.push_input(up, false)
 await process_frame
 await process_frame

func run() -> void:
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use a fresh isolated profile"); return
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 root.size = Vector2i(800,360)
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 Last100RunState.reset()
 Last100RunState.set_built_room_ids(["room.workshop"])
 Last100RunState.ensure_room_devices()
 Last100RunState.set_materials({"metal": 1, "construction-material": 1})
 if Last100RunState.flags.has(Last100RunState.OFFLINE_STARTER_ITEMS_FLAG) or not Last100RunState.save():
  fail("Could not save legacy workshop fixture without starter marker"); return
 var view = load("res://scenes/loot_inventory.tscn").instantiate()
 view._android_inventory = true # Explicit Android UI fixture; actual export obtains OS feature.
 root.add_child(view)
 for i in range(10): await process_frame
 if Last100RunState.item_instances.size() != 2 or not view._starter_notice.contains("ration brick"):
  fail("Legacy opening must issue and name the starter items"); return
 Last100RunState.set_materials({"metal": 1, "construction-material": 1})
 Last100RunState.room_devices.devices["device.workshop-bench"].onFire = true
 view._refresh_workshop()
 if not view.craft_button.disabled or not view.workshop_status.text.contains("bench is on fire") or not view.workshop_status.text.contains("Incident") or view.workshop_status.text.contains("Missing"):
  fail("Fire with sufficient ingredients must take priority: " + view.workshop_status.text); return
 Last100RunState.set_materials({})
 view._refresh_workshop()
 if not view.craft_button.disabled or not view.workshop_status.text.contains("bench is on fire") or view.workshop_status.text.contains("Missing"):
  fail("Fire with missing ingredients must still take priority: " + view.workshop_status.text); return
 Last100RunState.room_devices.devices["device.workshop-bench"].onFire = false
 view._refresh_workshop()
 if not view.craft_button.disabled or not view.workshop_status.text.contains("1 metal") or not view.workshop_status.text.contains("1 building material"):
  fail("Without fire the missing ingredients must be shown"); return
 Last100RunState.set_materials({"metal": 1, "construction-material": 1})
 Last100RunState.ensure_survival_chips()
 Last100RunState.survival_chips.power = 76
 view._refresh_workshop()
 if not view._workshop_power.visible or view._workshop_power.text != "Power 76 → 75":
  fail("Craft preview must show actual stock effect at power 76: " + view._workshop_power.text); return
 if view._recipe_values["metal"].text != "1 / 1" or view._recipe_values["construction-material"].text != "1 / 1":
  fail("Recipe must show both available and required amounts"); return
 for i in range(3): await process_frame
 if not view._mobile_scroll.get_global_rect().encloses(view._workshop_power.get_global_rect()):
  fail("Power preview must be fully visible at 800×360"); return
 Last100RunState.survival_chips.power = 0
 view._refresh_workshop()
 if view.craft_button.disabled or not view._workshop_power.visible or view._workshop_power.text != "Power 0 → 0":
  fail("Zero power must be shown as clamped, without blocking crafting: " + view._workshop_power.text); return
 view._android_inventory = false
 view._refresh_workshop()
 if view._workshop_power.visible:
  fail("Desktop UI must not gain the Android power preview"); return
 view._android_inventory = true
 Last100RunState.survival_chips.power = 76
 view._refresh_workshop()
 if view.craft_button.disabled or not view.workshop_status.text.contains("reserve") or view.workshop_status.text.contains("→ Incident"):
  fail("No fire: crafting is a reserve, not a current incident response: " + view.workshop_status.text); return
 Last100RunState.room_devices.devices["device.generator"].onFire = true
 view._refresh_workshop()
 if view.craft_button.disabled or not view.workshop_status.text.contains("→ Incident"):
  fail("Active fire must direct the crafted extinguisher to Incident: " + view.workshop_status.text); return
 Last100RunState.room_devices.devices["device.generator"].onFire = false
 view._refresh_workshop()
 if view.craft_button.disabled or not Last100RunState.save():
  fail("A stocked workshop must be ready and saved"); return
 var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
 var materials := Last100RunState.materials.duplicate(true)
 var devices := Last100RunState.room_devices.duplicate(true)
 var items := Last100RunState.item_instances.duplicate(true)
 var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
 if DirAccess.make_dir_absolute(temp) != OK:
  fail("Could not block test save temp path"); return
 var scale := Vector2(root.size) / root.get_visible_rect().size
 await tap(view.craft_button.get_global_rect().get_center() * scale)
 var removed := DirAccess.remove_absolute(temp)
 if removed != OK or not view.workshop_status.text.contains("The save could not be written. Try again.") or not view._workshop_power.visible or view._workshop_power.text != "Power 76 → 75" or int(Last100RunState.get_survival_chips().power) != 76:
  fail("A failed save must be visible in recipe status: " + view.workshop_status.text); return
 if Last100RunState.materials != materials or Last100RunState.item_instances != items or Last100RunState.room_devices != devices or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
  fail("Failed save must restore resources, item, bench and disk"); return
 var visible: Rect2 = view._mobile_scroll.get_global_rect()
 if not visible.encloses(view.workshop_status.get_global_rect()) or not root.get_visible_rect().encloses(view.close_button.get_global_rect()):
  fail("Save failure and return must both be visible: status=%s scroll=%s" % [view.workshop_status.get_global_rect(), visible]); return
 await tap(view.craft_button.get_global_rect().get_center() * scale)
 if not Last100RunState.has_extinguisher_item() or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("construction-material") != 0 or not view.workshop_status.text.contains("Extinguisher crafted"):
  fail("A deliberate retry after save recovery must craft exactly once"); return
 if not view.workshop_status.text.contains("reserve") or view.workshop_status.text.contains("→ Incident") or view._workshop_power.visible or int(Last100RunState.get_survival_chips().power) != 75:
  fail("Craft success must describe a reserve and apply the shown power effect once"); return
 if not view.workshop_status.text.contains("Starting equipment: ration brick and ratchet set.") or view.workshop_status.text.contains("Find or craft a fire extinguisher"):
  fail("Starter notice must not request an extinguisher after crafting: " + view.workshop_status.text); return
 Last100RunState.room_devices.devices["device.generator"].onFire = true
 view._refresh_workshop()
 if not view.workshop_status.text.contains("→ Incident"):
  fail("An owned extinguisher with active fire must point to Incident"); return
 Last100RunState.item_instances = Last100RunState.item_instances.filter(func(item): return str(item.get("itemId", "")) != Last100RunState.EXTINGUISHER_ITEM_ID)
 Last100RunState.room_devices.devices["device.generator"].onFire = false
 Last100RunState.set_materials({"metal": 1, "construction-material": 1})
 Last100RunState.survival_chips.power = 0
 view._refresh_workshop()
 if view.craft_button.disabled or not view._workshop_power.visible or view._workshop_power.text != "Power 0 → 0":
  fail("Zero power must allow crafting and show no additional loss"); return
 await tap(view.craft_button.get_global_rect().get_center() * scale)
 if not Last100RunState.has_extinguisher_item() or int(Last100RunState.get_survival_chips().power) != 0:
  fail("Craft at zero power must succeed and keep power at zero"); return
 print("PASS Android UI fixture fire priority, power 76/0, failed-save rollback and deliberate retry")
 quit(0)
