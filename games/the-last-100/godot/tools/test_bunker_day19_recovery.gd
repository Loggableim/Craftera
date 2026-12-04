extends SceneTree

func _initialize() -> void:
 call_deferred("run")

func fail(message: String) -> void:
 push_error(message)
 quit(1)

func run() -> void:
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):
  fail("Use a fresh isolated user profile"); return
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 root.size = Vector2i(2392, 1080)
 Last100RunState.reset()
 Last100RunState.ensure_survival_chips()
 Last100RunState.ensure_room_devices()
 var crew: Array = []
 for i in range(5):
  crew.append({"id":"p%d" % i, "displayName":"Crew%d" % i, "archetype":"generalist"})
 Last100RunState.set_crew_roster(crew, false)
 if not Last100RunState.set_ventilation_operator("p0") or not Last100RunState.set_water_treatment_operator("p1"):
  fail("Could not assign real air and water shifts"); return
 Last100RunState.day = 18
 Last100RunState.survival_chips_seeded = true
 Last100RunState.survival_chips.food = 28
 Last100RunState.survival_chips.water = 34
 Last100RunState.survival_chips.air = 42
 Last100RunState.survival_chips.power = 8
 Last100RunState.room_devices.devices["device.vent-heater"].maintenance = 64
 Last100RunState.room_devices.devices["device.water-pumps"].maintenance = 68
 Last100RunState.room_devices.devices["device.generator"].maintenance = 76
 Last100RunState.set_materials({"spare-parts": 2})
 var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
 bunker._offline_shortage_projection = true
 root.add_child(bunker)
 var actions = bunker.get_node("ScavengeDemo")
 actions._offline_workshop = true
 actions._layout_column()
 var report = bunker.get_node("HostReportStub")
 report._using_sidecar = false
 var rig = bunker.get_node("CameraRig")
 rig.rotation_degrees = Vector3(-4, 5, 0)
 rig.position.y = 7.5
 rig.get_node("Camera3D").size = 19.5
 rig._pan_target = rig.position
 rig._zoom_target = 19.5
 Last100BunkerInhabitants._render_crew(bunker, crew, {}, true)
 for i in range(6): await process_frame
 actions._more_actions_open = true
 actions._layout_column()
 Last100BunkerInhabitants._render_crew(bunker, crew, {}, true)
 for i in range(3): await process_frame
 report._advance_android_presentation_day()
 for i in range(2): await process_frame
 var chips: Dictionary = Last100RunState.get_survival_chips()
 if Last100RunState.day != 19 or int(chips.food) != 23 or int(chips.water) != 37 or int(chips.air) != 45 or int(chips.power) != 1:
  fail("Day 18→19 stock mismatch: %s day=%d" % [chips, Last100RunState.day]); return
 # The headless desktop bridge populates a host-only snapshot; Android has none.
 actions._desktop_device_snapshot = {}
 actions._refresh_goal_label()
 if not actions.goal_label.text.contains("Power Balance"):
  fail("Fuel 0 must lead to Power Balance: " + actions.goal_label.text); return
 var canvas = bunker.get_node("HUD/Root")
 var toast: Label
 for child in canvas.get_children():
  if child is Label and child.text.contains("food -5"):
   toast = child
 if toast == null or not toast.text.contains("water +3") or not toast.text.contains("air +3") or not toast.text.contains("power -7"):
  fail("Confirmed day must show actual delta toast"); return
 var crew_panel = bunker.get_node_or_null("InhabitantStrip/InhabitantPanel") as Control
 if crew_panel == null or not crew_panel.is_visible_in_tree():
  fail("Mobile crew panel must be visible"); return
 if crew_panel.get_global_rect().intersects(toast.get_global_rect()):
  fail("Day toast intersects visible crew panel"); return
 print("CHECK day=19 stock=", chips, " toast=", toast.text, " rect=", toast.get_global_rect(), " fuel0=", actions.goal_label.text)
 # Desktop headless uses the desktop prefix; exercise the Android label with the same persisted receipt.
 toast.queue_free()
 await process_frame
 var receipt: Dictionary = Last100RunState.ventilation_state().lastDay
 Last100PresentationJuice.spawn_chip_delta_floats(bunker.get_node("HUD"), receipt.deltas, true)
 toast = null
 for child in canvas.get_children():
  if child is Label and child.text.begins_with("Change:"):
   toast = child
 if toast == null or not toast.text.contains("food -5") or crew_panel.get_global_rect().intersects(toast.get_global_rect()):
  fail("Android Change toast must show actual receipt outside crew panel"); return
 await create_timer(0.20).timeout
 if not is_instance_valid(toast) or toast.modulate.a < 0.8:
  fail("Android Change toast must become visible"); return
 print("CHECK android receipt toast=", toast.text, " rect=", toast.get_global_rect(), " alpha=", toast.modulate.a)
 Last100RunState.set_materials({"spare-parts": 2, "fuel": 1})
 actions._refresh_goal_label()
 if not actions.goal_label.text.contains("Run the generator"):
  fail("Fuel 1 must lead to generator: " + actions.goal_label.text); return
 var view = bunker._attach_generator_view()
 var before: Transform3D = rig.global_transform
 var zoom: float = rig.get_node("Camera3D").size
 actions.generator_requested.emit()
 for i in range(3): await process_frame
 if not view._run_button.is_visible_in_tree() or view._run_button.disabled:
  fail("Generator dialog must offer a run with fuel"); return
 if rig.global_transform != before or rig.get_node("Camera3D").size != zoom:
  fail("Opening generator unexpectedly moved camera"); return
 view._run_button.pressed.emit()
 for i in range(4): await process_frame
 if int(Last100RunState.get_survival_chips().power) != 25 or Last100RunState.material_amount("fuel") != 0 or not view._result.text.contains("+24 power"):
  fail("Generator action must confirm +24 power and consume one fuel"); return
 view._back.pressed.emit()
 await process_frame
 if rig.global_transform != before or rig.get_node("Camera3D").size != zoom:
  fail("Returning from generator unexpectedly moved camera"); return
 print("PASS day18→19 actual stocks/deltas, fuel guidance, generator receipt and camera")
 quit(0)
