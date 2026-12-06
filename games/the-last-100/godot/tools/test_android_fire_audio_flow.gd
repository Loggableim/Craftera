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
func playing(facade: Node, stream: AudioStream) -> Array:
 var found: Array = []
 for player: AudioStreamPlayer in facade._ambience_pool:
  if player.playing and player.stream == stream: found.append(player)
 return found
func run() -> void:
 if not OS.has_feature("android"):
  fail("Android feature required"); return
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 root.size = Vector2i(960,540)
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 var audio = root.get_node("Last100Audio")
 var facade = root.get_node("CrafteraAudio")
 var cold := "--cold" in OS.get_cmdline_user_args()
 var two_fires := "--two-fires" in OS.get_cmdline_user_args()
 var mute_clear := "--mute-clear" in OS.get_cmdline_user_args()
 var mute_menu := "--mute-menu" in OS.get_cmdline_user_args()
 if "--cold-burning" in OS.get_cmdline_user_args():
  if not audio.is_muted() or not FileAccess.file_exists(Last100RunState.SAVE_PATH):
   fail("Cold burning fixture must have persisted mute and run"); return
  var cold_bed := AudioStreamGenerator.new()
  var cold_alarm := AudioStreamGenerator.new()
  audio._stream_cache["bunker.ambience"] = cold_bed
  audio._stream_cache["fire.alarm"] = cold_alarm
  var transition := root.get_node_or_null("Last100Transition")
  if transition: root.remove_child(transition)
  var menu = load("res://scenes/main_menu.tscn").instantiate()
  root.add_child(menu)
  current_scene = menu
  await frames(4)
  var next := menu.find_child("NextButton", true, false) as Button
  if next == null or next.text != "Continue bunker":
   fail("Cold menu must offer Continue bunker"); return
  await press(next)
  await frames(8)
  if current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn" or not Last100RunState.has_room_fire() or not audio._fire_requested or audio._fire_active:
   fail("Muted Continue must load fire and retain silent alarm request"); return
  if audio._saved_bed_cue != "bunker.ambience" or not is_equal_approx(audio._bed_volume_db, -22.0):
   fail("Muted Continue must select bunker bed, not menu: cue=%s db=%s" % [audio._saved_bed_cue,audio._bed_volume_db]); return
  audio.set_muted(false)
  if not audio._fire_active or playing(facade,cold_alarm).size() != 1 or audio._current_music_cue != "bunker.ambience":
   fail("Unmute after cold Continue must start alarm and remember bunker bed"); return
  print("PASS COLD muted burning save → menu Continue → bunker alarm with bunker bed −22 dB")
  quit(0); return
 if cold:
  var master := AudioServer.get_bus_index("Master")
  if not audio.is_muted() or master < 0 or not AudioServer.is_bus_mute(master):
   fail("Cold process must restore mute and muted Master bus"); return
  print("PASS COLD saved mute=true and Master bus muted")
  quit(0); return
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use isolated fresh profile"); return
 Last100RunState.reset()
 Last100RunState.set_crew_roster([{"id":"ash","displayName":"Ash"},{"id":"mira","displayName":"Mira"},{"id":"holt","displayName":"Holt"},{"id":"rook","displayName":"Rook"}], false)
 Last100RunState.day = 3
 Last100RunState.ensure_room_devices()
 # Explicit fixture fire and part; no claim that the fire occurred naturally.
 Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
 if two_fires: Last100RunState.room_devices.devices["device.water-pumps"].onFire = true
 Last100RunState.flags["flag.room-fire"] = true
 Last100RunState.set_materials({"spare-parts":2 if two_fires else 1})
 if not Last100RunState.save():
  fail("Fixture save failed"); return
 if "--seed-burning" in OS.get_cmdline_user_args():
  audio.set_muted(true)
  print("PASS saved muted burning fixture")
  quit(0); return
 var bed := AudioStreamGenerator.new()
 var alarm := AudioStreamGenerator.new()
 audio._stream_cache["bunker.ambience"] = bed
 audio._stream_cache["fire.alarm"] = alarm
 audio.set_muted(false)
 audio.play_music("bunker.ambience", -25.0)
 if playing(facade,bed).size() != 1 or not is_equal_approx(playing(facade,bed)[0].volume_db, -25.0):
  fail("Fixture bed must start at chosen −25 dB"); return
 var transition := root.get_node_or_null("Last100Transition")
 if transition: root.remove_child(transition)
 var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
 root.add_child(bunker)
 current_scene = bunker
 await frames(8)
 if not audio._fire_active or playing(facade,alarm).size() != 1:
  fail("Real bunker fire projection must start alarm player"); return
 print("PASS real bunker fixture fire starts alarm on ambience pool")
 if mute_clear or mute_menu:
  audio.set_muted(true)
  audio.set_fire_alarm(true)
  if not audio._fire_requested or audio._fire_active or not playing(facade,alarm).is_empty():
   fail("Muted fire request must remain silent and pending"); return
 if mute_menu:
  var menu_bed := AudioStreamGenerator.new()
  audio._stream_cache["menu.ambience"] = menu_bed
  change_scene_to_file("res://scenes/main_menu.tscn")
  await frames(6)
  var menu := current_scene
  if menu == null or menu.scene_file_path != "res://scenes/main_menu.tscn":
   fail("Actual main menu must load while muted"); return
  await press(menu.find_child("MuteButton", true, false) as Button)
  if audio.is_muted() or audio._fire_requested or audio._fire_active or not playing(facade,alarm).is_empty() or playing(facade,menu_bed).size() != 1 or not is_equal_approx(playing(facade,menu_bed)[0].volume_db, -28.0):
   fail("Unmute in menu must play menu bed at −28 dB without stale alarm: cue=%s menu=%d bunker=%d alarm=%d db=%s" % [audio._current_music_cue, playing(facade,menu_bed).size(), playing(facade,bed).size(), playing(facade,alarm).size(), audio._bed_volume_db]); return
  print("PASS muted fire → actual menu → Unmute: menu bed −28 dB, no alarm")
  quit(0); return

 if "--mute-cycle" in OS.get_cmdline_user_args():
  # The product exposes its mute toggle on the menu, not in the bunker.
  # Mount the real scene_flow button/handler without navigating away from fire.
  var controls := CanvasLayer.new()
  controls.set_script(load("res://scripts/scene_flow.gd"))
  var screen := Control.new()
  screen.name = "Screen"
  controls.add_child(screen)
  var brand := Control.new()
  brand.name = "Brand"
  screen.add_child(brand)
  var nav := HBoxContainer.new()
  nav.name = "Nav"
  brand.add_child(nav)
  root.add_child(controls)
  controls._ensure_mute_toggle()
  var mute := nav.get_node("MuteButton") as Button
  await press(mute)
  var master := AudioServer.get_bus_index("Master")
  if not audio.is_muted() or not AudioServer.is_bus_mute(master) or not playing(facade,alarm).is_empty():
   fail("Mute button must silence the active alarm"); return
  await press(mute)
  if audio.is_muted() or AudioServer.is_bus_mute(master) or not audio._fire_active or playing(facade,alarm).size() != 1:
   fail("Unmute while fire remains must restore active alarm: active=%s alarm=%d bed=%d" % [audio._fire_active, playing(facade,alarm).size(), playing(facade,bed).size()]); return
  print("PASS Mute/Unmute button restores ongoing alarm")
  controls.queue_free()
  await process_frame

 for fire_index in (2 if two_fires else 1):
  var demo = bunker.get_node("ScavengeDemo")
  var incident := demo.find_child("IncidentButton", true, false) as Button
  if not incident.is_visible_in_tree():
   await press(demo.find_child("MoreActionsButton", true, false) as Button)
   (demo.get("_extra_scroll") as ScrollContainer).ensure_control_visible(incident)
   await frames(2)
  await press(incident)
  await frames(6)
  var scene = current_scene
  if scene == null or scene.scene_file_path != "res://scenes/event_decision.tscn":
   fail("Incident action must open real incident"); return
  var choice: Button
  for b: Button in scene._choice_buttons:
   if b.get_meta("incident_choice_id", "") == "extinguish-parts": choice = b
  await press(choice)
  var remains := two_fires and fire_index == 0
  if not scene._chose or Last100RunState.has_room_fire() != remains or Last100RunState.material_amount("spare-parts") != (1 if remains else 0):
   fail("Confirmed incident must extinguish only its target and spend a part"); return
  if mute_clear:
   if audio._fire_requested or audio._fire_active or not audio.is_muted() or not playing(facade,alarm).is_empty():
    fail("Extinguishing while muted must clear the pending alarm"); return
   audio.set_muted(false)
   if audio._fire_active or not playing(facade,alarm).is_empty() or playing(facade,bed).size() != 1 or not is_equal_approx(playing(facade,bed)[0].volume_db,-25.0):
    fail("Unmute after muted extinguish must restore only bunker bed −25 dB"); return
   print("PASS muted request and extinguish → Unmute: bunker bed −25 dB, no alarm")
  if remains:
   if not audio._fire_active or playing(facade,alarm).size() != 1:
    fail("First confirmed extinguish must leave alarm active for remaining fire"); return
   print("PASS first fire out, one remains and alarm continues")
  else:
   if audio._fire_active or not playing(facade,alarm).is_empty() or playing(facade,bed).size() != 1 or not is_equal_approx(playing(facade,bed)[0].volume_db,-25.0):
    fail("Last confirmed extinguish must stop alarm and restore chosen bed −25 dB"); return
   print("PASS last fire out, alarm stops and bed restores −25 dB")
  await press(scene.continue_button)
  await frames(8)
  bunker = current_scene
  if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn":
   fail("Incident return must load bunker"); return
  if remains:
   if not audio._fire_active or playing(facade,alarm).size() != 1:
    fail("Returning with remaining fire must retain alarm: active=%s alarm=%d bed=%d cue=%s" % [audio._fire_active, playing(facade,alarm).size(), playing(facade,bed).size(), audio._current_music_cue]); return
   print("PASS bunker return with fire retains alarm")
  elif audio._fire_active or not playing(facade,alarm).is_empty() or playing(facade,bed).size() != 1 or not is_equal_approx(playing(facade,bed)[0].volume_db,-25.0):
   fail("Bunker return after last fire must retain bed −25 dB"); return
  else:
   print("PASS bunker return after last fire retains bed −25 dB")
 audio.set_muted(true)
 var master := AudioServer.get_bus_index("Master")
 if not audio.is_muted() or master < 0 or not AudioServer.is_bus_mute(master):
  fail("Mute must stop audio and mute Master"); return
 current_scene.queue_free()
 current_scene = null
 # Test-owned generated streams and players are released before engine shutdown.
 for player in facade.get_children():
  if player is AudioStreamPlayer:
   player.stop()
   player.stream = null
 audio._stream_cache.erase("bunker.ambience")
 audio._stream_cache.erase("fire.alarm")
 await frames(5)
 quit(0)
