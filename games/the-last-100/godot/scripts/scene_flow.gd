extends CanvasLayer
## godot-presentation scene flow.
## go_next() and go_back() change packed scenes only.
## Authority stays in the JavaScript host and kernel.
## This does not create residents, spend creation points, or advance simulated time.
## Not a playable game.
##
## flow_screen: "main_menu", "crew_builder", or "bunker_cutaway".
## Order: main menu, crew builder, bunker cutaway, attack interstitial.

const SCENE_MAIN_MENU := "res://scenes/main_menu.tscn"
const SCENE_CREW_BUILDER := "res://scenes/crew_builder.tscn"
const SCENE_BUNKER_CUTAWAY := "res://scenes/bunker_cutaway.tscn"
const SCENE_INTRO := "res://scenes/intro.tscn"
const SCENE_ATTACK := "res://scenes/attack_interstitial.tscn"
## Preload so headless/smoke parse does not depend on class_name registration order.
const PresentationJuice := preload("res://scripts/presentation_juice.gd")

@export var flow_screen: String = ""
var _resume_enabled := false


func _ready() -> void:
	# Prefer immersive fullscreen on handheld exports (export preset also sets immersive_mode).
	var win := get_window()
	if win and (OS.has_feature("android") or OS.has_feature("mobile")):
		win.mode = Window.MODE_FULLSCREEN
	_apply_crew_builder_layout()
	_apply_offline_flow()
	if flow_screen == "main_menu":
		_refresh_main_menu(OS.has_feature("android"))
	_wire_press_scale_buttons()
	_enter_screen_audio()
	if not get_viewport().size_changed.is_connected(_on_viewport_size_changed):
		get_viewport().size_changed.connect(_on_viewport_size_changed)


func _enter_screen_audio() -> void:
	## Slice A beds: menu hum / bunker factory. Mute preference is persisted.
	var audio := get_node_or_null("/root/Last100Audio")
	if audio == null:
		return
	if flow_screen == "main_menu" and audio.has_method("enter_main_menu"):
		audio.call("enter_main_menu")
		_ensure_mute_toggle()
	elif flow_screen == "bunker_cutaway" and audio.has_method("enter_bunker"):
		audio.call("enter_bunker")


func _ensure_mute_toggle() -> void:
	var nav := get_node_or_null("Screen/Brand/Nav") as Container
	if nav == null:
		return
	var existing := nav.get_node_or_null("MuteButton") as Button
	if existing:
		_refresh_mute_button(existing)
		return
	var button := Button.new()
	button.name = "MuteButton"
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.tooltip_text = "Turn menu audio on or off."
	button.pressed.connect(_on_mute_pressed)
	nav.add_child(button)
	PresentationJuice.attach_press_scale(button)
	_refresh_mute_button(button)


func _on_mute_pressed() -> void:
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("toggle_mute"):
		audio.call("toggle_mute")
	var button := get_node_or_null("Screen/Brand/Nav/MuteButton") as Button
	_refresh_mute_button(button)


func _refresh_mute_button(button: Button) -> void:
	if button == null:
		return
	var audio := get_node_or_null("/root/Last100Audio")
	var is_muted: bool = audio != null and audio.has_method("is_muted") and bool(audio.call("is_muted"))
	button.text = "Unmute" if is_muted else "Mute"


func _wire_press_scale_buttons() -> void:
	# Quiet micro-motion on flow chrome / menu buttons (charcoal+gold UI only).
	for node_name in [
		"Screen/Brand/Nav/IntroButton",
		"Screen/Brand/Nav/NextButton",
		"Screen/Center/Panel/Outer/Nav/BackButton",
		"Screen/Center/Panel/Outer/Nav/NextButton",
		"Bar/BackButton",
		"Bar/NextButton",
		"Bar/AttackButton",
	]:
		var button := get_node_or_null(node_name) as BaseButton
		if button:
			button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
			PresentationJuice.attach_press_scale(button)
	# Bunker Attack is Bar/NextButton (text "Attack") — keep the literal label.
	var attack := get_node_or_null("Bar/NextButton") as Button
	if attack and flow_screen == "bunker_cutaway":
		attack.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		attack.text = "Defend bunker" if OS.has_feature("android") else "Attack"


func _on_viewport_size_changed() -> void:
	_apply_crew_builder_layout()


func _apply_crew_builder_layout() -> void:
	## Phone landscape: fit panel to viewport and keep Nav (Next — Bunker) pinned on-screen.
	## Bewohner + Accept live in BodyScroll; Nav stays a sibling so it cannot scroll away.
	if flow_screen != "crew_builder":
		return
	var panel := get_node_or_null("Screen/Center/Panel") as Control
	var nav := get_node_or_null("Screen/Center/Panel/Outer/Nav") as Control
	var scroll := get_node_or_null("Screen/Center/Panel/Outer/BodyScroll") as ScrollContainer
	if panel == null:
		return
	var size: Vector2 = get_viewport().get_visible_rect().size
	if size.x <= 0.0 or size.y <= 0.0:
		size = Vector2(1280.0, 720.0)
	var phone := (
		Last100ThemeTokens.layout_profile(size) == "phone_landscape"
		or OS.has_feature("mobile")
		or OS.has_feature("android")
	)
	if phone:
		# Leave headroom so CenterContainer cannot clip Nav off the bottom edge.
		panel.custom_minimum_size = Vector2(minf(760.0, size.x - 32.0), maxf(360.0, size.y - 88.0))
		if scroll:
			scroll.custom_minimum_size = Vector2(0, 160)
		if nav:
			nav.custom_minimum_size = Vector2(0, 64)
			nav.visible = true
			nav.z_index = maxi(nav.z_index, 4)
			for child in nav.get_children():
				if child is BaseButton:
					(child as BaseButton).visible = true
					(child as BaseButton).custom_minimum_size = Vector2(48, 64)
	else:
		panel.custom_minimum_size = Vector2(600.0, 480.0)
		if scroll:
			scroll.custom_minimum_size = Vector2(0, 220)
		if nav:
			nav.custom_minimum_size = Vector2.ZERO


func _apply_offline_flow() -> void:
	if not OS.has_feature("android"):
		return
	match flow_screen:
		"crew_builder":
			var column := $Screen/Center/Panel/Outer/BodyScroll/Column
			column.get_node("Note").text = "Choose a leader and recruit at least four survivors with 100 creation points."
			column.get_node("AcceptCrewButton").hide()


func go_next() -> void:
	var next_scene := ""
	if flow_screen == "main_menu":
		next_scene = _main_menu_next_path(OS.has_feature("android"))
	elif flow_screen == "crew_builder":
		if OS.has_feature("android"):
			var crew := get_node_or_null("CrewAcceptStub")
			if crew == null or not crew.has_method("commit_offline_founding") or not bool(crew.call("commit_offline_founding")):
				return
		next_scene = SCENE_BUNKER_CUTAWAY
	elif flow_screen == "bunker_cutaway":
		next_scene = SCENE_ATTACK
	if next_scene == "":
		return
	_change(next_scene)


func _main_menu_next_path(is_android: bool) -> String:
	return SCENE_BUNKER_CUTAWAY if is_android and _has_founded_bunker(_read_menu_save()) else SCENE_CREW_BUILDER


func _read_menu_save() -> Dictionary:
	# Read only: showing the continuation does not load or migrate the run.
	if not FileAccess.file_exists(Last100RunState.SAVE_PATH):
		return {}
	var file := FileAccess.open(Last100RunState.SAVE_PATH, FileAccess.READ)
	if file == null:
		return {}
	var saved: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	return saved if saved is Dictionary else {}


func _has_founded_bunker(saved: Dictionary) -> bool:
	var flags: Variant = saved.get("flags", {})
	if not flags is Dictionary:
		return false
	if flags.has(Last100RunState.FOUNDING_POLICY_FLAG):
		var policy: Variant = flags[Last100RunState.FOUNDING_POLICY_FLAG]
		return policy is Dictionary and policy.get("status") == "committed"
	# Legacy runs have no policy marker: require a real crew and independent
	# evidence that play reached the bunker, never merely a saved draft.
	var roster: Variant = saved.get("crewRoster", saved.get("crew_roster", []))
	if not roster is Array or roster.size() < Last100RunState.FOUNDING_MIN_SIZE:
		return false
	var day: Variant = saved.get("day", 1)
	var rooms: Variant = saved.get("builtRoomIds", saved.get("built_room_ids", []))
	return ((day is int or day is float) and day > 1) \
		or (rooms is Array and not rooms.is_empty()) \
		or flags.get("flag.raid-fought") == true or flags.get("flag.raid-skipped") == true


func _refresh_main_menu(is_android: bool) -> void:
	if flow_screen != "main_menu":
		return
	var saved := _read_menu_save() if is_android else {}
	_resume_enabled = is_android and _has_founded_bunker(saved)
	var saved_day: Variant = saved.get("day")
	var day_label := get_node("Screen/Brand/Kicker") as Label
	var has_day: bool = (saved_day is int and saved_day >= 1) \
		or (saved_day is float and saved_day >= 1.0 and saved_day < 9223372036854775808.0 and saved_day == floorf(saved_day))
	day_label.visible = _resume_enabled and has_day
	day_label.text = "DAY %d" % int(saved_day) if day_label.visible else ""
	var nav := get_node("Screen/Brand/Nav") as Container
	var start := nav.get_node("NextButton") as Button
	start.text = "Continue bunker" if _resume_enabled else "Start · Choose crew"
	start.tooltip_text = "Return to your bunker." if _resume_enabled else "Choose the people who will build your bunker."
	var edit := nav.get_node_or_null("EditCrewButton") as Button
	if _resume_enabled and edit == null:
		edit = Button.new()
		edit.name = "EditCrewButton"
		edit.text = "Edit crew"
		edit.tooltip_text = "Change your founding crew."
		edit.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		edit.pressed.connect(open_crew_editor)
		nav.add_child(edit)
		nav.move_child(edit, 2)
		PresentationJuice.attach_press_scale(edit)
	if edit:
		edit.visible = _resume_enabled
	var silhouette := get_node_or_null("Screen/BunkerSilhouette")
	if silhouette and silhouette.has_method("_schedule_menu_layout"):
		silhouette.call("_schedule_menu_layout")


func open_crew_editor() -> void:
	_change(SCENE_CREW_BUILDER)


func open_intro() -> void:
	# Preserve the menu context only for this scene transition; no save is changed.
	get_tree().root.set_meta("last100_story_return_menu", OS.has_feature("android") and _resume_enabled)
	_change(SCENE_INTRO)


func go_back() -> void:
	var next_scene := ""
	if flow_screen == "crew_builder":
		next_scene = SCENE_MAIN_MENU
	elif flow_screen == "bunker_cutaway":
		next_scene = SCENE_CREW_BUILDER
	if next_scene == "":
		return
	_change(next_scene)


func _change(next_scene: String) -> void:
	var audio := get_node_or_null("/root/Last100Audio")
	if audio:
		## Confirm for forward flow; click for back / other chrome.
		if next_scene == SCENE_CREW_BUILDER or next_scene == SCENE_BUNKER_CUTAWAY or next_scene == SCENE_ATTACK:
			if audio.has_method("ui_confirm"):
				audio.call("ui_confirm")
			elif audio.has_method("play"):
				audio.call("play", "ui.confirm")
		elif audio.has_method("ui_click"):
			audio.call("ui_click")
	var tree := get_tree()
	if tree == null:
		return
	# Soft fade via Cashew Universal Transition (autoload). Idle veil ignores mouse.
	var transition := get_node_or_null("/root/Last100Transition")
	if transition and transition.has_method("change_to"):
		transition.call("change_to", next_scene)
		return
	tree.change_scene_to_file(next_scene)
