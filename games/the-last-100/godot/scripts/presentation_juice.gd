class_name Last100PresentationJuice
extends RefCounted
## Presentation-only reward / HUD / mini-game juice for the Slice A early loop.
## Charcoal + gold flashes. No kernel writes. Does not own daily-goals logic.


const GOLD := Last100ThemeTokens.GOLD
const GOLD_TEXT := Last100ThemeTokens.GOLD_TEXT
const CHARCOAL := Last100ThemeTokens.CHARCOAL
const FLASH_OK := Last100ThemeTokens.FEEDBACK_FLASH_OK
const FLASH_BAD := Last100ThemeTokens.FEEDBACK_FLASH_BAD
const FLASH_HAZARD := Last100ThemeTokens.FEEDBACK_FLASH_HAZARD
const SUGGEST_GLOW := Last100ThemeTokens.FEEDBACK_SUGGEST_GLOW
const SUGGEST := Last100ThemeTokens.FEEDBACK_SUGGEST
const DIM := Last100ThemeTokens.FEEDBACK_DIM
const FLASH_PEAK := Last100ThemeTokens.FEEDBACK_FLASH_PEAK_MS
const FLASH_FADE := Last100ThemeTokens.FEEDBACK_FLASH_FADE_MS


static func attach_press_scale(button: BaseButton, press_scale: float = 0.94) -> void:
	if button == null:
		return
	if button.get_meta("last100_press_scale_wired", false):
		return
	button.set_meta("last100_press_scale_wired", true)
	button.set_meta("last100_press_base_scale", button.scale)
	button.pivot_offset = button.size * 0.5
	if not button.resized.is_connected(_on_press_scale_resized.bind(button)):
		button.resized.connect(_on_press_scale_resized.bind(button))
	if not button.button_down.is_connected(_on_press_down.bind(button, press_scale)):
		button.button_down.connect(_on_press_down.bind(button, press_scale))
	if not button.button_up.is_connected(_on_press_up.bind(button)):
		button.button_up.connect(_on_press_up.bind(button))


static func _on_press_scale_resized(button: BaseButton) -> void:
	if button:
		button.pivot_offset = button.size * 0.5


static func _on_press_down(button: BaseButton, press_scale: float) -> void:
	if button == null:
		return
	button.pivot_offset = button.size * 0.5
	_audio_ui_click()
	var tween: Tween = button.create_tween()
	tween.tween_property(button, "scale", Vector2(press_scale, press_scale), 0.06).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)


static func _on_press_up(button: BaseButton) -> void:
	if button == null:
		return
	var base: Vector2 = button.get_meta("last100_press_base_scale", Vector2.ONE)
	var tween: Tween = button.create_tween()
	tween.tween_property(button, "scale", base, 0.1).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


const PARTICLE_OK := "res://assets/effects/spark_05.png"
const PARTICLE_SMOKE := "res://assets/effects/smoke_07.png"
const PARTICLE_FLASH := "res://assets/effects/flash04.png"
const PARTICLE_HIT := "res://assets/effects/cs5475/hit-spark-24.png"
const PARTICLE_GOLD := "res://assets/effects/cs5475/explosion-gold-48.png"
const HUD_ICON_SCRAP := "res://assets/ui/icons/icon_scrap.png"
const LOOT_ICON_CANDIDATES := [
	"res://assets/ui/loot-icons/sack.png",
	"res://assets/ui/loot-icons/white_star.png",
	"res://assets/ui/loot-icons/iron_ingot.png",
	"res://assets/ui/loot-icons/copper_ingot.png",
	"res://assets/ui/loot-icons/white_gear.png",
	"res://assets/ui/loot-icons/black_wrench.png",
	"res://assets/ui/loot-icons/white_wrench.png",
	"res://assets/ui/loot-icons/apple.png",
	"res://assets/ui/loot-icons/herb.png",
	"res://assets/ui/loot-icons/bucket.png",
	"res://assets/ui/hud-icons/icon_scrap.png",
	HUD_ICON_SCRAP,
]


static func play_reward_sting(host: Node, reward_label: CanvasItem = null, result: Dictionary = {}) -> void:
	if host == null:
		return
	_audio_reward()
	var mats_line: String = _mats_label(result)
	var streak: int = Last100PresentationGoals.streak()
	var target: CanvasItem = reward_label if reward_label != null else (host as CanvasItem)
	if target:
		_sting_modulate_and_scale(host, target)
	if mats_line != "":
		spawn_floating_label(host, mats_line, GOLD_TEXT)
		spawn_loot_burst(host, result)
	if streak > 1:
		spawn_floating_label(host, "Streak %s" % str(streak), GOLD, Vector2(0, 28))


## Tiny CC0 loot-icon / particle burst near mid-screen — presentation only.
static func spawn_loot_burst(host: Node, result: Dictionary = {}) -> void:
	if host == null:
		return
	var parent: Control = _canvas_host(host)
	if parent == null:
		return
	var textures: Array = _loot_burst_textures(result)
	if textures.is_empty():
		return
	var origin := Vector2(parent.size.x * 0.5, parent.size.y * 0.36)
	for i in range(5):
		var tex: Texture2D = textures[i % textures.size()] as Texture2D
		var spr := TextureRect.new()
		spr.texture = tex
		spr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		spr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		spr.custom_minimum_size = Vector2(28, 28)
		spr.size = Vector2(28, 28)
		spr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		spr.modulate = Color(1, 0.92, 0.55, 0.95)
		spr.z_index = 45
		spr.position = origin + Vector2(float(i - 2) * 10.0, float(i % 2) * -6.0)
		parent.add_child(spr)
		var drift := Vector2(float(i - 2) * 26.0, -48.0 - float(i) * 8.0)
		var tween: Tween = host.create_tween()
		tween.set_parallel(true)
		tween.tween_property(spr, "position", spr.position + drift, 0.55).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
		tween.tween_property(spr, "modulate:a", 0.0, 0.55).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN)
		tween.set_parallel(false)
		tween.tween_callback(spr.queue_free)


static func _loot_burst_textures(result: Dictionary) -> Array:
	var out: Array = []
	var prefer: PackedStringArray = PackedStringArray()
	var rewards_raw: Variant = result.get("rewards", [])
	if rewards_raw is Array:
		for reward_item in rewards_raw:
			if typeof(reward_item) != TYPE_DICTIONARY:
				continue
			var resource: String = str((reward_item as Dictionary).get("resource", (reward_item as Dictionary).get("label", "")))
			match resource:
				"food":
					prefer.append("res://assets/ui/loot-icons/bread.png")
					prefer.append("res://assets/ui/loot-icons/apple.png")
					prefer.append("res://assets/ui/loot-icons/herb.png")
					prefer.append("res://assets/ui/icons/icon_food.png")
				"spare-parts", "construction-material":
					prefer.append("res://assets/ui/loot-icons/iron_ingot.png")
					prefer.append("res://assets/ui/loot-icons/copper_ingot.png")
					prefer.append("res://assets/ui/loot-icons/black_wrench.png")
					prefer.append(HUD_ICON_SCRAP)
				"fuel":
					prefer.append("res://assets/ui/loot-icons/torch_lit.png")
					prefer.append("res://assets/effects/fire_01.png")
				"water":
					prefer.append("res://assets/ui/loot-icons/bucket.png")
					prefer.append("res://assets/ui/hud-icons/icon_water.png")
				"ammunition", "ammo":
					prefer.append("res://assets/ui/loot-icons/white_gear.png")
					prefer.append("res://assets/ui/loot-icons/white_cpu.png")
				_:
					prefer.append("res://assets/ui/loot-icons/sack.png")
	for path in prefer:
		_append_tex_if_exists(out, path)
	for path in LOOT_ICON_CANDIDATES:
		_append_tex_if_exists(out, path)
	_append_tex_if_exists(out, PARTICLE_OK)
	_append_tex_if_exists(out, PARTICLE_HIT)
	_append_tex_if_exists(out, PARTICLE_GOLD)
	_append_tex_if_exists(out, PARTICLE_FLASH)
	_append_tex_if_exists(out, PARTICLE_SMOKE)
	return out


static func _append_tex_if_exists(out: Array, path: String) -> void:
	if path.is_empty() or not ResourceLoader.exists(path):
		return
	var tex: Texture2D = load(path) as Texture2D
	if tex:
		out.append(tex)


static func _sting_modulate_and_scale(host: Node, target: CanvasItem) -> void:
	if target == null:
		return
	var tween: Tween = host.create_tween()
	tween.set_parallel(true)
	tween.tween_property(target, "modulate", Color(1.2, 1.08, 0.7, 1.0), 0.1).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	if target is Control:
		var control: Control = target as Control
		control.pivot_offset = control.size * 0.5
		tween.tween_property(control, "scale", Vector2(1.08, 1.08), 0.1).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tween.set_parallel(false)
	tween.tween_property(target, "modulate", Color(1, 1, 1, 1), 0.48).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	if target is Control:
		tween.parallel().tween_property(target as Control, "scale", Vector2.ONE, 0.42).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


static func spawn_floating_label(host: Node, text: String, color: Color = GOLD_TEXT, offset: Vector2 = Vector2.ZERO) -> void:
	if host == null or text.strip_edges() == "":
		return
	var parent: Control = _canvas_host(host)
	if parent == null:
		return
	var label := Label.new()
	label.text = text
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	label.add_theme_color_override("font_color", color)
	label.add_theme_font_size_override("font_size", 22)
	label.z_index = 40
	label.position = Vector2(parent.size.x * 0.5 - 40.0, parent.size.y * 0.28) + offset
	label.modulate = Color(1, 1, 1, 0)
	parent.add_child(label)
	var tween: Tween = host.create_tween()
	tween.set_parallel(true)
	tween.tween_property(label, "modulate:a", 1.0, 0.12)
	tween.tween_property(label, "position:y", label.position.y - 36.0, 0.85).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	tween.set_parallel(false)
	tween.tween_property(label, "modulate:a", 0.0, 0.28)
	tween.tween_callback(label.queue_free)


static func pulse_alert_strip(shell_or_hud: Node) -> void:
	if shell_or_hud == null:
		return
	var strip: Control = shell_or_hud.find_child("AlertStrip", true, false) as Control
	if strip == null:
		return
	var base: Color = strip.modulate
	var flash := Color(GOLD.r * 1.25, GOLD.g * 1.15, GOLD.b * 0.85, 1.0)
	var tween: Tween = strip.create_tween()
	tween.tween_property(strip, "modulate", flash, 0.1).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tween.tween_property(strip, "modulate", base, 0.45).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_property(strip, "modulate", flash, 0.1)
	tween.tween_property(strip, "modulate", base, 0.35)


## Soft cover→reveal via Last100Transition autoload (falls back to hard change).
static func change_scene(path: String) -> void:
	if path.strip_edges() == "":
		return
	var tree := Engine.get_main_loop() as SceneTree
	if tree == null:
		return
	var transition: Node = tree.root.get_node_or_null("Last100Transition") if tree.root else null
	if transition and transition.has_method("change_to"):
		transition.call("change_to", path)
		return
	tree.change_scene_to_file(path)


## Pop a panel in (Inventory / Expand / Incident).
static func play_panel_open(panel: Control) -> void:
	if panel == null:
		return
	panel.pivot_offset = panel.size * 0.5
	panel.scale = Vector2(0.92, 0.92)
	panel.modulate = Color(1, 1, 1, 0.0)
	var tween: Tween = panel.create_tween()
	tween.set_parallel(true)
	tween.tween_property(panel, "modulate:a", 1.0, 0.18).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tween.tween_property(panel, "scale", Vector2.ONE, 0.22).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	_audio_ui_click()


## Floating ± survival chip deltas near the bunker HUD (Advance / loot / expand / incident).
static func spawn_chip_delta_floats(shell_or_hud: Node, deltas: Dictionary) -> void:
	if shell_or_hud == null or deltas.is_empty():
		return
	var order: Array[String] = ["food", "water", "air", "power", "gold"]
	var chip_names: Array = []
	var parts: PackedStringArray = PackedStringArray()
	for key in order:
		if not deltas.has(key):
			continue
		var n: int = int(deltas[key])
		if n == 0:
			continue
		var signed: String = ("+%s" % str(n)) if n > 0 else str(n)
		parts.append("%s %s" % [key, signed])
		match key:
			"food":
				chip_names.append("Food")
			"water":
				chip_names.append("Water")
			"air":
				chip_names.append("Air")
			"power":
				chip_names.append("Power")
			"gold":
				chip_names.append("Gold")
	if parts.is_empty():
		return
	var canvas: Control = _canvas_host(shell_or_hud)
	var host: Node = canvas if canvas else shell_or_hud
	var color: Color = GOLD_TEXT
	## Prefer red-tint for net drain so Advance consume reads as loss.
	var net: int = 0
	for key in deltas.keys():
		net += int(deltas[key])
	if net < 0:
		color = FLASH_BAD
	spawn_floating_label(host, ", ".join(parts), color)
	pulse_hud_chips(shell_or_hud, chip_names)
	pulse_alert_strip(shell_or_hud)


## Gold pulse + scale bump on named HUD chip nodes (Food / Power / Gold…).
static func pulse_hud_chips(shell_or_hud: Node, chip_names: Array = []) -> void:
	if shell_or_hud == null:
		return
	var names: Array = chip_names if not chip_names.is_empty() else ["Food", "Power", "Gold"]
	for chip_name in names:
		var chip: Control = shell_or_hud.find_child(str(chip_name), true, false) as Control
		if chip == null:
			continue
		chip.pivot_offset = chip.size * 0.5
		var base_mod: Color = chip.modulate
		var tween: Tween = chip.create_tween()
		tween.set_parallel(true)
		tween.tween_property(chip, "modulate", Color(GOLD.r * 1.3, GOLD.g * 1.2, GOLD.b * 0.85, 1.0), 0.1)
		tween.tween_property(chip, "scale", Vector2(1.12, 1.12), 0.1).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		tween.set_parallel(false)
		tween.tween_property(chip, "modulate", base_mod, 0.4).set_trans(Tween.TRANS_SINE)
		tween.parallel().tween_property(chip, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_SINE)


## Bunker-entry after Attack Skip / Raid Hold: hazard toast + alert pulse.
static func play_bunker_return_attack(hud: Node, toast: String, scar_level: int = 0) -> void:
	if toast.strip_edges() == "" and scar_level <= 0:
		return
	var line: String = toast.strip_edges()
	if line == "" and scar_level > 0:
		line = "Bunker scar %s — ridge fight left marks." % str(scar_level)
	var canvas: Control = _canvas_host(hud)
	var tint: Color = FLASH_HAZARD if scar_level < 3 else FLASH_BAD
	if canvas:
		spawn_floating_label(canvas, line, tint)
	if hud:
		pulse_alert_strip(hud)
	var audio := Engine.get_main_loop()
	if audio is SceneTree:
		var tree := audio as SceneTree
		var bus := tree.root.get_node_or_null("Last100Audio")
		if bus and bus.has_method("play"):
			bus.call("play", "combat.hit" if scar_level >= 2 else "scavenge.hazard", -3.0)


## Bunker-entry payoff after Scavenge / loot mini-games: toast, burst, chip pulse.
## `mats` is the consumed session delta (do not rely on Last100RunState.last_mats_gained).
static func play_bunker_return_loot(hud: Node, mats: Dictionary) -> void:
	if mats.is_empty():
		return
	var rewards: Array = []
	var chip_names: Array = []
	var line_bits: PackedStringArray = PackedStringArray()
	for key in mats.keys():
		var amount: int = int(mats[key])
		if amount <= 0:
			continue
		var resource := str(key)
		rewards.append({"kind": "resource", "resource": resource, "amount": amount})
		match resource:
			"food":
				chip_names.append("Food")
				line_bits.append("+food %s" % str(amount))
			"gold":
				chip_names.append("Gold")
				line_bits.append("+gold %s" % str(amount))
			"spare-parts":
				if not chip_names.has("Power"):
					chip_names.append("Power")
				line_bits.append("+scrap %s" % str(amount))
			"fuel":
				if not chip_names.has("Power"):
					chip_names.append("Power")
				line_bits.append("+fuel %s" % str(amount))
			"construction-material":
				if not chip_names.has("Power"):
					chip_names.append("Power")
				line_bits.append("+mats %s" % str(amount))
			_:
				line_bits.append("+%s %s" % [resource, str(amount)])
	if line_bits.is_empty():
		return
	var result := {"rewards": rewards}
	_audio_reward()
	var line := "+mats · " + " · ".join(line_bits)
	var canvas: Control = _canvas_host(hud)
	if canvas:
		spawn_floating_label(canvas, line, GOLD_TEXT)
		spawn_loot_burst(canvas, result)
	if hud:
		pulse_alert_strip(hud)
		pulse_hud_chips(hud, chip_names)


static func _canvas_host(node: Node) -> Control:
	if node == null:
		return null
	if node is Control:
		return node as Control
	var root: Control = node.get_node_or_null("Root") as Control
	if root:
		return root
	var margin: Control = node.get_node_or_null("Margin") as Control
	if margin:
		return margin
	for child in node.get_children():
		if child is Control:
			return child as Control
	return null


## Warm OmniLight ramp + gold flash when an expandable bay comes online.
static func ramp_bay_warm_lights(room: Node3D, duration: float = 0.7) -> void:
	if room == null:
		return
	for node in room.get_children():
		if not node is OmniLight3D:
			continue
		var light := node as OmniLight3D
		var target_energy: float = float(light.get_meta("last100_bay_light_energy", light.light_energy))
		var target_color: Color = light.get_meta("last100_bay_light_color", light.light_color) as Color
		light.visible = true
		light.light_energy = 0.2
		light.light_color = Color(0.48, 0.56, 0.68, 1)
		var tween: Tween = light.create_tween()
		tween.set_parallel(true)
		tween.tween_property(light, "light_energy", target_energy * 1.25, duration * 0.55).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
		tween.tween_property(light, "light_color", Color(1.0, 0.86, 0.62, 1.0), duration * 0.45)
		tween.set_parallel(false)
		tween.tween_property(light, "light_energy", target_energy, duration * 0.45).set_trans(Tween.TRANS_SINE)
		tween.parallel().tween_property(light, "light_color", target_color, duration * 0.45)


## Stronger hit/miss/hazard screen flash; alpha peaks then fades so HUD stays readable.
static func play_feedback_flash(host: Node, flash_rect: ColorRect, kind: String) -> Tween:
	if host == null or flash_rect == null:
		return null
	var tint: Color = Color(1, 1, 1, 0)
	match kind:
		"ok", "success", "hit":
			tint = FLASH_OK
		"hazard", "warn":
			tint = FLASH_HAZARD
		"bad", "miss", "fail":
			tint = FLASH_BAD
		_:
			return null
	var peak: float = tint.a
	flash_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	flash_rect.color = Color(tint.r, tint.g, tint.b, 0.0)
	_audio_feedback(kind)
	var prior: Variant = flash_rect.get_meta("last100_flash_tween", null)
	if prior is Tween and (prior as Tween).is_valid():
		(prior as Tween).kill()
	var tween: Tween = host.create_tween()
	flash_rect.set_meta("last100_flash_tween", tween)
	tween.tween_property(flash_rect, "color:a", peak, FLASH_PEAK).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tween.tween_property(flash_rect, "color:a", 0.0, FLASH_FADE).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN)
	return tween


## Ensure a full-bleed FeedbackFlash ColorRect exists (for demos without one in the .tscn).
static func ensure_feedback_flash(host: Control) -> ColorRect:
	if host == null:
		return null
	var existing: ColorRect = host.get_node_or_null("FeedbackFlash") as ColorRect
	if existing:
		existing.mouse_filter = Control.MOUSE_FILTER_IGNORE
		return existing
	var flash := ColorRect.new()
	flash.name = "FeedbackFlash"
	flash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	flash.color = Color(1, 1, 1, 0)
	flash.set_anchors_preset(Control.PRESET_FULL_RECT)
	flash.grow_horizontal = Control.GROW_DIRECTION_BOTH
	flash.grow_vertical = Control.GROW_DIRECTION_BOTH
	host.add_child(flash)
	host.move_child(flash, 1 if host.get_child_count() > 1 else 0)
	return flash


## Mark the suggested action with a bright gold glow + light pulse; dim siblings.
static func mark_suggested_button(button: BaseButton, suggested: bool, dim_when_idle: bool = true) -> void:
	if button == null:
		return
	var prior: Variant = button.get_meta("last100_suggest_tween", null)
	if prior is Tween and (prior as Tween).is_valid():
		(prior as Tween).kill()
	button.set_meta("last100_suggest_tween", null)
	button.pivot_offset = button.size * 0.5
	if suggested:
		button.modulate = SUGGEST_GLOW
		button.scale = Vector2(1.04, 1.04)
		var tween: Tween = button.create_tween()
		button.set_meta("last100_suggest_tween", tween)
		tween.set_loops()
		tween.tween_property(button, "modulate", SUGGEST, 0.45).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		tween.tween_property(button, "modulate", SUGGEST_GLOW, 0.45).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	else:
		button.modulate = DIM if dim_when_idle else Color(1, 1, 1, 1)
		button.scale = Vector2.ONE


static func clear_suggested_buttons(buttons: Array) -> void:
	for item in buttons:
		if item is BaseButton:
			mark_suggested_button(item as BaseButton, false, false)


static func _audio_ui_click() -> void:
	var audio: Node = _audio_node()
	if audio and audio.has_method("ui_click"):
		audio.call("ui_click")


static func _audio_reward() -> void:
	var audio: Node = _audio_node()
	if audio and audio.has_method("reward"):
		audio.call("reward")
	elif audio and audio.has_method("play"):
		audio.call("play", "loot.reward")


static func _audio_feedback(kind: String) -> void:
	var audio: Node = _audio_node()
	if audio and audio.has_method("feedback"):
		audio.call("feedback", kind)


static func _audio_node() -> Node:
	var tree := Engine.get_main_loop() as SceneTree
	if tree == null or tree.root == null:
		return null
	return tree.root.get_node_or_null("Last100Audio")


static func _mats_label(result: Dictionary) -> String:
	## Prefer the session bag delta after record_finish → apply_minigame_result.
	var from_state: String = Last100RunState.last_mats_gained_line()
	if from_state.strip_edges() != "":
		return from_state
	var rewards_raw: Variant = result.get("rewards", [])
	var rewards: Array = rewards_raw if rewards_raw is Array else []
	var total: int = 0
	var bits: PackedStringArray = PackedStringArray()
	for reward_item in rewards:
		if typeof(reward_item) != TYPE_DICTIONARY:
			continue
		var reward: Dictionary = reward_item
		if str(reward.get("kind", "")) == "infra-damage":
			bits.append("repair")
			continue
		var amount: int = int(reward.get("amount", 0))
		if amount <= 0:
			continue
		total += amount
		var resource: String = str(reward.get("resource", reward.get("label", "mats")))
		match resource:
			"spare-parts":
				bits.append("+scrap")
			"construction-material":
				bits.append("+mats")
			"food":
				bits.append("+food")
			"fuel":
				bits.append("+fuel")
			"ammunition", "ammo":
				bits.append("+ammo")
			_:
				bits.append("+%s" % resource)
	if bits.is_empty():
		return ""
	if total > 0 and not ("+mats" in bits):
		return "+mats · " + " ".join(bits)
	return " ".join(bits)
