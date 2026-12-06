extends SceneTree

class SilentAudio extends Node:
 var lang := "en"
 func voice_language() -> String: return lang
 func set_voice_language(value: String) -> void: lang = value
 func stop_voice() -> void: pass

func _initialize() -> void: call_deferred("run")
func fail(s: String) -> void:
 push_error(s)
 quit(1)
func frames(n: int = 4) -> void:
 for i in n: await process_frame
func press(b: Button) -> void:
 if b == null or not b.is_visible_in_tree() or b.disabled:
  fail("Story button unavailable"); return
 b.pressed.emit()
 await process_frame
func make_menu() -> Node:
 var menu = load("res://scenes/main_menu.tscn").instantiate()
 root.add_child(menu)
 current_scene = menu
 await frames()
 return menu
func story_from_menu(menu: Node) -> Node:
 await press(menu.find_child("IntroButton", true, false) as Button)
 await frames()
 if current_scene == null or current_scene.scene_file_path != "res://scenes/intro.tscn":
  fail("The story must open actual intro scene"); return null
 return current_scene
func run() -> void:
 if not OS.has_feature("android") or FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use Android feature and fresh profile"); return
 root.size = Vector2i(800,360)
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 var transition := root.get_node_or_null("Last100Transition")
 if transition: root.remove_child(transition)
 var original_audio := root.get_node_or_null("Last100Audio")
 if original_audio: root.remove_child(original_audio)
 var audio := SilentAudio.new()
 audio.name = "Last100Audio"
 root.add_child(audio)
 var menu = await make_menu()
 var intro = await story_from_menu(menu)
 if intro == null: return
 var titles_en := ["ASHFALL", "THE SEAL", "YOUR FIRST DAYS"]
 var titles_de := ["ASCHEREGEN", "DIE VERSIEGELUNG", "DIE ERSTEN TAGE"]
 for page in 3:
  var title := intro.get_node("CaptionBar/VBox/Chapter") as Label
  var caption := intro.get_node("CaptionBar/VBox/Caption") as Label
  if title.text != titles_en[page] or caption.text.strip_edges().is_empty():
   fail("English text missing at page %d" % page); return
  var english := caption.text
  await press(intro.find_child("LanguageButton", true, false) as Button)
  if title.text != titles_de[page] or caption.text.strip_edges().is_empty() or caption.text == english:
   fail("German text missing at page %d: %s" % [page,caption.text]); return
  await press(intro.find_child("LanguageButton", true, false) as Button)
  if title.text != titles_en[page] or caption.text != english:
   fail("Language switch must restore English on page %d" % page); return
  if page < 2: await press(intro.get_node("ContinueButton") as Button)
 if (intro.get_node("ContinueButton") as Button).text != "Choose crew":
  fail("Fresh final story page must offer crew"); return
 await press(intro.get_node("ContinueButton") as Button)
 await frames()
 if current_scene == null or current_scene.scene_file_path != "res://scenes/crew_builder.tscn":
  fail("Fresh story must reach real crew scene"); return
 print("PASS fresh story: all three EN/DE pages without voice → crew")
 current_scene.queue_free()
 current_scene = null
 await process_frame
 Last100RunState.reset()
 Last100RunState.set_crew_roster([{"id":"ash","displayName":"Ash"},{"id":"mira","displayName":"Mira"},{"id":"holt","displayName":"Holt"},{"id":"rook","displayName":"Rook"}], false)
 Last100RunState.day = 3
 if not Last100RunState.save():
  fail("Cannot save established test fixture"); return
 var saved := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
 for use_skip in [false,true]:
  menu = await make_menu()
  if (menu.find_child("NextButton", true, false) as Button).text != "Continue bunker":
   fail("Established fixture must offer Continue bunker"); return
  intro = await story_from_menu(menu)
  if intro == null: return
  if use_skip:
   if not (intro.get_node("SkipButton") as Button).text.to_lower().contains("menu"):
    fail("Saved story skip must name menu"); return
   await press(intro.get_node("SkipButton") as Button)
  else:
   await press(intro.get_node("ContinueButton") as Button)
   await press(intro.get_node("ContinueButton") as Button)
   if (intro.get_node("ContinueButton") as Button).text != "Continue to menu":
    fail("Saved story final button must name menu"); return
   await press(intro.get_node("ContinueButton") as Button)
  await frames()
  if current_scene == null or current_scene.scene_file_path != "res://scenes/main_menu.tscn" or FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != saved:
   fail("Saved story exit must return to menu without save changes"); return
  current_scene.queue_free()
  current_scene = null
  await process_frame
 print("PASS established fixture: story final and skip return to menu without save changes")
 quit(0)
