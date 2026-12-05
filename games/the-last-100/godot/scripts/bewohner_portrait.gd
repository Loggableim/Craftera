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
		"walk": "platformer/adventurer_idle.png",
		"work": "platformer/adventurer_work.png",
	},
	"repair": {
		"idle": "platformer/player_idle.png",
		"walk": "platformer/player_idle.png",
		"work": "platformer/player_work.png",
	},
	"grow": {
		"idle": "toon/female_idle.png",
		"walk": "toon/female_walk.png",
		"work": "toon/female_work.png",
	},
	"guard": {
		"idle": "platformer/soldier_idle.png",
		"walk": "platformer/soldier_idle.png",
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

# Developer preview only. The Android rights audit excludes this atlas.
const PILOT_ATLAS := "res://assets/characters/generated/ventilation-technician/pose-atlas.png"
const PILOT_PREFIX := "--crew-art-preview="
const PILOT_POSES := ["idle", "walk", "work"]
const FIELD_ROOT := "res://assets/characters/field-crew/"
const FIELD_PREVIEW := "--crew-art-set=field"
const FIELD_FRAME := Vector2i(128, 176)
const FIELD_FRAME_COUNT := 6
const FIELD_OUTFITS := [
	Color("506172"), Color("294c66"), Color("3b635c"), Color("595368"), Color("89565d"), Color("718693"),
]
const FIELD_SOURCE_LIGHT := {
	"scavenge": Vector2(0.414, 0.185), "scavenge-expert": Vector2(0.345, 0.171),
	"repair": Vector2(0.393, 0.257), "grow": Vector2(0.517, 0.178),
	"guard": Vector2(0.309, 0.170), "care": Vector2(0.350, 0.168),
}
const MAX_FIELD_VARIANTS := 128
static var _pilot_frames: Array[Texture2D] = []
static var _pilot_portrait: Texture2D
static var _pilot_load_attempted := false
static var _walk_frame_cache: Dictionary = {}
static var _field_atlas_cache: Dictionary = {}
static var _field_active_pixels: Dictionary = {}
static var _field_active_mutex := Mutex.new()
static var _field_frame_cache: Dictionary = {}
static var _field_base_textures: Dictionary = {}
static var _field_jobs: Dictionary = {}
static var _field_ready: Array = []
static var _field_waiting: Array = []
static var _field_inflight := 0
const MAX_PALETTE_WORKERS := 1
static var _field_job_serial := 0


class FieldPaletteJob extends RefCounted:
	var id: int
	var task_id: int
	var atlas: Image
	var mask: Image
	var reference: Vector2
	var skin: Color
	var hair: Color
	var outfit: Color
	var family: String
	var frames: Array[Texture2D]

	func work() -> void:
		var active := Last100BewohnerPortrait._field_active_for(family, atlas, mask)
		var recolored := Last100BewohnerPortrait._apply_field_palette(atlas, mask, reference, skin, hair, outfit, active)
		call_deferred("finish", recolored)

	func finish(recolored: Image) -> void:
		Last100BewohnerPortrait._field_ready.append([self, recolored])
		if Last100BewohnerPortrait._field_ready.size() == 1:
			var tree := Engine.get_main_loop() as SceneTree
			if tree:
				tree.process_frame.connect(drain, CONNECT_ONE_SHOT)

	func drain() -> void:
		var ready := Last100BewohnerPortrait._field_ready
		for i in range(mini(1, ready.size())):
			var entry: Array = ready.pop_front()
			var job: FieldPaletteJob = entry[0]
			var texture := ImageTexture.create_from_image(entry[1])
			for frame in job.frames:
				(frame as AtlasTexture).atlas = texture
			WorkerThreadPool.wait_for_task_completion(job.task_id)
			Last100BewohnerPortrait._field_jobs.erase(job.id)
			Last100BewohnerPortrait._field_inflight -= 1
			Last100BewohnerPortrait._start_palette_jobs()
		if not ready.is_empty():
			var tree := Engine.get_main_loop() as SceneTree
			if tree:
				var next_job: FieldPaletteJob = ready[0][0]
				tree.process_frame.connect(next_job.drain, CONNECT_ONE_SHOT)


static func field_pending_count() -> int:
	return _field_jobs.size()


static func _start_palette_jobs() -> void:
	while _field_inflight < MAX_PALETTE_WORKERS and not _field_waiting.is_empty():
		var job: FieldPaletteJob = _field_waiting.pop_front()
		_field_inflight += 1
		job.task_id = WorkerThreadPool.add_task(job.work, false, "Crew palette")


static func walk_frames_for(person: Dictionary) -> Array[Texture2D]:
	# Only use matching, locally vendored CC0 character families.
	if _pilot_texture(person, "walk") != null:
		return []
	var field := _field_frames_for(person)
	if not field.is_empty():
		return field.slice(1, 5)
	var role := str(person.get("roleTag", "scavenge")).strip_edges().to_lower()
	var family := ""
	var paths: Array[String] = []
	match role:
		"scavenge":
			family = "soldier" if str(person.get("archetype", "generalist")).strip_edges().to_lower() == "expert" else "adventurer"
			paths = ["platformer/%s_walk1.png" % family, "platformer/%s_walk2.png" % family]
		"repair":
			family = "player"
			paths = ["platformer/player_walk1.png", "platformer/player_walk2.png"]
		"grow":
			family = "female_adventurer"
			paths = ["toon/female_walk.png", "toon/female_walk1.png"]
		_:
			return []
	if _walk_frame_cache.has(family):
		return _walk_frame_cache[family]
	var frames: Array[Texture2D] = []
	for rel in paths:
		var path := ROOT + rel
		var texture: Texture2D = load(path) as Texture2D if ResourceLoader.exists(path) else null
		# Headless source checkouts may not have imported the already-vendored PNG.
		if texture == null and FileAccess.file_exists(path):
			var image := Image.new()
			if image.load_png_from_buffer(FileAccess.get_file_as_bytes(path)) == OK:
				texture = ImageTexture.create_from_image(image)
		if texture == null:
			return []
		frames.append(texture)
	_walk_frame_cache[family] = frames
	return frames


static func texture_for(person: Dictionary, pose: String = "idle") -> Texture2D:
	var pilot := _pilot_texture(person, pose)
	if pilot != null:
		return pilot
	var field := _field_frames_for(person)
	if not field.is_empty():
		match pose:
			"walk": return field[1]
			"work": return field[5]
			_: return field[0]
	var path := path_for(person, pose)
	if path == "" or not ResourceLoader.exists(path):
		path = ROOT + FALLBACK_IDLE
	if not ResourceLoader.exists(path):
		return null
	return load(path) as Texture2D


static func detail_texture_for(person: Dictionary) -> Texture2D:
	var sprite := texture_for(person)
	if _pilot_portrait != null and not _pilot_frames.is_empty() and sprite == _pilot_frames[0]:
		return _pilot_portrait
	return sprite


static func uses_field_art(person: Dictionary) -> bool:
	return _pilot_texture(person, "idle") == null and not _field_frames_for(person).is_empty()


static func _field_frames_for(person: Dictionary) -> Array[Texture2D]:
	var frames: Array[Texture2D] = []
	var family := str(person.get("roleTag", "scavenge")).strip_edges().to_lower()
	if not ROLE_SETS.has(family):
		family = "scavenge"
	if family == "scavenge" and str(person.get("archetype", "generalist")).strip_edges().to_lower() == "expert":
		family = "scavenge-expert"
	var skin_index := clampi(int(person.get("skinTone", 2)), 0, Last100RunState.SKIN_TONES.size() - 1)
	var hair_index := clampi(int(person.get("hairTone", 1)), 0, Last100RunState.HAIR_TONES.size() - 1)
	var outfit_index := posmod(str(person.get("id", family)).hash(), FIELD_OUTFITS.size())
	var key := "%s/%d/%d/%d" % [family, skin_index, hair_index, outfit_index]
	if _field_frame_cache.has(key):
		return _field_frame_cache[key]
	if not _field_atlas_cache.has(family):
		var strip := _load_field_strip(FIELD_ROOT + family + ".png")
		var mask := _load_field_strip(FIELD_ROOT + family + "-mask.png")
		_field_atlas_cache[family] = [strip, mask] if strip != null and mask != null else []

	var assets: Array = _field_atlas_cache[family]
	if assets.is_empty():
		return frames
	var skin := Last100RunState.skin_tone_color(skin_index)
	var hair := Last100RunState.hair_tone_color(hair_index)
	if not _field_base_textures.has(family):
		_field_base_textures[family] = ImageTexture.create_from_image(assets[0])
	for i in range(FIELD_FRAME_COUNT):
		var frame := AtlasTexture.new()
		frame.atlas = _field_base_textures[family]
		frame.region = Rect2(Vector2(i * FIELD_FRAME.x, 0), Vector2(FIELD_FRAME))
		frames.append(frame)
	_field_job_serial += 1
	var job := FieldPaletteJob.new()
	job.id = _field_job_serial
	job.atlas = assets[0]
	job.mask = assets[1]
	job.reference = FIELD_SOURCE_LIGHT[family]
	job.skin = skin
	job.hair = hair
	job.outfit = FIELD_OUTFITS[outfit_index]
	job.family = family
	job.frames = frames
	_field_jobs[job.id] = job
	_field_waiting.append(job)
	_start_palette_jobs()
	if _field_frame_cache.size() >= MAX_FIELD_VARIANTS:
		_field_frame_cache.erase(_field_frame_cache.keys()[0])
	_field_frame_cache[key] = frames
	return frames


static func _field_active_for(family: String, atlas: Image, mask: Image) -> PackedInt32Array:
	_field_active_mutex.lock()
	if not _field_active_pixels.has(family):
		var pixels := atlas.get_data()
		var weights := mask.get_data()
		var active := PackedInt32Array()
		for i in range(0, pixels.size(), 4):
			if pixels[i + 3] != 0 and (weights[i] != 0 or weights[i + 1] != 0 or weights[i + 2] != 0):
				active.append(i)
		_field_active_pixels[family] = active
	var result: PackedInt32Array = _field_active_pixels[family]
	_field_active_mutex.unlock()
	return result


static func _load_field_strip(path: String) -> Image:
	var image: Image
	if ResourceLoader.exists(path):
		var texture := load(path) as Texture2D
		if texture:
			image = texture.get_image()
	elif FileAccess.file_exists(path):
		image = Image.new()
		if image.load_png_from_buffer(FileAccess.get_file_as_bytes(path)) != OK:
			return null
	if image == null or image.get_size() != Vector2i(FIELD_FRAME.x * FIELD_FRAME_COUNT, FIELD_FRAME.y):
		return null
	if image.is_compressed() and image.decompress() != OK:
		return null
	image.convert(Image.FORMAT_RGBA8)
	return image


static func _apply_field_palette(atlas: Image, mask: Image, reference: Vector2, skin: Color, hair: Color, outfit: Color, active: PackedInt32Array) -> Image:
	var pixels := atlas.get_data()
	var weights := mask.get_data()
	for i in active:
		var base := Color8(pixels[i], pixels[i + 1], pixels[i + 2])
		var light := base.get_luminance()
		var result := base
		if weights[i + 2] > 0:
			var cloth := outfit * clampf(light / maxf(outfit.get_luminance(), 0.1), 0.20, 1.65)
			result = result.lerp(cloth, float(weights[i + 2]) * (0.50 / 255.0))
		if weights[i + 1] > 0:
			result = result.lerp(hair * clampf(light / reference.y, 0.25, 1.45), float(weights[i + 1]) * (0.85 / 255.0))
		if weights[i] > 0:
			result = result.lerp(skin * clampf(light / reference.x, 0.40, 1.35), float(weights[i]) * (0.85 / 255.0))
		pixels[i] = roundi(clampf(result.r, 0.0, 1.0) * 255.0)
		pixels[i + 1] = roundi(clampf(result.g, 0.0, 1.0) * 255.0)
		pixels[i + 2] = roundi(clampf(result.b, 0.0, 1.0) * 255.0)
	return Image.create_from_data(atlas.get_width(), atlas.get_height(), false, Image.FORMAT_RGBA8, pixels)


static func _pilot_texture(person: Dictionary, pose: String) -> Texture2D:
	if not OS.is_debug_build() or not person.get("id") is String or str(person["id"]).is_empty():
		return null
	if not OS.get_cmdline_user_args().has(PILOT_PREFIX + str(person["id"])):
		return null
	if not _pilot_load_attempted:
		_pilot_load_attempted = true
		_load_pilot_atlas()
	if _pilot_frames.is_empty():
		return null
	return _pilot_frames[maxi(0, PILOT_POSES.find(pose))]


static func _load_pilot_atlas() -> void:
	if not FileAccess.file_exists(PILOT_ATLAS):
		return
	var atlas := Image.new()
	if atlas.load_png_from_buffer(FileAccess.get_file_as_bytes(PILOT_ATLAS)) != OK or atlas.get_size() != Vector2i(1774, 887):
		return
	for index in range(PILOT_POSES.size()):
		# A common crop and size keep the boots on the same baseline in every pose.
		var left := int(atlas.get_width() * index / 3.0)
		var frame := atlas.get_region(Rect2i(left + 82, 84, 465, 720))
		frame.adjust_bcs(1.23, 1.06, 0.9)
		if index == 0:
			var portrait := frame.duplicate() as Image
			portrait.resize(232, 360, Image.INTERPOLATE_LANCZOS)
			_pilot_portrait = ImageTexture.create_from_image(portrait)
		frame.resize(92, 142, Image.INTERPOLATE_LANCZOS)
		_pilot_frames.append(ImageTexture.create_from_image(frame))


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
	## Keep the expert in the same soldier family through all poses.
	if arch == "expert" and role == "scavenge":
		if key == "work":
			rel = EXPERT_WORK
		else:
			rel = EXPERT_IDLE
	return ROOT + rel


static func modulate_for(person: Dictionary) -> Color:
	if uses_field_art(person):
		return Color.WHITE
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
