extends SceneTree
const SCENE = preload("res://scenes/power_balance.tscn")
func _initialize(): call_deferred("run")
func fail(s):
 push_error(s)
 quit(1)
func run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("profile not empty")
  return
 root.size = Vector2i(800, 360)
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 var blocked = ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
 DirAccess.make_dir_absolute(blocked)
 var scene = SCENE.instantiate()
 scene._android_fuel_only = true
 root.add_child(scene)
 await process_frame
 scene._sidecar._desktop = false
 if scene.get("_save_error_phase") != "start" or scene.hold_button.disabled or Last100ScavengeDemoState.has_result:
  fail("start save failure must block inputs and success")
  return
 DirAccess.remove_absolute(blocked)
 scene.hold_button.pressed.emit()
 await process_frame
 if scene.get("_save_error_phase") != "" or scene._finished:
  fail("start retry did not persist run")
  return
 var id = scene.get("_run_id")
 if not id is String or id.is_empty():
  fail("run identity must be persisted before play")
  return
 for i in range(7):
  var direction = scene._suggested_direction(Last100PowerBalanceRules.current_drift(scene._state), int(scene._state.needle))
  scene._submit(direction)
 DirAccess.make_dir_absolute(blocked)
 var direction = scene._suggested_direction(Last100PowerBalanceRules.current_drift(scene._state), int(scene._state.needle))
 scene._submit(direction)
 await process_frame
 if scene.get("_save_error_phase") != "finish" or scene.reward_label.text.contains("Fuel earned") or Last100ScavengeDemoState.has_result or FileAccess.file_exists("user://power_balance_input_log.json"):
  fail("finish save failure must not display or publish success")
  return
 if not root.get_visible_rect().encloses(scene.hold_button.get_global_rect()):
  fail("retry inaccessible")
  return
 DirAccess.remove_absolute(blocked)
 scene.hold_button.pressed.emit()
 await process_frame
 var receipt = Last100RunState.get_power_receipt(id)
 if scene.get("_save_error_phase") != "" or receipt.get("status") != "local_applied" or not scene.reward_label.text.contains("Fuel earned") or not Last100ScavengeDemoState.has_result or not FileAccess.file_exists("user://power_balance_input_log.json"):
  fail("retry must publish confirmed result: %s" % scene.reward_label.text)
  return
 if not root.get_visible_rect().encloses(scene.close_button.get_global_rect()):
  fail("return inaccessible")
  return
 print("PASS power UI 800x360: actual finish save failure, retry and confirmed receipt")
 quit(0)
