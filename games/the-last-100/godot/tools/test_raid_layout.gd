extends SceneTree
func _initialize():
 call_deferred("run")
func run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use isolated profile"); return
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 for size in [Vector2i(800,360), Vector2i(960,540), Vector2i(2392,1080)]:
  root.size = size
  await process_frame
  var raid = (load("res://scenes/raid_hold.tscn") as PackedScene).instantiate()
  root.add_child(raid)
  raid.call("_enable_offline_display")
  await process_frame
  await process_frame
  var logical = root.get_visible_rect()
  var scale = float(size.y) / logical.size.y
  var seen: Array[Rect2] = []
  for n in ["TurretButton", "ReinforceButton", "HoldFireButton", "CloseButton"]:
   var button = raid.find_child(n, true, false) as Button
   var rect = button.get_global_rect()
   if not logical.grow(0.1).encloses(rect) or rect.size.x * scale < 47.9 or rect.size.y * scale < 47.9:
    fail("Touch target outside viewport or below 48px %s %s %s" % [size, n, rect]); return
   for previous in seen:
    if rect.intersects(previous):
     fail("Actions overlap %s" % size); return
   seen.append(rect)
   if n != "CloseButton" and (button.text.is_empty() or button.modulate.a < 0.99 or button.text.contains("★")):
    fail("Action missing or highlighted %s" % n); return
  var stage = raid.find_child("BattleStage", true, false) as Control
  if not stage.visible or not logical.encloses(stage.get_global_rect()):
   fail("Battle stage outside viewport %s %s" % [size, stage.get_global_rect()]); return
  if raid.call("_raid_icon", "res://missing_raid_icon.png") != null:
   fail("Missing icon must silently fall back"); return
  var initial_reward := raid.find_child("Reward", true, false) as Label
  var initial_close := raid.find_child("CloseButton", true, false) as Button
  if not initial_reward.text.contains("Leaving now discards this defense") or initial_close.text != "Leave defense":
   fail("Leaving an unfinished defense must be visible without a tooltip: %s" % size); return
  var pressure = int(Last100RaidHoldRules.current_wave(raid.get("_state")).get("pressure"))
  (raid.find_child("TurretButton", true, false) as Button).pressed.emit()
  await process_frame
  if not initial_reward.text.contains("Leaving now discards this defense"):
   fail("Unfinished defense warning lost after choice: %s" % size); return
  if (raid.find_child("BattleResult", true, false) as Label).text.find("Turret") < 0:
   fail("Response must identify selected action"); return
  for i in 4:
   (raid.find_child("ReinforceButton", true, false) as Button).pressed.emit()
  await process_frame
  await process_frame
  var reward := raid.find_child("Reward", true, false) as Label
  var close := raid.find_child("CloseButton", true, false) as Button
  if not reward.text.contains("Morale") or not logical.grow(0.1).encloses(reward.get_global_rect()) or not logical.grow(0.1).encloses(close.get_global_rect()):
   fail("Final consequence or return is not visible: %s %s" % [size, reward.get_global_rect()]); return
  if close.text != "Return to bunker" or reward.text.contains("Leaving now"):
   fail("Confirmed result must offer bunker return without unfinished warning: %s" % size); return
  if (raid.find_child("ActionRow", true, false) as Control).visible:
   fail("Completed defense must not show inactive action cards"); return
  print("PASS ", size, " wave ", pressure, " touch/neutral actions/stage/response")
  raid.queue_free()
  await process_frame
 quit(0)
func fail(message: String):
 push_error(message)
 quit(1)
