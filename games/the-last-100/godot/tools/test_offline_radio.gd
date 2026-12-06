extends SceneTree

var choices: Array[String] = []
var close_count := 0

func _initialize() -> void:
 call_deferred("run")

func run() -> void:
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use an isolated profile"); return
 Last100RunState.ensure_loaded()
 var before := JSON.stringify({"materials": Last100RunState.materials, "chips": Last100RunState.survival_chips, "flags": Last100RunState.flags, "day": Last100RunState.day, "morale": Last100RunState.morale})
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 root.size = Vector2i(800,360)
 var radio := (load("res://scenes/offline_radio.tscn") as PackedScene).instantiate()
 if not radio is CanvasLayer:
  fail("Radio root must be a CanvasLayer"); return
 root.add_child(radio)
 radio.choice_requested.connect(func(id: String): choices.append(id))
 radio.closed.connect(func(): close_count += 1)
 var state := {"phase":"call", "blocker":"", "power":0, "water":3, "food":0, "callChoice":"", "dealChoice":"", "dueDay":5, "deliveredDay":0}
 radio.open(state)
 await process_frame
 await process_frame
 var back := radio.find_child("BackButton", true, false) as Button
 var scroll := radio.find_child("ContentScroll", true, false) as ScrollContainer
 var open_call := radio.find_child("ChoiceOpenCall", true, false) as Button
 var quiet := radio.find_child("ChoiceQuietCall", true, false) as Button
 var trade := radio.find_child("ChoiceTrade", true, false) as Button
 var decline := radio.find_child("ChoiceDecline", true, false) as Button
 var status := radio.find_child("Status", true, false) as Label
 var message := radio.find_child("Message", true, false) as Label
 var receipt := radio.find_child("DeliveryReceipt", true, false) as Control
 var receipt_day := radio.find_child("ReceiptDayValue", true, false) as Label
 var console := radio.find_child("RadioConsole", true, false) as Control
 var console_status := radio.find_child("RadioConsoleStatus", true, false) as Label
 if console == null or not console.is_visible_in_tree():
  fail("A visible radio console must accompany the conversation."); return
 var art_path := "res://assets/ui/generated/radio/field-radio.png"
 if ResourceLoader.exists(art_path) or (OS.has_feature("editor") and FileAccess.file_exists(art_path)):
  var handset := console.find_child("RadioHandset", true, false) as TextureRect
  if handset == null or handset.texture == null or handset.texture.get_width() < 512:
   fail("The optional radio illustration must be used when available."); return
 if not back or not scroll or not open_call or not quiet or not trade or not decline:
  fail("Missing required action or scroll control"); return
 if not open_call.disabled or not quiet.disabled:
  fail("Both calls require power"); return
 if console_status.text != "NO POWER":
  fail("Console must not claim readiness without power"); return
 if not open_call.text.contains("2 power") or not open_call.text.contains("2 morale") or not quiet.text.contains("1 power"):
  fail("Call prices and morale must be visible"); return
 state.power = 1
 radio.apply_state(state)
 if not open_call.disabled or quiet.disabled:
  fail("One power only allows quiet call"); return
 state.power = 2
 radio.apply_state(state)
 if open_call.disabled or quiet.disabled:
  fail("Two power must allow both calls"); return
 for blocker in ["too-early", "fire", "host", "busy"]:
  state.blocker = blocker
  radio.apply_state(state)
  if not open_call.disabled or not quiet.disabled or back.disabled:
   fail("Blocker must disable calls while permitting return: " + blocker); return
 state.blocker = ""
 radio.apply_state(state)
 open_call.pressed.emit()
 if not open_call.disabled or not quiet.disabled:
  fail("A pending choice must disable further choices"); return
 if console_status.text != "BUSY":
  fail("Console must show pending choice"); return
 radio.apply_state(state)
 quiet.pressed.emit()
 state.phase = "deal"
 state.water = 3
 radio.apply_state(state)
 if not trade.disabled or decline.disabled:
  fail("Trade requires four water, declining stays available"); return
 if not trade.text.contains("4 water") or not trade.text.contains("4 food") or not message.text.contains("next confirmed day"):
  fail("Trade must show cost, amount and confirmed-day delivery"); return
 state.water = 4
 radio.apply_state(state)
 if trade.disabled or decline.disabled:
  fail("Four water permits the trade"); return
 trade.pressed.emit()
 if not trade.disabled or not decline.disabled:
  fail("A pending trade must disable further choices"); return
 radio.apply_state(state)
 decline.pressed.emit()
 if choices != ["open-call", "quiet-call", "trade", "decline"]:
  fail("Choice signals must carry exact IDs: %s" % [choices]); return
 for blocker in ["too-early", "fire", "host", "busy"]:
  state.blocker = blocker
  radio.apply_state(state)
  if not trade.disabled or not decline.disabled or back.disabled:
   fail("Blocker must disable trade choices and leave return: " + blocker); return
 state.blocker = ""
 for phase in ["waiting", "delivered", "closed"]:
  state.phase = phase
  state.deliveredDay = 7
  radio.apply_state(state)
  if phase == "waiting" and (not message.text.contains("5") or not status.text.contains("PENDING")):
   fail("Waiting phase must show due day"); return
  if phase == "delivered" and (not receipt.is_visible_in_tree() or receipt_day.text != "7" or not status.text.contains("RECEIVED")):
   fail("Delivered phase must show delivery day"); return
  if phase in ["waiting", "delivered"]:
   state.blocker = "fire"
   radio.apply_state(state)
   if not status.text.contains("PENDING" if phase == "waiting" else "RECEIVED"):
    fail("Fire blocker must not hide delivery state: " + phase); return
   if console_status.text != ("WAITING" if phase == "waiting" else "RECEIVED"):
    fail("Console must retain delivery state during fire: " + phase); return
   state.blocker = ""
  if (open_call.visible and not open_call.disabled) or (quiet.visible and not quiet.disabled) or (trade.visible and not trade.disabled) or (decline.visible and not decline.disabled):
   fail("Non-choice phase has an enabled choice: " + phase); return
 for dimensions in [Vector2i(800,360), Vector2i(960,540)]:
  root.size = dimensions
  for phase in ["call", "deal"]:
   state.phase = phase
   radio.apply_state(state)
   await process_frame
   await process_frame
   var vp := root.get_visible_rect()
   var factor := float(dimensions.y) / vp.size.y
   if not vp.grow(0.1).encloses(console.get_global_rect()) or console.get_global_rect().intersects(scroll.get_global_rect()):
    fail("Console must be visible beside, not over, the conversation: %s" % dimensions); return
   for hardware_name in ["RadioHandset", "RadioIndicator", "RadioConsoleStatus"]:
    var hardware := radio.find_child(hardware_name, true, false) as Control
    if hardware == null or not console.get_global_rect().grow(0.1).encloses(hardware.get_global_rect()):
     fail("Radio hardware outside console: %s" % hardware_name); return
   if not scroll.get_global_rect().grow(0.1).encloses(status.get_global_rect()) or not scroll.get_global_rect().grow(0.1).encloses(message.get_global_rect()):
    fail("Initial conversation must be fully visible: %s %s" % [dimensions, phase]); return
   var back_rect := back.get_global_rect()
   if not vp.grow(0.1).encloses(back_rect) or minf(back_rect.size.x, back_rect.size.y) * factor < 47.9:
    fail("Return target clipped or smaller than 48px: %s" % dimensions); return
   var rects: Array[Rect2] = [back_rect]
   for button in ([open_call, quiet] if phase == "call" else [trade, decline]):
    var rect: Rect2 = button.get_global_rect()
    if not vp.grow(0.1).encloses(rect) or minf(rect.size.x, rect.size.y) * factor < 47.9 or button.get_theme_font_size("font_size") * factor < 12.9:
     fail("Choice unreachable, smaller than 48px, or text below 13px: %s %s" % [dimensions, button.name]); return
    var width: float = button.get_theme_font("font").get_string_size(button.text, HORIZONTAL_ALIGNMENT_LEFT, -1, button.get_theme_font_size("font_size")).x
    if width + button.get_theme_stylebox("normal").get_minimum_size().x > rect.size.x + 0.1:
     fail("Choice text clipped: %s %s" % [dimensions, button.name]); return
    for other in rects:
     if rect.intersects(other):
      fail("Radio actions overlap: %s" % dimensions); return
    rects.append(rect)
  print("PASS ", dimensions, " scroll and 48px choices")
  for phase in ["waiting", "delivered"]:
   state.phase = phase
   state.blocker = "fire"
   radio.apply_state(state)
   await process_frame
   await process_frame
   var evidence: Control = message if phase == "waiting" else receipt
   if not scroll.get_global_rect().grow(0.1).encloses(status.get_global_rect()) or not scroll.get_global_rect().grow(0.1).encloses(evidence.get_global_rect()):
    fail("Delivery evidence must remain fully visible beside console: %s %s" % [dimensions, phase]); return
   state.blocker = ""
 state.phase = "waiting"
 radio.apply_state(state, "Long message. ".repeat(250))
 await process_frame
 await process_frame
 var bar := scroll.get_v_scroll_bar()
 if bar.max_value <= bar.page:
  fail("Long transcript must be scrollable"); return
 scroll.scroll_vertical = int(bar.max_value)
 await process_frame
 if scroll.scroll_vertical <= 0:
  fail("Long transcript must scroll to later content"); return
 radio.close()
 if close_count != 1:
  fail("close() must emit closed exactly once"); return
 var after := JSON.stringify({"materials": Last100RunState.materials, "chips": Last100RunState.survival_chips, "flags": Last100RunState.flags, "day": Last100RunState.day, "morale": Last100RunState.morale})
 if before != after:
  fail("Radio view must not mutate RunState"); return
 print("PASS phases, blockers, resource gates, signals and state isolation")
 quit(0)

func fail(message: String) -> void:
 push_error(message)
 quit(1)
