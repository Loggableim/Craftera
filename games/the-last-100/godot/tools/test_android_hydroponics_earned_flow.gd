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
  Last100RunState.ensure_survival_chips()
  Last100RunState.survival_chips.merge({"food":20,"water":20,"air":20,"power":40}, true)
  Last100RunState.survival_chips_seeded = true
  if Last100RunState.has_built_room("room.hydroponics") or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("wood") != 0 or Last100RunState.material_amount("construction-material") != 0 or not Last100RunState.save():
   fail("Fixture requires unbuilt hydroponics and no build materials"); return
  bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
  root.add_child(bunker)
  current_scene = bunker
  await frames(8)
  for run_index in 3:
   var actions = bunker.get_node("ScavengeDemo")
   var ruin_button := actions.find_child("RuinCrawlButton", true, false) as Button
   if not ruin_button.is_visible_in_tree():
    await press(actions.find_child("MoreActionsButton", true, false) as Button)
    (actions.get("_extra_scroll") as ScrollContainer).ensure_control_visible(ruin_button)
    await frames(2)
   await press(ruin_button)
   await frames(6)
   var ruin = current_scene
   if ruin == null or ruin.scene_file_path != "res://scenes/ruin_crawl.tscn":
    fail("Ruin action must open expedition"); return
   for name in ["EnterButton","EnterButton","EnterButton","SkipButton","EnterButton","EnterButton"]:
    await press(ruin.find_child(name, true, false) as Button)
   if not ruin._finished or int(ruin._last_result.get("score", 0)) != 80 or not ruin._save_error_phase.is_empty():
    fail("Ruin expedition must save actual score 80"); return
   await press(ruin.close_button)
   await frames(8)
   bunker = current_scene
   if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn":
    fail("Ruin must return to bunker"); return
  if Last100RunState.material_amount("metal") != 3 or Last100RunState.material_amount("wood") != 3 or Last100RunState.material_amount("construction-material") != 6:
   fail("Three expeditions must earn 3 metal / 3 wood / 6 construction"); return
  print("PASS three Ruin score-80 expeditions: 3 metal / 3 wood / 6 construction")
  var actions = bunker.get_node("ScavengeDemo")
  var expand_button := actions.find_child("ExpandButton", true, false) as Button
  if not expand_button.is_visible_in_tree():
   await press(actions.find_child("MoreActionsButton", true, false) as Button)
   (actions.get("_extra_scroll") as ScrollContainer).ensure_control_visible(expand_button)
   await frames(2)
  await press(expand_button)
  await frames(6)
  var expand = current_scene
  if expand == null or expand.scene_file_path != "res://scenes/expand_bay.tscn":
   fail("Expand action must open build screen"); return
  var hydro_button: Button
  for row in expand.room_column.get_children():
   if row is Button and row.get_meta("room_id", "") == "room.hydroponics": hydro_button = row
  if hydro_button == null:
   fail("Hydroponics build row missing"); return
  expand.room_scroll.ensure_control_visible(hydro_button)
  await frames(2)
  await press(hydro_button)
  if expand.confirm_button.disabled:
   fail("Earned materials must afford hydroponics"); return
  await press(expand.confirm_button)
  if not Last100RunState.has_built_room("room.hydroponics") or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("wood") != 1 or Last100RunState.material_amount("construction-material") != 2:
   fail("Confirmed purchase must cost 3 metal / 2 wood / 4 construction"); return
  print("PASS confirmed build: metal 3→0, wood 3→1, construction 6→2")
  await press(expand.continue_button)
  await frames(8)
  bunker = current_scene
  if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn":
   fail("Expand must return to bunker"); return
  var view = await open_station(bunker, "HydroponicsButton", "food")
  if view == null or not view._screen.visible:
   fail("Built hydroponics panel must open"); return
  view._operator.select(3)
  view._operator.item_selected.emit(3)
  await frames(2)
  var hydro := Last100RunState.hydroponics_state()
  if hydro.operatorId != "holt" or hydro.operatorName != "Holt" or not hydro.active:
   fail("Holt must be confirmed as grower: %s" % hydro); return
  await press(view._back)
  var before := Last100RunState.get_survival_chips().duplicate(true)
  var next_day := bunker.get_node("HUD").find_child("SpeedButton", true, false) as Button
  if next_day == null or next_day.text != "Next day":
   fail("Android Next day unavailable"); return
  await press(next_day)
  var after := Last100RunState.get_survival_chips()
  if Last100RunState.day != 4 or after.food != before.food + 2 or after.water != before.water - 6 or after.power != before.power - 4:
   fail("First harvest and crew consumption incorrect: %s → %s" % [before,after]); return
  print("PASS Holt harvest day 4: food ",before.food,"→",after.food,", water ",before.water,"→",after.water,", power ",before.power,"→",after.power)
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
  if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn" or Last100RunState.day != 4 or not Last100RunState.has_built_room("room.hydroponics"):
   fail("Cold Continue must load built hydroponics on day 4"); return
  var save_before := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
  var view = await open_station(bunker, "HydroponicsButton", "food")
  if view == null or not view._result.visible or not view._result.text.contains("+6 food / −2 power / −2 water") or not view._result.text.contains("Holt") or not view._result.text.contains("Day 4"):
   fail("Cold panel must show Holt's first confirmed harvest"); return
  if Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("wood") != 1 or Last100RunState.material_amount("construction-material") != 2 or FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != save_before:
   fail("Cold reopen must retain purchase and not mutate save"); return
  print("PASS Cold Continue: built hydroponics, paid materials, Day 4 Holt +6 food / −2 power / −2 water")
 bunker.queue_free()
 await process_frame
 quit(0)
