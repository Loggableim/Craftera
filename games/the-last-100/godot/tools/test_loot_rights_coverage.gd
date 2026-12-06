extends SceneTree

func _initialize() -> void:
 call_deferred("run")

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func run() -> void:
 var expected := ["item.tool.crowbar", "item.materials.scrap-bundle", "item.gear.filter-mask", "item.electronics.relay-board", "item.weapon.pipe-spear", "item.tool.fire-extinguisher"]
 var found := {}
 for seed in range(1, 200):
  var state := Last100RuinCrawlRules.create_game(seed)
  for step in range(6):
   var kind := str(state.board.sites[step].kind)
   var choice := "skip" if kind in ["hazard", "empty"] else "enter"
   state = Last100RuinCrawlRules.apply_input(state, {"type":choice, "step":step, "site":step})
  var result := Last100RuinCrawlRules.finish(state)
  for drop in result.itemDrops:
   var id := str(drop.itemId)
   if not found.has(id):
    found[id] = {"drop":drop, "seed":seed, "score":result.score, "inputs":state.inputs}
  if found.size() == expected.size(): break
 var view = load("res://scenes/loot_inventory.tscn").instantiate()
 for id in expected:
  if not found.has(id):
   fail("No legal generated-board route reached " + id); return
  var instance := Last100RunState._normalize_item_instance(found[id].drop)
  var icon: TextureRect = view._create_item_icon(instance, false)
  if icon.texture == null and icon.draw.get_connections().is_empty():
   fail("No rights-clean visual for " + id + " seed " + str(found[id].seed)); return
  var source := icon.texture.resource_path if icon.texture else "own Godot drawing: " + icon.name
  print("COVERED ", id, " seed=", found[id].seed, " score=", found[id].score, " inputs=", found[id].inputs, " visual=", source)
  icon.free()
 for item in Last100RunState._sample_item_rolls():
  if item.itemId not in ["item.food.ration-brick", "item.tool.ratchet-set"]: continue
  var icon: TextureRect = view._create_item_icon(item, false)
  if icon.texture == null:
   fail("Starter item has no CC0 image: " + str(item.itemId)); return
  print("COVERED starter ",item.itemId," visual=",icon.texture.resource_path)
  icon.free()
 var craft := Last100RoomDevices.extinguisher_item_stub()
 var icon: TextureRect = view._create_item_icon(craft, false)
 if icon.name != "ExtinguisherFallbackIcon" or icon.draw.get_connections().is_empty():
  fail("Craft extinguisher requires dedicated visual"); return
 icon.free()
 view.free()
 print("PASS six generated-board rule routes, two starters and crafted extinguisher without generated art; Android UI seed is separately fixed at 11")
 quit(0)
