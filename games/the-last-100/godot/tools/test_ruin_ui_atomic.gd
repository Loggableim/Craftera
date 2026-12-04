extends SceneTree
const SCENE = preload("res://scenes/ruin_crawl.tscn")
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
 scene._android_offline = true
 root.add_child(scene)
 await process_frame
 if scene._save_error_phase != "start" or not scene._retry_save_button.visible or Last100ScavengeDemoState.has_result:
  fail("start save failure must block inputs and success")
  return
 DirAccess.remove_absolute(blocked)
 scene._retry_save_button.pressed.emit()
 await process_frame
 if scene._run_id.is_empty() or scene._finished or Last100RunState.get_ruin_receipt(scene._run_id).get("status") != "open":
  fail("begin did not persist open run")
  return
 var route = ["enter", "enter", "enter", "skip", "enter", "enter"]
 for i in range(5):
  scene._submit({"type":route[i], "step":i, "site":i})
 DirAccess.make_dir_absolute(blocked)
 scene._submit({"type":route[5], "step":5, "site":5})
 await process_frame
 if scene._save_error_phase != "finish" or not scene._retry_save_button.visible or Last100RunState.get_ruin_receipt(scene._run_id).status != "open" or scene.site_clue.text.contains("Supplies collected") or Last100ScavengeDemoState.has_result:
  fail("finish error must not claim or apply success")
  return
 if not root.get_visible_rect().encloses(scene._retry_save_button.get_global_rect()):
  fail("retry inaccessible: %s" % scene._retry_save_button.get_global_rect())
  return
 DirAccess.remove_absolute(blocked)
 scene._retry_save_button.pressed.emit()
 await process_frame
 if scene._save_error_phase != "" or Last100RunState.get_ruin_receipt(scene._run_id).status != "local_applied" or not scene.site_clue.text.contains("Supplies collected") or not scene.reward_label.text.contains("power +2") or not Last100ScavengeDemoState.has_result:
  fail("retry failed: %s %s" % [scene.site_clue.text, scene.reward_label.text])
  return
 if not root.get_visible_rect().encloses(scene.close_button.get_global_rect()):
  fail("close inaccessible: %s" % scene.close_button.get_global_rect())
  return
 print("PASS ruin UI 800x360: open, actual save failure, no success, retry, receipt +power, return")
 quit(0)
