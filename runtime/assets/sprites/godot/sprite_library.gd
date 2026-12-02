class_name CrafteraSpriteLibrary
extends RefCounted
## Shared character sprite helpers for Craftera games.
## Packs live under runtime/assets/sprites/characters/ in the monorepo.
## Godot projects should copy/symlink packs into res:// (e.g. res://vendor/sprites/<id>/)
## then pass that root to these helpers.
##
## Honest limits: regular grid sheets can become SpriteFrames automatically.
## Packs with gridLayout "per-frame" need manual AtlasTexture / folder import.


const DEFAULT_VENDOR_RES := "res://vendor/sprites"


static func pack_ids_from_dir(characters_dir: String) -> PackedStringArray:
	var out := PackedStringArray()
	var dir := DirAccess.open(characters_dir)
	if dir == null:
		return out
	dir.list_dir_begin()
	var name := dir.get_next()
	while name != "":
		if dir.current_is_dir() and not name.begins_with("."):
			var meta_path := characters_dir.path_join(name).path_join("meta.json")
			if FileAccess.file_exists(meta_path):
				out.append(name)
		name = dir.get_next()
	dir.list_dir_end()
	out.sort()
	return out


static func load_meta(pack_dir: String) -> Dictionary:
	var path := pack_dir.path_join("meta.json")
	if not FileAccess.file_exists(path):
		push_warning("CrafteraSpriteLibrary: missing meta.json at %s" % path)
		return {}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return {}
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	if typeof(parsed) != TYPE_DICTIONARY:
		return {}
	return parsed


static func pack_dir(characters_root: String, pack_id: String) -> String:
	return characters_root.path_join(pack_id)


static func meta_path(characters_root: String, pack_id: String) -> String:
	return pack_dir(characters_root, pack_id).path_join("meta.json")


static func source_path(characters_root: String, pack_id: String) -> String:
	return pack_dir(characters_root, pack_id).path_join("SOURCE.md")


## Build SpriteFrames from a regular grid sheet.
## Returns null if the pack is not a regular grid or the texture is missing.
static func build_sprite_frames_from_sheet(
	sheet_path: String,
	frame_width: int,
	frame_height: int,
	animations: Array,
	columns: int = 0
) -> SpriteFrames:
	if frame_width <= 0 or frame_height <= 0:
		push_warning("CrafteraSpriteLibrary: invalid frame size for %s" % sheet_path)
		return null
	if not ResourceLoader.exists(sheet_path):
		push_warning("CrafteraSpriteLibrary: sheet not found: %s" % sheet_path)
		return null
	var tex: Texture2D = load(sheet_path) as Texture2D
	if tex == null:
		return null
	var cols := columns
	if cols <= 0:
		cols = int(tex.get_width() / frame_width)
	if cols <= 0:
		return null

	var frames := SpriteFrames.new()
	# Remove default empty anim if present.
	if frames.has_animation("default"):
		frames.remove_animation("default")

	for anim_variant in animations:
		if typeof(anim_variant) != TYPE_DICTIONARY:
			continue
		var anim: Dictionary = anim_variant
		var anim_name: String = str(anim.get("name", "anim"))
		var count: int = int(anim.get("frames", 0))
		var fps: float = float(anim.get("fps", 8))
		var loop: bool = bool(anim.get("loop", true))
		var start: int = int(anim.get("startFrame", 0))
		if count <= 0:
			continue
		if frames.has_animation(anim_name):
			frames.remove_animation(anim_name)
		frames.add_animation(anim_name)
		frames.set_animation_speed(anim_name, fps)
		frames.set_animation_loop(anim_name, loop)
		for i in range(count):
			var index := start + i
			var atlas := AtlasTexture.new()
			atlas.atlas = tex
			atlas.region = Rect2(
				(index % cols) * frame_width,
				int(index / cols) * frame_height,
				frame_width,
				frame_height
			)
			frames.add_frame(anim_name, atlas)

	return frames


## Convenience: load meta and, if gridLayout is regular and a sheet is named,
## build SpriteFrames for the first sheet-backed animation set.
static func try_build_from_pack(pack_dir_path: String, sheet_file: String = "") -> SpriteFrames:
	var meta := load_meta(pack_dir_path)
	if meta.is_empty():
		return null
	var layout := str(meta.get("gridLayout", ""))
	if layout != "regular":
		push_warning(
			"CrafteraSpriteLibrary: pack '%s' is '%s' — use manual Atlas setup."
			% [str(meta.get("id", "?")), layout]
		)
		return null
	var fw: int = int(meta.get("frameWidth", 0))
	var fh: int = int(meta.get("frameHeight", 0))
	var cols: int = int(meta.get("sheetColumns", 0))
	var anims: Array = meta.get("animations", [])
	var sheet := sheet_file
	if sheet.is_empty():
		for anim_variant in anims:
			if typeof(anim_variant) != TYPE_DICTIONARY:
				continue
			var candidate: String = str(anim_variant.get("sheet", ""))
			if not candidate.is_empty():
				sheet = candidate
				break
	if sheet.is_empty():
		push_warning("CrafteraSpriteLibrary: no sheet field in meta for %s" % pack_dir_path)
		return null
	return build_sprite_frames_from_sheet(
		pack_dir_path.path_join(sheet),
		fw,
		fh,
		anims,
		cols
	)
