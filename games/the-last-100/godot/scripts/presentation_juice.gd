class_name Last100PresentationJuice
extends RefCounted
## Presentation-only reward / HUD juice for the Slice A early loop.
## Charcoal + gold flashes. No kernel writes.

const GOLD := Last100ThemeTokens.GOLD
const GOLD_TEXT := Last100ThemeTokens.GOLD_TEXT
const CHARCOAL := Last100ThemeTokens.CHARCOAL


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
	var tween: Tween = button.create_tween()
	tween.tween_property(button, "scale", Vector2(press_scale, press_scale), 0.06).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)


static func _on_press_up(button: BaseButton) -> void:
	if button == null:
		return
	var base: Vector2 = button.get_meta("last100_press_base_scale", Vector2.ONE)
	var tween: Tween = button.create_tween()
	tween.tween_property(button, "scale", base, 0.1).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


static func play_reward_sting(host: Node, reward_label: CanvasItem = null, result: Dictionary = {}) -> void:
	if host == null:
		return
	var mats_line: String = _mats_label(result)
	var streak: int = Last100PresentationGoals.streak()
	if reward_label is Control:
		_sting_modulate(host, reward_label as CanvasItem)
	elif host is CanvasItem:
		_sting_modulate(host, host as CanvasItem)
	if mats_line != "":
		spawn_floating_label(host, mats_line, GOLD_TEXT)
	if streak > 1:
		spawn_floating_label(host, "Streak %s" % str(streak), GOLD, Vector2(0, 28))


static func _sting_modulate(host: Node, target: CanvasItem) -> void:
	if target == null:
		return
	var tween: Tween = host.create_tween()
	tween.tween_property(target, "modulate", Color(1.15, 1.05, 0.72, 1.0), 0.08).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tween.tween_property(target, "modulate", Color(1, 1, 1, 1), 0.42).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


static func spawn_floating_label(host: Node, text: String, color: Color = GOLD_TEXT, offset: Vector2 = Vector2.ZERO) -> void:
	if host == null or text.strip_edges() == "":
		return
	var parent: Control = host as Control
	if parent == null:
		parent = host.get_node_or_null("Margin") as Control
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


static func _mats_label(result: Dictionary) -> String:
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
		# Prefer a short mats sting when any resource grant landed.
		return "+mats · " + " ".join(bits)
	return " ".join(bits)
