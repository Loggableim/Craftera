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
const SCENE_VICTORY := "res://scenes/victory.tscn"
const SCENE_GAME_OVER := "res://scenes/game_over.tscn"
## Preload so headless/smoke parse does not depend on class_name registration order.
const PresentationJuice := preload("res://scripts/presentation_juice.gd")

@export var flow_screen: String = ""


const AUTHORITY_FULL := "Scene flow only. Authority stays in the JavaScript host and kernel."
const AUTHORITY_COMPACT := "Authority: JS"


func _ready() -> void:
	# Prefer immersive fullscreen on handheld exports (export preset also sets immersive_mode).
	var win := get_window()
	if win:
		win.mode = Window.MODE_FULLSCREEN
	_apply_compact_authority_label()
	_apply_main_menu_brand_layout()
	_apply_crew_builder_layout()
	_wire_press_scale_buttons()
	_enter_screen_audio()
	if not get_viewport().size_changed.is_connected(_on_viewport_size_changed):
		get_viewport().size_changed.connect(_on_viewport_size_changed)


func _enter_screen_audio() -> void:
	## Slice A beds: menu hum / bunker factory. Boot force-unmutes (diagnose #8).
	var audio := get_node_or_null("/root/Last100Audio")
	if audio == null:
		return
	if flow_screen == "main_menu" and audio.has_method("enter_main_menu"):
		audio.call("enter_main_menu")
		_ensure_mute_toggle()
	elif flow_screen == "bunker_cutaway" and audio.has_method("enter_bunker"):
		audio.call("enter_bunker")


func _ensure_mute_toggle() -> void:
	## Minimal sanity mute on main menu Nav (Audio / Mute).
	var nav := get_node_or_null("Screen/Brand/Nav") as HBoxContainer
	if nav == null:
		return
	var existing := nav.get_node_or_null("MuteButton") as Button
	if existing:
		_refresh_mute_button(existing)
		return
	var button := Button.new()
	button.name = "MuteButton"
	button.custom_minimum_size = Vector2(100, 52)
	button.focus_mode = Control.FOCUS_NONE
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.tooltip_text = "Toggle Slice A audio mute. Boot always starts unmuted."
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
	button.text = "Mute" if not is_muted else "Audio"


func _wire_press_scale_buttons() -> void:
	# Quiet micro-motion on flow chrome / menu buttons (charcoal+gold UI only).
	for node_name in [
		"Screen/Brand/Nav/BackButton",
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
		attack.text = "Attack"


func _on_viewport_size_changed() -> void:
	_apply_compact_authority_label()
	_apply_main_menu_brand_layout()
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


func _apply_compact_authority_label() -> void:
	# Phone-landscape chrome keeps the honesty line short so the bottom bar fits.
	if flow_screen != "bunker_cutaway":
		return
	var authority := get_node_or_null("Bar/Authority") as Label
	if authority == null:
		return
	var profile := Last100ThemeTokens.layout_profile(get_viewport().get_visible_rect().size)
	if profile == "phone_landscape" or profile == "portrait_unsupported":
		authority.text = AUTHORITY_COMPACT
		authority.tooltip_text = AUTHORITY_FULL
	else:
		authority.text = AUTHORITY_FULL
		authority.tooltip_text = AUTHORITY_FULL


func _apply_main_menu_brand_layout() -> void:
	# Keep the brand logo hero-sized on tablet/desktop; tighten for phone landscape.
	if flow_screen != "main_menu":
		return
	var brand := get_node_or_null("Screen/Brand") as Control
	var logo := get_node_or_null("Screen/Brand/Logo") as TextureRect
	var wash := get_node_or_null("Screen/BottomWash") as Control
	var body := get_node_or_null("Screen/Brand/Body") as Label
	if brand == null or logo == null:
		return
	var profile := Last100ThemeTokens.layout_profile(get_viewport().get_visible_rect().size)
	if profile == "phone_landscape" or profile == "portrait_unsupported":
		brand.offset_left = 24.0
		brand.offset_right = -24.0
		brand.offset_top = -250.0
		brand.offset_bottom = -16.0
		logo.custom_minimum_size = Vector2(340, 74)
		if wash:
			wash.offset_top = -280.0
		if body:
			body.visible = false
	else:
		brand.offset_left = 40.0
		brand.offset_right = -40.0
		brand.offset_top = -320.0
		brand.offset_bottom = -24.0
		logo.custom_minimum_size = Vector2(560, 122)
		if wash:
			wash.offset_top = -360.0
		if body:
			body.visible = true


func go_next() -> void:
	var next_scene := ""
	if flow_screen == "main_menu":
		next_scene = SCENE_CREW_BUILDER
	elif flow_screen == "crew_builder":
		next_scene = SCENE_BUNKER_CUTAWAY
	elif flow_screen == "bunker_cutaway":
		next_scene = SCENE_ATTACK
	if next_scene == "":
		return
	_change(next_scene)


func open_intro() -> void:
	# Opens the hand-animated intro (The Sealing). Does not tick the world.
	_change(SCENE_INTRO)


func open_victory() -> void:
	# Presentation stub. Does not record a kernel win.
	_change(SCENE_VICTORY)


func open_game_over() -> void:
	# Presentation stub. Does not record a kernel loss.
	_change(SCENE_GAME_OVER)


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
