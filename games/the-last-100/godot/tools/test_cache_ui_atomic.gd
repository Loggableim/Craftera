extends SceneTree
const SCENE = preload("res://scenes/cache_crack.tscn")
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
 var blocked = ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
 DirAccess.make_dir_absolute(blocked)
 var scene = SCENE.instantiate()
 scene._mobile_copy = true
 root.add_child(scene)
 await process_frame
 if scene._save_error_phase != "start" or scene.confirm_button.disabled or Last100ScavengeDemoState.has_result:
  fail("start save failure must block inputs and success")
  return
 DirAccess.remove_absolute(blocked)
 scene.confirm_button.pressed.emit()
 await process_frame
 if scene._run_id.is_empty() or scene._finished or Last100RunState.get_cache_receipt(scene._run_id).get("status") != "open":
  fail("begin did not persist open run")
  return
 var target = Last100CacheCrackRules.current_target(scene._state)
 scene._submit_set(target)
 DirAccess.make_dir_absolute(blocked)
 scene.confirm_button.pressed.emit()
 await process_frame
 if scene._save_error_phase != "finish" or scene.confirm_button.disabled or Last100RunState.get_cache_receipt(scene._run_id).status != "open" or scene.reward_label.text.contains("Recovered") or Last100ScavengeDemoState.has_result or FileAccess.file_exists("user://cache_crack_input_log.json"):
  fail("finish error must not claim success or write log")
  return
 if not root.get_visible_rect().encloses(scene.confirm_button.get_global_rect()):
  fail("retry inaccessible: %s" % scene.confirm_button.get_global_rect())
  return
 DirAccess.remove_absolute(blocked)
 scene.confirm_button.pressed.emit()
 await process_frame
 var receipt = Last100RunState.get_cache_receipt(scene._run_id)
 if scene._save_error_phase != "" or receipt.status != "local_applied" or not scene.reward_label.text.contains("spare parts") or not scene.reward_label.text.contains("power +1") or not Last100ScavengeDemoState.has_result or not FileAccess.file_exists("user://cache_crack_input_log.json"):
  fail("retry failed: %s" % scene.reward_label.text)
  return
 if not root.get_visible_rect().encloses(scene.close_button.get_global_rect()):
  fail("close inaccessible: %s" % scene.close_button.get_global_rect())
  return
 print("PASS cache UI 800x360: start/finish actual save failure, retry, receipt and return")
 quit(0)
