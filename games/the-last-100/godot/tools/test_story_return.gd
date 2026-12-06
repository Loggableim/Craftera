extends SceneTree

func _initialize() -> void:
 call_deferred("_run")

func _run() -> void:
 for mode in [[false, false, "res://scenes/crew_builder.tscn"], [false, true, "res://scenes/main_menu.tscn"], [true, false, "res://scenes/main_menu.tscn"]]:
  for use_skip in [true, false]:
   var intro = load("res://scenes/intro.tscn").instantiate()
   root.add_child(intro)
   intro.call("_start_briefing", mode[0], mode[1])
   var skip = intro.get_node("SkipButton") as Button
   var next = intro.get_node("ContinueButton") as Button
   var menu = mode[2].ends_with("main_menu.tscn")
   if ("menu" in skip.text.to_lower() or "menü" in skip.text.to_lower()) != menu:
    printerr("FAIL skip label ", mode, " ", skip.text); quit(1); return
   if use_skip:
    skip.pressed.emit()
   else:
    next.pressed.emit(); next.pressed.emit()
    if ("menu" in next.text.to_lower() or "menü" in next.text.to_lower()) != menu:
     printerr("FAIL final label ", mode, " ", next.text); quit(1); return
    next.pressed.emit()
   await process_frame
   await process_frame
   if current_scene == null or current_scene.scene_file_path != mode[2]:
    printerr("FAIL destination ", mode, " skip=", use_skip); quit(1); return
   current_scene.queue_free()
   current_scene = null
   intro.queue_free()
   await process_frame
 print("PASS Android new and resumed; desktop; skip and final continue")
 quit(0)
