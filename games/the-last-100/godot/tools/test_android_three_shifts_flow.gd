extends SceneTree

func _initialize() -> void: call_deferred("run")
func fail(s: String) -> void:
 push_error(s)
 quit(1)
func frames(n: int = 5) -> void:
 for i in n: await process_frame
func press(b: Button) -> void:
 if b == null or not b.is_visible_in_tree() or b.disabled:
  fail("UI button unavailable"); return
 b.pressed.emit()
 await process_frame
func station(bunker: Node, kind: String) -> Node:
 for child in bunker.get_children():
  if child.get("_resource") == kind: return child
 return null
func open_station(bunker: Node, button_name: String, kind: String) -> Node:
 var actions = bunker.get_node("ScavengeDemo")
 if not bool(actions.get("_more_actions_open")):
  await press(actions.find_child("MoreActionsButton", true, false) as Button)
 var button := actions.find_child(button_name, true, false) as Button
 (actions.get("_extra_scroll") as ScrollContainer).ensure_control_visible(button)
 await frames(2)
 await press(button)
 return station(bunker, kind)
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
  Last100RunState.set_built_room_ids(["room.hydroponics"])
  Last100RunState.ensure_survival_chips()
  Last100RunState.survival_chips.merge({"food":20,"water":20,"air":20,"power":9}, true)
  Last100RunState.survival_chips_seeded = true
  if not Last100RunState.save():
   fail("Cannot save starting fixture"); return
  bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
  root.add_child(bunker)
  current_scene = bunker
  await frames(8)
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
  if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn" or Last100RunState.day != 4:
   fail("Cold Continue must load day 4"); return
 var specs := [["VentilationButton","air","ash","Ash",1,"+8 air"],["WaterTreatmentButton","water","mira","Mira",2,"+8 water"],["HydroponicsButton","food","holt","Holt",3,"+6 food"]]
 if not cold:
  for spec in specs:
   var view = await open_station(bunker, spec[0], spec[1])
   if view == null or not view._screen.visible:
    fail("Station did not open: %s" % spec[1]); return
   view._operator.select(spec[4])
   view._operator.item_selected.emit(spec[4])
   await frames(2)
   var state: Dictionary = Last100RunState.ventilation_state() if spec[1] == "air" else (Last100RunState.water_treatment_state() if spec[1] == "water" else Last100RunState.hydroponics_state())
   if state.operatorId != spec[2] or state.operatorName != spec[3] or not state.active:
    fail("Panel selection must confirm %s: %s" % [spec[3],state]); return
   await press(view._back)
  var hud = bunker.get_node("HUD")
  var next_day := hud.find_child("SpeedButton", true, false) as Button
  if next_day == null or next_day.text != "Next day":
   fail("Android Next day unavailable"); return
  await press(next_day)
  var chips := Last100RunState.get_survival_chips()
  if Last100RunState.day != 4 or chips.air != 24 or chips.water != 22 or chips.food != 22 or chips.power != 0:
   fail("Actual three-shift day has wrong totals %s" % chips); return
  print("PASS panel-assigned Ash/Mira/Holt; day 4 air 24 water 22 food 22 power 0")
 else:
  var save_before := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
  for spec in specs:
   var view = await open_station(bunker, spec[0], spec[1])
   if view == null or not view._screen.visible or not view._result.visible or not view._result.text.contains(spec[5]) or not view._result.text.contains(spec[3]) or not view._readiness.text.to_lower().contains("power"):
    fail("Cold historical %s / current power blocker must both be visible: result=%s current=%s" % [spec[1],view._result.text,view._readiness.text]); return
   print("PASS cold ", spec[1], " history=", view._result.text.replace("\n"," | "), " current=",view._readiness.text)
   await press(view._back)
  if FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != save_before:
   fail("Opening three historical views may not mutate the save"); return
 bunker.queue_free()
 await process_frame
 quit(0)
