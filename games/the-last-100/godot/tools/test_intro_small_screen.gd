extends SceneTree

func _initialize() -> void:
 call_deferred("_run")

func _run() -> void:
 for dimensions in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(1280, 720), Vector2i(2392, 1080)]:
  var physical := Vector2(dimensions)
  root.size = dimensions
  root.content_scale_size = Vector2i(1280, 720)
  root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
  root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
  await process_frame
  var intro := (load("res://scenes/intro.tscn") as PackedScene).instantiate()
  root.add_child(intro)
  intro.call("_start_briefing")
  await process_frame
  var logical: Vector2 = root.get_visible_rect().size
  intro.call("_layout_briefing", logical, physical, Rect2(Vector2.ZERO, physical))
  await process_frame
  await process_frame
  var controls: Array = [intro.get_node("BriefingBackButton"), intro.get_node("ContinueButton"), intro.get_node("SkipButton"), intro.get_node("LanguageButton")]
  var scale := Vector2(physical.x / logical.x, physical.y / logical.y)
  for i in controls.size():
   var rect: Rect2 = controls[i].get_global_rect()
   var px := Rect2(rect.position * scale, rect.size * scale)
   if px.size.x < 47.5 or px.size.y < 47.5 or not Rect2(Vector2.ZERO, physical).encloses(px):
    _fail("Bad touch target at %s: %s" % [dimensions, px]); return
   for j in i:
    if rect.intersects(controls[j].get_global_rect()):
     _fail("Overlapping controls at %s: %s vs %s" % [dimensions, rect, controls[j].get_global_rect()]); return
  for language in ["en", "de"]:
   root.get_node("Last100Audio").call("set_voice_language", language)
   for page in 3:
    intro.set("_briefing_page", page)
    intro.call("_show_briefing_page")
    await process_frame
    await process_frame
    for i in controls.size():
     var rect: Rect2 = controls[i].get_global_rect()
     for j in i:
      if rect.intersects(controls[j].get_global_rect()):
       _fail("Briefing controls overlap at %s %s page %d: %s vs %s" % [dimensions, language, page, rect, controls[j].get_global_rect()]); return
    var caption := intro.get_node("CaptionBar/VBox/Caption") as Label
    var caption_rect := caption.get_global_rect()
    var bar_rect: Rect2 = intro.get_node("CaptionBar").get_global_rect()
    if not bar_rect.encloses(caption_rect) or caption.get_visible_line_count() < caption.get_line_count():
     _fail("Caption clipped at %s %s page %d: %s / %s lines %d/%d" % [dimensions, language, page, caption_rect, bar_rect, caption.get_visible_line_count(), caption.get_line_count()]); return
  var safe := Rect2(20, 0, physical.x - 44, physical.y - 10)
  intro.call("_layout_briefing", logical, physical, safe)
  await process_frame
  for control in controls:
   var rect: Rect2 = control.get_global_rect()
   var px := Rect2(rect.position * scale, rect.size * scale)
   if not safe.grow(0.1).encloses(px):
    _fail("Touch target outside safe area at %s: %s / %s" % [dimensions, px, safe]); return
  print("PASS ", dimensions, " logical=", logical, " touch targets and three caption pages")
  intro.queue_free()
  await process_frame
 quit(0)

func _fail(message: String) -> void:
 push_error(message)
 quit(1)
