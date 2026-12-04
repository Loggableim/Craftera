extends SceneTree

func _initialize() -> void:
 call_deferred("_run")

func _run() -> void:
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  _fail("Use isolated profile")
  return
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 root.size = Vector2i(800, 360)
 root.content_scale_size = Vector2i(1280, 720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 var packed := load("res://scenes/crew_builder.tscn") as PackedScene
 var scene := packed.instantiate()
 root.add_child(scene)
 await process_frame
 await process_frame
 var builder := scene.get_node("CrewAcceptStub")
 builder.call("_enable_offline_leader_picker")
 await process_frame
 await process_frame
 await process_frame
 await process_frame
 await process_frame
 var initial_scroll := scene.find_child("BodyScroll", true, false) as ScrollContainer
 for recruit_name in ["GeneralistButton", "ExpertButton"]:
  var recruit := scene.find_child(recruit_name, true, false) as Control
  if not initial_scroll.get_global_rect().grow(0.1).encloses(recruit.get_global_rect()):
   _fail("Recruitment must be visible initially without scrolling: %s %s vs %s" % [recruit_name, recruit.get_global_rect(), initial_scroll.get_global_rect()]); return
 for dimensions in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(2392, 1080)]:
  root.size = dimensions
  await process_frame
  await process_frame
  var screen := root.get_visible_rect()
  var pixel_scale := float(dimensions.y) / screen.size.y
  var physical_safe := Rect2(48, 8, dimensions.x - 80, dimensions.y - 24)
  builder.call("_apply_crew_safe_area", physical_safe, Vector2(dimensions))
  await process_frame
  await process_frame
  var safe_ratio := screen.size / Vector2(dimensions)
  var safe_logical := Rect2(physical_safe.position * safe_ratio, physical_safe.size * safe_ratio)
  for name in ["LeaderPicker", "BackButton", "NextButton", "TutorialHelpButton", "SectionCrew", "SectionRecruit", "SectionCompare", "SectionEditname", "GeneralistButton", "ExpertButton", "NameEdit", "SelectedHeading", "SelectedStats", "SelectedEffect", "BudgetCaption", "BudgetLabel", "SizeLabel", "CostHint", "CrewComparison"]:
   var item := scene.find_child(name, true, false) as Control
   if item == null or item.get_theme_font_size("font_size") * pixel_scale < 12.9:
    _fail("Text below 13 pixels: %s %s" % [name, dimensions]); return
  for name in ["BackButton", "NextButton", "TutorialHelpButton", "SectionCrew", "SectionRecruit", "SectionCompare", "SectionEditname", "GeneralistButton", "ExpertButton"]:
   var button := scene.find_child(name, true, false) as Button
   var font := button.get_theme_font("font")
   var text_width := font.get_string_size(button.text, HORIZONTAL_ALIGNMENT_LEFT, -1, button.get_theme_font_size("font_size")).x
   var style := button.get_theme_stylebox("normal")
   if text_width + style.get_minimum_size().x > button.size.x + 0.1:
    _fail("Button text does not fit: %s %s" % [name, dimensions]); return
  var popup := (scene.find_child("LeaderPicker", true, false) as OptionButton).get_popup()
  if popup.get_theme_font_size("font_size") * pixel_scale < 12.9:
   _fail("Leader popup text below 13 pixels: %s" % dimensions); return
  var roster_list := scene.find_child("RosterList", true, false) as VBoxContainer
  for row in roster_list.get_children():
   for child in row.get_children():
    if child is Button and child.get_theme_font_size("font_size") * pixel_scale < 12.9:
     _fail("Crew row text below 13 pixels: %s" % dimensions); return
  for n in ["LeaderPicker", "BackButton", "NextButton", "SectionCrew", "SectionRecruit", "SectionCompare", "SectionEditname"]:
   var c := scene.find_child(n, true, false) as Control
   var pixels_y := c.size.y * float(dimensions.y) / screen.size.y if c else 0.0
   var pixels_x := c.size.x * float(dimensions.y) / screen.size.y if c else 0.0
   if c == null or not c.is_visible_in_tree() or not safe_logical.encloses(c.get_global_rect()) or pixels_y < 48.0 or pixels_x < 48.0:
    _fail("Control outside viewport or too small: %s %s %s" % [n, c.get_global_rect() if c else "missing", screen])
    return
  var scroll := scene.find_child("BodyScroll", true, false) as ScrollContainer
  for pair in [["SectionCrew", "RosterList"], ["SectionRecruit", "Actions"], ["SectionCompare", "CrewComparison"], ["SectionEditname", "BewohnerBuilderPanel"]]:
   (scene.find_child(pair[0], true, false) as Button).pressed.emit()
   await process_frame
   await process_frame
   var target := scene.find_child(pair[1], true, false) as Control
   if not scroll.get_global_rect().intersects(target.get_global_rect()):
    _fail("Section jump inaccessible: %s viewport=%s target=%s" % [pair[0], scroll.get_global_rect(), target.get_global_rect()])
    return
   if pair[0] == "SectionEditname":
    var name_edit := scene.find_child("NameEdit", true, false) as Control
    if not scroll.get_global_rect().grow(0.1).encloses(name_edit.get_global_rect()):
     _fail("Name editor must be fully visible after its shortcut")
     return
   if pair[0] == "SectionCompare" and not scroll.get_global_rect().grow(0.1).encloses(target.get_global_rect()):
    _fail("Full comparison text must fit after its shortcut")
    return
   if pair[0] == "SectionRecruit":
    for name in ["GeneralistButton", "ExpertButton"]:
     var recruit := scene.find_child(name, true, false) as Control
     if not scroll.get_global_rect().grow(0.1).encloses(recruit.get_global_rect()) or recruit.size.x * float(dimensions.y) / screen.size.y < 48.0 or recruit.size.y * float(dimensions.y) / screen.size.y < 48.0:
      _fail("Recruit action clipped or too small: %s %s scroll %s" % [name, recruit.get_global_rect(), scroll.get_global_rect()])
      return
  print("PASS layout ", dimensions, " touch=", builder.get("_touch_height"))
 var help_button := scene.find_child("TutorialHelpButton", true, false) as Button
 help_button.pressed.emit()
 await process_frame
 var help_panel := scene.find_child("TutorialHelpPanel", true, false) as Control
 var help_close := scene.find_child("TutorialHelpClose", true, false) as Button
 if help_panel == null or not help_panel.visible or help_close == null:
  _fail("Tutorial must still open its transcript"); return
 help_close.pressed.emit()
 if help_panel.visible:
  _fail("Tutorial must still close"); return
 builder.call("_on_preset_scavenger")
 var old_count := (builder.get("_roster") as Array).size()
 builder.call("_on_add_generalist")
 if (builder.get("_roster") as Array).size() != old_count + 1:
  _fail("Recruit must still add a crew member")
  return
 var roster := builder.get("_roster") as Array
 builder.call("_on_select_person", str(roster.back().id))
 if not (scene.find_child("SelectedHeading", true, false) as Label).text.contains(str(roster.back().displayName)):
  _fail("Roster selection must show the correct person")
  return
 var picker := scene.find_child("LeaderPicker", true, false) as OptionButton
 picker.select(1)
 picker.item_selected.emit(1)
 if Last100RunState.crew_leader_id != str(picker.get_item_metadata(1)) or (scene.find_child("NextButton", true, false) as Button).disabled:
  _fail("Leader selection must persist and enable entry with a valid crew")
  return
 for i in range(7):
  builder.call("_on_add_generalist")
 await process_frame
 await process_frame
 var list := scene.find_child("RosterList", true, false) as VBoxContainer
 var scroll := scene.find_child("BodyScroll", true, false) as ScrollContainer
 if list.get_child_count() != 12:
  _fail("All 12 affordable generalists must remain present")
  return
 var last_row := list.get_child(11) as Control
 scroll.scroll_vertical += roundi(last_row.get_global_rect().end.y - scroll.get_global_rect().end.y)
 await process_frame
 await process_frame
 if not scroll.get_global_rect().grow(0.1).encloses(last_row.get_global_rect()):
  _fail("Outer scroll must reach the last of 12 crew members: %s vs %s" % [last_row.get_global_rect(), scroll.get_global_rect()])
  return
 print("PASS targeted scroll, roster selection, recruitment and pinned navigation")
 scene.queue_free()
 quit(0)

func _fail(message: String) -> void:
 push_error(message)
 quit(1)
