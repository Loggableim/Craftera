extends SceneTree
func _initialize(): call_deferred("run")
func run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  push_error("Use an isolated empty profile")
  quit(1)
  return
 OS.set_environment("LAST100_SIDECAR_URL","http://127.0.0.1:1")
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
 root.content_scale_size=Vector2i(1280,720)
 Last100RunState.reset()
 Last100RunState.set_materials({"metal":3,"wood":2,"construction-material":4})
 Last100RunState.save()
 var view=load("res://scenes/expand_bay.tscn").instantiate()
 view._android_economy=true
 root.add_child(view)
 for i in range(5): await process_frame
 view._checking_host=false
 view._host_required=false
 for physical in [Vector2i(800,360),Vector2i(960,540)]:
  root.size=physical
  for i in range(5): await process_frame
  view._refresh()
  view._select_room("room.workshop")
  print("PRE ",physical," cost=",view.selected_cost.text," status=",view.status_label.text)
  if physical == Vector2i(800,360):
   view.confirm_button.pressed.emit()
   for i in range(5): await process_frame
  print("POST ",physical," status=",view.status_label.text," stock=",view.bag_label.text," status_rect=",view.status_label.get_global_rect()," viewport=",root.get_visible_rect()," button=",view.continue_button.text)
  if not view.status_label.text.contains("Ruin Crawl") or not view.bag_label.text.contains("Metal 0") or not root.get_visible_rect().encloses(view.continue_button.get_global_rect()) or view.status_label.get_visible_line_count() < view.status_label.get_line_count():
   push_error("Post-purchase missing-material guidance or return is not visible")
   quit(1)
   return
 Last100RunState.set_materials({"metal":1,"construction-material":1})
 view._show_build_success("room.workshop",false)
 if not view.status_label.text.contains("Inventory / Workshop"):
  push_error("Affordable recipe must lead to workshop")
  quit(1)
  return
 Last100RunState.ensure_room_devices()
 Last100RunState.room_devices.devices["device.generator"].onFire=true
 view._show_build_success("room.workshop",false)
 if not view.status_label.text.contains("Incident"):
  push_error("Active fire must take priority")
  quit(1)
  return
 print("PASS post-build guidance, stock, return and fire priority at 800/960")
 quit(0)
