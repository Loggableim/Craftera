extends SceneTree

func _initialize() -> void:
 call_deferred("run")

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func press(button: Button) -> void:
 if button == null or not button.is_visible_in_tree() or button.disabled:
  fail("UI button not available"); return
 button.pressed.emit()
 await process_frame

func run() -> void:
 if not OS.has_feature("android"):
  fail("Android feature required"); return
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 root.size = Vector2i(960,540)
 root.content_scale_size = Vector2i(1280,720)
 root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
 var cold := "--cold" in OS.get_cmdline_user_args()
 var decline := "--open-decline" in OS.get_cmdline_user_args()
 if not cold:
  if FileAccess.file_exists(Last100RunState.SAVE_PATH):
   fail("Use fresh isolated profile"); return
  Last100RunState.reset()
  Last100RunState.set_crew_roster([{"id":"ash","displayName":"Ash"},{"id":"mira","displayName":"Mira"},{"id":"holt","displayName":"Holt"},{"id":"rook","displayName":"Rook"}], false)
  Last100RunState.day = 3
  Last100RunState.ensure_survival_chips()
  Last100RunState.survival_chips.merge({"food":20,"water":20,"air":20,"power":40}, true)
  Last100RunState.survival_chips_seeded = true
  if not Last100RunState.save():
   fail("Cannot save day-3 test fixture"); return
 var bunker: Node
 if cold:
  if not FileAccess.file_exists(Last100RunState.SAVE_PATH):
   fail("Cold process needs the saved day 5"); return
  var transition := root.get_node_or_null("Last100Transition")
  if transition: root.remove_child(transition)
  var menu = load("res://scenes/main_menu.tscn").instantiate()
  root.add_child(menu)
  current_scene = menu
  for i in 3: await process_frame
  var next := menu.find_child("NextButton", true, false) as Button
  if next == null or next.text != "Continue bunker":
   fail("Cold main menu must offer Continue bunker"); return
  await press(next)
  for i in 8: await process_frame
  bunker = current_scene
  if bunker == null or bunker.scene_file_path != "res://scenes/bunker_cutaway.tscn" or Last100RunState.day != 5:
   fail("Continue must load the saved day-5 bunker"); return
 else:
  bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
  root.add_child(bunker)
  for i in 8: await process_frame
 var demo = bunker.get_node("ScavengeDemo")
 var hud = bunker.get_node("HUD")
 var speed := hud.find_child("SpeedButton", true, false) as Button
 if speed == null or speed.text != "Next day" or speed.disabled:
  fail("Android next-day button not available"); return
 if not cold:
  await press(speed)
  var day4 := Last100RunState.offline_radio_state()
  if Last100RunState.day != 4 or day4.phase != "call" or day4.food != 16 or day4.water != 16 or day4.power != 38:
   fail("Next day must reach day 4 from fixture: %s" % day4); return
 await press(demo.find_child("MoreActionsButton", true, false) as Button)
 var radio := demo.find_child("RadioButton", true, false) as Button
 (demo.get("_extra_scroll") as ScrollContainer).ensure_control_visible(radio)
 await process_frame
 var crew := bunker.get_node(Last100BunkerInhabitants.STRIP_NAME) as CanvasLayer
 var network := bunker.get_node("NetworkOverlay/OverlayToggles") as CanvasLayer
 # Explicit hidden-network fixture: reopening radio must preserve it.
 network.hide()
 var hud_before: bool = hud.visible
 var crew_before: bool = crew.visible
 var network_before: bool = network.visible
 var save_before_open := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
 await press(radio)
 var view: Node = bunker.get_node("OfflineRadio")
 if not (view.find_child("Screen", true, false) as Control).visible:
  fail("Radio button did not open the view"); return
 if hud.visible or crew.visible or network.visible:
  fail("Radio must hide previously visible bunker overlays"); return
 if cold:
  var before := save_before_open
  var state := Last100RunState.offline_radio_state()
  var receipt := view.find_child("DeliveryReceipt", true, false) as Control
  if decline:
   var status := view.get("_status") as Label
   var message := view.get("_message") as Label
   if state.phase != "closed" or state.callChoice != "open-call" or state.dealChoice != "decline" or state.food != 12 or state.water != 12 or state.power != 34 or receipt.visible or status.text != "CHANNEL CLOSED" or not message.text.contains("Trade declined. No water was spent."):
    fail("Cold continue must show persisted open call and decline without delivery: %s" % state); return
   for name in ["ChoiceOpenCall", "ChoiceQuietCall", "ChoiceTrade", "ChoiceDecline"]:
    if (view.find_child(name, true, false) as Button).visible:
     fail("Closed channel must not offer another choice"); return
  else:
   if state.phase != "delivered" or state.callChoice != "quiet-call" or state.dealChoice != "trade" or state.deliveredDay != 5 or state.food != 16 or state.water != 8 or not receipt.visible:
    fail("Cold continue must show the saved quiet trade delivery: %s" % state); return
   for pair in [["ReceiptDayValue","5"],["ReceiptReceivedValue","+4 food"],["ReceiptPaymentValue","−4 water"],["ReceiptContactValue","Quiet call"]]:
    if (view.find_child(pair[0], true, false) as Label).text != pair[1]:
     fail("Wrong saved receipt value %s" % pair); return
  if FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != before:
   fail("Reopening receipt changed save"); return
  print("PASS COLD day 5 ", "open call / decline" if decline else "quiet trade receipt", ", no repeat/save mutation")
 else:
  var morale_before := Last100RunState.morale
  await press(view.find_child("ChoiceOpenCall" if decline else "ChoiceQuietCall", true, false) as Button)
  var contact := Last100RunState.offline_radio_state()
  var expected_power := 36 if decline else 37
  var expected_morale := minf(100.0, morale_before + 2.0) if decline else morale_before
  if contact.phase != "deal" or contact.power != expected_power or contact.callChoice != ("open-call" if decline else "quiet-call") or Last100RunState.morale != expected_morale:
   fail("Contact cost or morale incorrect: %s morale=%s" % [contact, Last100RunState.morale]); return
  await press(view.find_child("ChoiceDecline" if decline else "ChoiceTrade", true, false) as Button)
  var waiting := Last100RunState.offline_radio_state()
  if decline:
   if waiting.phase != "closed" or waiting.dealChoice != "decline" or waiting.water != 16 or waiting.food != 16:
    fail("Declining must not charge water or grant food: %s" % waiting); return
  elif waiting.phase != "waiting" or waiting.water != 12 or waiting.food != 16 or waiting.dueDay != 5:
   fail("Trade must cost four water and promise day 5: %s" % waiting); return
  await press(view.find_child("BackButton", true, false) as Button)
  if hud.visible != hud_before or crew.visible != crew_before or network.visible != network_before or root.gui_get_focus_owner() != radio:
   fail("Radio back failed overlay/focus restore: hud=%s/%s crew=%s/%s network=%s/%s focus=%s" % [hud.visible,hud_before,crew.visible,crew_before,network.visible,network_before,root.gui_get_focus_owner()]); return
  print("PASS Android back restored HUD=%s, crew=%s, networks=%s and radio focus" % [hud_before, crew_before, network_before])
  await press(speed)
  var delivered := Last100RunState.offline_radio_state()
  if decline:
   var report: Dictionary = Last100RunState.ventilation_state().get("lastDay", {})
   if Last100RunState.day != 5 or delivered.phase != "closed" or delivered.food != 12 or delivered.water != 12 or delivered.power != 34 or not report.get("radioDelivery", {}).is_empty():
    fail("Day 5 after decline must have no delivery or trade cost: %s / %s" % [delivered,report]); return
   print("PASS open call: −2 power +2 morale; decline 0 water; day 5 food 12 water 12, no delivery")
  else:
   if Last100RunState.day != 5 or delivered.phase != "delivered" or delivered.deliveredDay != 5 or delivered.food != 16 or delivered.water != 8:
    fail("Day 5 must deliver before consumption: %s" % delivered); return
   print("PASS fixture day 3 → Next day → quiet call → trade → Next day 5: food 16, water 8")
 bunker.queue_free()
 await process_frame
 quit(0)
