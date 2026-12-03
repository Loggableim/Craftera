class_name Last100BewohnerPortrait
extends RefCounted
## Presentation CC0 Kenney portraits for founding Bewohner.
## Maps roleTag / archetype → idle/work sprites. Tone cycle tints modulate.
## Not kernel residents. Ship-safe: assets/characters/kenney (CC0).

const ROOT := "res://assets/characters/kenney/"

## roleTag → {idle, walk, work} under ROOT.
const ROLE_SETS := {
	"scavenge": {
		"idle": "platformer/adventurer_idle.png",
		"walk": "toon/male_walk.png",
		"work": "platformer/adventurer_work.png",
	},
	"repair": {
		"idle": "platformer/player_idle.png",
		"walk": "toon/male_walk.png",
		"work": "platformer/player_work.png",
	},
	"grow": {
		"idle": "toon/female_idle.png",
		"walk": "toon/female_walk.png",
		"work": "toon/female_work.png",
	},
	"guard": {
		"idle": "platformer/soldier_idle.png",
		"walk": "toon/male_walk.png",
		"work": "platformer/soldier_work.png",
	},
	"care": {
		"idle": "toon/female_idle.png",
		"walk": "toon/female_walk.png",
		"work": "toon/female_hold.png",
	},
}

const FALLBACK_IDLE := "toon/male_idle.png"
const FALLBACK_WALK := "toon/male_walk.png"
const FALLBACK_WORK := "toon/male_work.png"

## Expert generalists get a slightly different body when role is scavenge.
const EXPERT_IDLE := "platformer/soldier_idle.png"
const EXPERT_WORK := "platformer/soldier_work.png"


static func texture_for(person: Dictionary, pose: String = "idle") -> Texture2D:
	var path := path_for(person, pose)
	if path == "" or not ResourceLoader.exists(path):
		path = ROOT + FALLBACK_IDLE
	if not ResourceLoader.exists(path):
		return null
	return load(path) as Texture2D


static func path_for(person: Dictionary, pose: String = "idle") -> String:
	var role := str(person.get("roleTag", "scavenge")).strip_edges().to_lower()
	var arch := str(person.get("archetype", "generalist")).strip_edges().to_lower()
	var set_raw: Variant = ROLE_SETS.get(role, ROLE_SETS["scavenge"])
	var set: Dictionary = set_raw if set_raw is Dictionary else {}
	var key := pose
	if key != "idle" and key != "walk" and key != "work":
		key = "idle"
	var rel := str(set.get(key, ""))
	if rel == "":
		match key:
			"walk":
				rel = FALLBACK_WALK
			"work":
				rel = FALLBACK_WORK
			_:
				rel = FALLBACK_IDLE
	## Experts on scavenge get the tougher soldier idle/work for variety.
	if arch == "expert" and role == "scavenge":
		if key == "idle":
			rel = EXPERT_IDLE
		elif key == "work":
			rel = EXPERT_WORK
	## Alternate male/female toon by id hash when role uses adventurer/player.
	var id := str(person.get("id", person.get("displayName", "")))
	if role == "scavenge" and arch != "expert" and (id.hash() % 2) == 1 and key == "idle":
		rel = "toon/male_idle.png"
	return ROOT + rel


static func modulate_for(person: Dictionary) -> Color:
	## Mild skin-tone multiply so tone cycling still reads on fixed Kenney art.
	var skin: Color = Last100RunState.skin_tone_color(int(person.get("skinTone", 2)))
	var hair: Color = Last100RunState.hair_tone_color(int(person.get("hairTone", 1)))
	var base := Color(
		lerpf(0.88, 1.08, skin.r),
		lerpf(0.86, 1.04, skin.g),
		lerpf(0.84, 1.02, skin.b),
		1.0
	)
	## Hair tone nudges the overall cast slightly cooler/warmer.
	base.r = clampf(base.r * lerpf(0.96, 1.04, hair.r), 0.75, 1.2)
	base.b = clampf(base.b * lerpf(1.04, 0.96, hair.r), 0.75, 1.2)
	return base


static func make_ui_portrait(person: Dictionary, min_size: Vector2 = Vector2(40, 48)) -> Control:
	var box := Control.new()
	box.custom_minimum_size = min_size
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var tex := TextureRect.new()
	tex.name = "PortraitSprite"
	tex.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	tex.mouse_filter = Control.MOUSE_FILTER_IGNORE
	tex.texture = texture_for(person, "idle")
	tex.modulate = modulate_for(person)
	box.add_child(tex)
	## Tiny tone chips so Bewohner look editor still has a readable swatch row.
	var chip_row := HBoxContainer.new()
	chip_row.name = "ToneChips"
	chip_row.position = Vector2(2, min_size.y - 8)
	chip_row.add_theme_constant_override("separation", 2)
	chip_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for tone_color in [
		Last100RunState.skin_tone_color(int(person.get("skinTone", 2))),
		Last100RunState.hair_tone_color(int(person.get("hairTone", 1))),
		Last100RunState.eye_tone_color(int(person.get("eyeTone", 3))),
	]:
		var chip := ColorRect.new()
		chip.custom_minimum_size = Vector2(6, 6)
		chip.size = Vector2(6, 6)
		chip.color = tone_color
		chip.mouse_filter = Control.MOUSE_FILTER_IGNORE
		chip_row.add_child(chip)
	box.add_child(chip_row)
	return box


static func apply_preview_texture(preview_root: Control, person: Dictionary) -> void:
	## Prefer a TextureRect named PreviewSprite; hide legacy ColorRect blocks when present.
	if preview_root == null:
		return
	var sprite := preview_root.find_child("PreviewSprite", true, false) as TextureRect
	if sprite == null:
		sprite = TextureRect.new()
		sprite.name = "PreviewSprite"
		sprite.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		sprite.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		sprite.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		sprite.mouse_filter = Control.MOUSE_FILTER_IGNORE
		preview_root.add_child(sprite)
		preview_root.move_child(sprite, 0)
	sprite.texture = texture_for(person, "idle")
	sprite.modulate = modulate_for(person)
	sprite.visible = true
	for legacy_name in ["PreviewSkin", "PreviewHair", "PreviewEyeL", "PreviewEyeR"]:
		var legacy := preview_root.find_child(legacy_name, true, false) as CanvasItem
		if legacy:
			legacy.visible = false
