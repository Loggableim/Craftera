extends SceneTree

func _initialize() -> void: call_deferred("run")
func fail(s: String) -> void:
 push_error(s)
 quit(1)
func frames(n: int = 5) -> void:
 for i in n: await process_frame
func press(b: Button) -> void:
 if b == null or not b.is_visible_in_tree() or b.disabled:
  fail("Button unavailable"); return
 b.pressed.emit()
 await process_frame
func same_fields(a: Dictionary, b: Dictionary) -> bool:
 if a.size() != b.size(): return false
 for key in a:
  if not b.has(key): return false
  var x: Variant = a[key]
  var y: Variant = b[key]
  if (x is int or x is float) and (y is int or y is float):
   if not is_equal_approx(float(x), float(y)): return false
  elif x != y: return false
 return true
func generator(bunker: Node) -> Node:
 for child in bunker.get_children():
  if child.get("_resource") == "power": return child
 return null
func open_generator(bunker: Node) -> Node:
 var actions = bunker.get_node("ScavengeDemo")
 if not bool(actions.get("_more_actions_open")):
  await press(actions.find_child("MoreActionsButton", true, false) as Button)
 var button := actions.find_child("GeneratorRoomButton", true, false) as Button
 (actions.get("_extra_scroll") as ScrollContainer).ensure_control_visible(button)
 await frames(2)
 await press(button)
 return generator(bunker)
func run() -> void:
 if not OS.has_feature("android"):
  fail("Android feature required"); return
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 root.size = Vector2i(960,540)
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 var cold := "--cold" in OS.get_cmdline_user_args()
 var transition := root.get_node_or_null("Last100Transition")
 if transition: root.remove_child(transition)
 var bunker: Node
 if not cold:
  if FileAccess.file_exists(Last100RunState.SAVE_PATH):
   fail("Use isolated fresh profile"); return
  Last100RunState.reset()
  Last100RunState.set_crew_roster([{"id":"ash","displayName":"Ash"},{"id":"mira","displayName":"Mira"},{"id":"holt","displayName":"Holt"},{"id":"rook","displayName":"Rook"}], false)
  Last100RunState.day = 3
  Last100RunState.ensure_survival_chips()
  Last100RunState.survival_chips.merge({"food":20,"water":20,"air":20,"power":12}, true)
  Last100RunState.survival_chips_seeded = true
  Last100RunState.ensure_room_devices()
  if Last100RunState.material_amount("fuel") != 0 or not Last100RunState.save():
   fail("Fixture must start with zero fuel"); return
  bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
  root.add_child(bunker)
  current_scene = bunker
  await frames(8)
  var actions = bunker.get_node("ScavengeDemo")
  await press(actions.find_child("MoreActionsButton", true, false) as Button)
  var power := actions.find_child("PowerBalanceButton", true, false) as Button
  (actions.get("_extra_scroll") as ScrollContainer).ensure_control_visible(power)
  await frames(2)
  await press(power)
  await frames(6)
  var game = current_scene
  if game == null or game.scene_file_path != "res://scenes/power_balance.tscn":
   fail("Power Balance button must open its scene"); return
  for direction in [0,-1,1,0,1,-1,0,0]:
   var button: Button = game.down_button if direction < 0 else (game.up_button if direction > 0 else game.hold_button)
   await press(button)
  if not game._finished or not game.reward_label.text.contains("Fuel earned: 2") or Last100RunState.material_amount("fuel") != 2 or Last100RunState.get_survival_chips().power != 12:
   fail("Power Balance must confirm two earned fuel without free power"); return
  await press(game.close_button)
  await frames(8)
  bunker = current_scene
  if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn":
   fail("Power Balance must return to bunker"); return
 else:
  var menu = load("res://scenes/main_menu.tscn").instantiate()
  root.add_child(menu)
  current_scene = menu
  await frames(3)
  var next := menu.find_child("NextButton", true, false) as Button
  if next == null or next.text != "Continue bunker":
   fail("Cold menu must offer Continue bunker"); return
  await press(next)
  await frames(8)
  bunker = current_scene
  if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn":
   fail("Continue must load bunker"); return
 var state := Last100RunState.android_generator_state()
 if cold and (state.power != 36 or state.fuel != 1 or state.condition != 88 or state.revision != 1):
  fail("Cold values differ: %s" % state); return
 if cold:
  var disk: Variant = JSON.parse_string(FileAccess.get_file_as_string(Last100RunState.SAVE_PATH))
  if not disk is Dictionary or not same_fields(disk.get("survivalChips", {}), Last100RunState.get_survival_chips()) or not same_fields(disk.get("materials", {}), Last100RunState.materials) or not same_fields(disk.get("roomDevices", {}).get("devices", {}).get("device.generator", {}), Last100RunState.room_devices.get("devices", {}).get("device.generator", {})):
   fail("Cold values: chips %s/%s mats %s/%s gen %s/%s" % [disk.get("survivalChips"), Last100RunState.get_survival_chips(), disk.get("materials"), Last100RunState.materials, disk.get("roomDevices", {}).get("devices", {}).get("device.generator"), Last100RunState.room_devices.get("devices", {}).get("device.generator")]); return
 var view = await open_generator(bunker)
 if view == null or not view._run_button.is_visible_in_tree():
  fail("Generator action must open its panel"); return
 if cold:
  var disk_before := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
  var before := Last100RunState.android_generator_state()
  if not view._result.text.contains("+24 power"):
   fail("Cold panel must show actual generator receipt"); return
  await press(view._back)
  view = await open_generator(bunker)
  if Last100RunState.android_generator_state() != before or FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != disk_before:
   fail("Opening generator twice must not consume fuel"); return
  print("PASS COLD Continue; reopen twice: fuel=1 power=36 condition=88 revision=1 unchanged")
 else:
  await press(view._run_button)
  var result := Last100RunState.android_generator_state()
  if result.power != 36 or result.fuel != 1 or result.condition != 88 or result.revision != 1 or not view._result.text.contains("+24 power"):
   fail("Generator must commit one fuel, +24 power and 12 wear: %s" % result); return
  print("PASS fixture → Bunker → Power Balance 2 fuel → Generator: fuel 1, power 36, condition 88")
 bunker.queue_free()
 await process_frame
 quit(0)
