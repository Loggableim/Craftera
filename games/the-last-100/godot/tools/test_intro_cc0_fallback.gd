extends SceneTree

class NoReview extends "res://scripts/intro_story.gd":
 func _briefing_texture(_path: String) -> Texture2D:
  return null

class HasReview extends "res://scripts/intro_story.gd":
 func _briefing_texture(_path: String) -> Texture2D:
  var image := Image.create(4, 4, false, Image.FORMAT_RGBA8)
  image.fill(Color.WHITE)
  return ImageTexture.create_from_image(image)

func _initialize() -> void:
 call_deferred("run")

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func run() -> void:
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 for physical in [Vector2i(800,360), Vector2i(960,540), Vector2i(2392,1080)]:
  root.size = physical
  var intro = load("res://scenes/intro.tscn").instantiate()
  intro.set_script(NoReview)
  root.add_child(intro)
  for i in range(3): await process_frame
  var art = intro.get_node_or_null("Stage/BriefingFallback") as Control
  if art == null or not art.visible or art.mouse_filter != Control.MOUSE_FILTER_IGNORE:
   fail("Missing non-interactive fallback at %s" % physical); return
  for page in 3:
   intro._briefing_page = page
   intro._show_briefing_page()
   await process_frame
   if not art.visible or int(art.get_meta("briefing_page", -1)) != page or not (intro.get_node("Stage") as Control).get_global_rect().encloses(art.get_global_rect()):
    fail("Fallback stage or page incorrect %s page %d" % [physical,page]); return
  intro.queue_free()
  await process_frame
 var review = load("res://scenes/intro.tscn").instantiate()
 review.set_script(HasReview)
 root.add_child(review)
 await process_frame
 if review.get_node("Stage/BriefingFallback").visible or not review.get_node("Stage/BriefingBackground").visible:
  fail("Review art must take precedence over fallback"); return
 print("PASS CC0 fallback three pages, 800×360/960×540/2392×1080; optional review precedence")
 quit(0)
