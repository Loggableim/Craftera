extends SceneTree

func _initialize() -> void:
 call_deferred("run")

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func run() -> void:
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use a fresh isolated profile"); return
 Last100RunState.reset()
 var drops: Array = Last100RuinCrawlRules._item_drops_for_score("11", 80)
 var ids: Array = drops.map(func(d): return d.itemId)
 if not ids.has("item.gear.filter-mask") or not ids.has("item.electronics.relay-board"):
  fail("Seed 11 fixture must contain real mask and relay drops"); return
 var legacy: Array = []
 for drop in drops:
  legacy.append(Last100RunState._normalize_item_instance(drop))
 legacy.append({"itemId":"item.mystery.unknown", "name":"Unknown", "category":"", "instanceId":"unknown"})
 Last100RunState.item_instances = legacy.duplicate(true)
 Last100RunState.flags[Last100RunState.OFFLINE_STARTER_ITEMS_FLAG] = true
 if not Last100RunState.save() or not Last100RunState.load_from_disk():
  fail("Could not create and reload isolated legacy fixture"); return
 var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
 var memory := JSON.stringify(Last100RunState.item_instances)
 var view = load("res://scenes/loot_inventory.tscn").instantiate()
 view._android_inventory = true
 root.add_child(view)
 for i in range(5): await process_frame
 view._on_chip_pressed("gear")
 await process_frame
 var mask = view.item_grid.get_child(0)
 if mask.get_meta("item_id", "") != "item.gear.filter-mask":
  fail("Legacy mask must appear under Gear"); return
 var mask_icon: Texture2D = view._load_item_icon(Last100RunState.item_instances[1])
 if mask_icon == null:
  fail("Filter mask must show an existing fallback icon"); return
 view._on_chip_pressed("electronics")
 await process_frame
 if view.item_grid.get_child(0).get_meta("item_id", "") != "item.electronics.relay-board":
  fail("Legacy relay reward must appear under Electronics"); return
 view._on_chip_pressed("")
 await process_frame
 if view.item_grid.get_child_count() != 3:
  fail("All must preserve the unknown item"); return
 if JSON.stringify(Last100RunState.item_instances) != memory or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
  fail("Opening and filtering must not rewrite legacy save or in-memory items"); return
 for pair in [["item.tool.crowbar","tools"],["item.materials.scrap-bundle","materials"],["item.weapon.pipe-spear","weapons"],["item.tool.fire-extinguisher","tools"]]:
  if view._display_item_category({"itemId":pair[0],"category":""}) != pair[1]:
   fail("Missing known reward category: " + pair[0]); return
 if view._display_item_category({"itemId":"item.gear.filter-mask","category":"armor"}) != "armor" or view._display_item_category({"itemId":"unknown","category":""}) != "":
  fail("Explicit category and unknown IDs must remain unchanged"); return
 var extinguisher := Last100RoomDevices.extinguisher_item_stub()
 if not view.has_method("_create_item_icon"):
  fail("Missing dedicated rights-clean extinguisher icon"); return
 var safety_icon: TextureRect = view._create_item_icon(extinguisher, false)
 if safety_icon.name != "ExtinguisherFallbackIcon" or safety_icon.texture != null or not safety_icon.draw.is_connected(view._draw_extinguisher_icon.bind(safety_icon)):
  fail("Rights-clean extinguisher must use the dedicated drawn icon, not the ratchet"); return
 safety_icon.free()
 for pair in [["item.tool.crowbar", "CrowbarFallbackIcon"], ["item.materials.scrap-bundle", "ScrapFallbackIcon"]]:
  var fallback: TextureRect = view._create_item_icon({"itemId":pair[0], "spriteBase":"missing.png"}, false)
  if fallback.name != pair[1] or fallback.texture != null or fallback.draw.get_connections().is_empty():
   fail("Missing dedicated fallback: " + pair[0]); return
  fallback.free()
  var supplied: TextureRect = view._create_item_icon({"itemId":pair[0], "spriteBase":"gear/gas_mask.png"}, false)
  if supplied.texture == null or not supplied.texture.resource_path.ends_with("gear/gas_mask.png"):
   fail("An available original sprite must win over fallback: " + pair[0]); return
  supplied.free()
 if JSON.stringify(Last100RunState.item_instances) != memory or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
  fail("Icon fallbacks must not rewrite item state"); return
 print("PASS seed11 legacy, extinguisher/crowbar/scrap fallback, original sprite precedence and unmodified save")
 quit(0)
