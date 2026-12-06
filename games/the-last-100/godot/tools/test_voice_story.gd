extends SceneTree

func _initialize() -> void:
 call_deferred("_run")

func _run() -> void:
 var audio := root.get_node("Last100Audio")
 audio.call("set_voice_language", "de")
 var scene := (load("res://scenes/intro.tscn") as PackedScene).instantiate()
 root.add_child(scene)
 await process_frame
 if not bool(scene.get("_briefing_desktop")):
  _fail("Desktop must show the localized manual briefing."); return
 var caption := scene.get_node("CaptionBar/VBox/Caption") as Label
 if caption.text != audio.call("voice_text", "briefing_ashfall") or not caption.text.begins_with("Die Netzkriege"):
  _fail("German narration text must match the cue manifest."); return
 var player := audio.get("_voice_player") as AudioStreamPlayer
 var german_stream := player.stream if player else null
 var picker := scene.get_node("LanguageButton") as Button
 picker.pressed.emit()
 if audio.call("voice_language") != "en" or caption.text != audio.call("voice_text", "briefing_ashfall") or not caption.text.begins_with("The Grid Wars"):
  _fail("Language switch must update setting and displayed text together."); return
 if FileAccess.file_exists("res://assets/audio/voice/en/briefing_ashfall.mp3") and (player == null or player.stream == null or player.stream == german_stream):
  _fail("Switching language must replace the active voice clip."); return
 scene.set("_voice_cues", {"en": {"briefing_ashfall": "English fallback"}, "de": {}})
 audio.call("set_voice_language", "de")
 scene.call("_show_briefing_page")
 if caption.text != "English fallback" or scene.call("_has_voice_caption", "de", "briefing_ashfall"):
  _fail("Missing German text must show English without mismatched German audio."); return
 scene.get_node("SkipButton").pressed.emit()
 if player and player.stream != null:
  _fail("Leaving the briefing must stop voice immediately."); return
 await process_frame
 await process_frame
 if current_scene == null or current_scene.scene_file_path != "res://scenes/main_menu.tscn":
  _fail("Desktop skip must keep its main-menu destination."); return
 current_scene.queue_free()
 current_scene = null
 await process_frame
 scene = (load("res://scenes/intro.tscn") as PackedScene).instantiate()
 root.add_child(scene)
 var next := scene.get_node("ContinueButton") as Button
 next.pressed.emit()
 next.pressed.emit()
 next.pressed.emit()
 await process_frame
 await process_frame
 if current_scene == null or current_scene.scene_file_path != "res://scenes/main_menu.tscn":
  _fail("Desktop final Continue must still open the main menu."); return
 print("PASS localized story, English fallback, language switch and desktop return")
 quit(0)

func _fail(message: String) -> void:
 push_error(message)
 quit(1)
