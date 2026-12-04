extends SceneTree

func _initialize() -> void:
 call_deferred("run")

func tap(control: Control) -> void:
 var factor := Vector2(root.size) / root.get_visible_rect().size
 var pos := control.get_global_rect().get_center() * factor
 var down := InputEventScreenTouch.new()
 down.position = pos
 down.index = 0
 down.pressed = true
 root.push_input(down, false)
 await process_frame
 var up := InputEventScreenTouch.new()
 up.position = pos
 up.index = 0
 up.pressed = false
 root.push_input(up, false)
 await process_frame

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func run() -> void:
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use isolated profile"); return
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 var original := root.get_node_or_null("Last100Transition")
 if original: root.remove_child(original)
 for size in [Vector2i(800,360), Vector2i(960,540)]:
  root.size = size
  await process_frame
  for completed in [false, true]:
   var scene = load("res://scenes/raid_hold.tscn").instantiate()
   scene._offline_copy = true
   root.add_child(scene)
   current_scene = scene
   await process_frame
   await process_frame
   if completed:
    for i in 5:
     (scene.find_child("ReinforceButton", true, false) as Button).pressed.emit()
    await process_frame
    if not scene._finished or not scene._save_error_phase.is_empty():
     fail("Expected a saved raid before direct return"); return
   else:
    (scene.find_child("ReinforceButton", true, false) as Button).pressed.emit()
    await process_frame
   var save_before := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
   var inputs_before: Array = scene._state.inputs.duplicate(true)
   await tap(scene.close_button)
   var dialog = scene.find_child("LeaveRaidConfirmation", true, false) if is_instance_valid(scene) else null
   if completed:
    if is_instance_valid(scene) and dialog != null and dialog.visible:
     fail("Saved completion must return directly"); return
   else:
    if dialog == null or not dialog.visible:
     fail("Touching leave during an unfinished raid must show confirmation"); return
    var viewport := root.get_visible_rect()
    var factor := float(size.y) / viewport.size.y
    var cancel := dialog.find_child("CancelLeave", true, false) as Button
    var confirm := dialog.find_child("ConfirmLeave", true, false) as Button
    for button in [cancel, confirm]:
     var rect: Rect2 = button.get_global_rect()
     if not viewport.encloses(rect) or rect.size.x * factor < 47.9 or rect.size.y * factor < 47.9:
      fail("Confirmation touch target too small or clipped %s %s" % [size, rect]); return
    await tap(cancel)
    if dialog.visible or int(scene._state.step) != 1 or scene._state.inputs != inputs_before or FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != save_before:
     fail("Cancel must keep the same raid and wave"); return
    await tap(scene.close_button)
    if not dialog.visible:
     fail("Confirmation must reopen"); return
    await tap(confirm)
   await process_frame
   await process_frame
   if current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn":
    fail("Confirmed leave / saved return must reach bunker %s" % size); return
   current_scene.queue_free()
   current_scene = null
   await process_frame
  print("PASS ", size, " real touch: cancel preserves wave/inputs/save bytes; confirm and saved return load bunker")
 if original: root.add_child(original)
 quit(0)

