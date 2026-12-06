extends Control
## Presents the offline ruin rules and forwards completed runs to the desktop bunker.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const DEFAULT_SEED := "11"
const TUTORIAL_HELP := preload("res://scripts/optional_tutorial_help.gd")
const COLOR_OK := Color("a9d795")
const COLOR_BAD := Color("ffa28b")
const SITES := {
	"metal": ["Machine shop", "Metal stock", "Intact steel beams lie beside the press.", Color("9cd0e5")],
	"wood": ["Freight depot", "Timber stock", "A stack of dry planks survived under the loading bay roof.", Color("efbd82")],
	"construction-material": ["Repair yard", "Construction supplies", "Sealed masonry crates still sit on the loading platform.", Color("ebcf86")],
	"medicine": ["Field clinic", "Medical supplies", "A sealed emergency case is still on the treatment bench.", Color("a6ddbb")],
	"hazard": ["Collapsed passage", "Structural hazard", "The cracked ceiling is shedding rubble. Entering costs salvage points. Skipping avoids the penalty.", COLOR_BAD],
	"empty": ["Stripped storeroom", "Already searched", "The racks are bare. Entering and skipping both earn zero points.", Color("c2beb0")],
}
const RESOURCE_NAMES := {
	"construction-material": "Construction material",
	"metal": "Metal",
	"wood": "Wood",
	"medicine": "Medicine",
}

@onready var progress_label: Label = %Progress
@onready var route: HBoxContainer = %Route
@onready var site_layout: BoxContainer = %Site
@onready var site_art: Control = %SiteArt
@onready var status_label: Label = %Status
@onready var site_name: Label = %SiteName
@onready var site_clue: Label = %SiteClue
@onready var reward_label: Label = %Reward
@onready var outcome_label: Label = %Outcome
@onready var enter_button: Button = %EnterButton
@onready var skip_button: Button = %SkipButton
@onready var close_button: Button = %CloseButton

var _seed: String = DEFAULT_SEED
var _state: Dictionary = {}
var _finished := false
var _last_result: Dictionary = {}
var _site_kind := ""
var _site_color := Last100ThemeTokens.GOLD
var _site_photos: Dictionary = {}
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending := false
var _reward_binding: Dictionary = {}
var _reward_initial_pending := false
var _bunker_delivery_unconfirmed := false
var _flash_rect: ColorRect
var _tutorial_help: TUTORIAL_HELP
var _android_offline := OS.has_feature("android")
var _run_id := ""
var _save_error_phase := ""
var _retry_save_button: Button
var _committed_receipt: Dictionary = {}
static var _run_seq := 0


static func _resolve_run_seed() -> String:
	var env_seed := OS.get_environment("LAST100_MINIGAME_SEED").strip_edges()
	if env_seed != "":
		return env_seed
	if DisplayServer.get_name() == "headless":
		return DEFAULT_SEED
	_run_seq += 1
	return "%d-%d" % [Time.get_ticks_usec() % 100000, _run_seq]


func _ready() -> void:
	_seed = _resolve_run_seed()
	_state = Last100RuinCrawlRules.create_game(_seed)
	for i in range(int(_state["timeLimit"])):
		var segment := ColorRect.new()
		segment.custom_minimum_size.y = 5
		segment.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		segment.mouse_filter = Control.MOUSE_FILTER_IGNORE
		route.add_child(segment)
	site_art.draw.connect(_draw_site)
	site_art.resized.connect(site_art.queue_redraw)
	_install_backdrop_art()
	resized.connect(_update_layout)
	_update_layout()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "RuinSidecarClient"
	_sidecar.fetch_snapshot_on_ready = not _android_offline
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_reward_initial_pending = not _android_offline and _sidecar._is_desktop()
	add_child(_sidecar)
	_flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_tutorial_help = TUTORIAL_HELP.new()
	add_child(_tutorial_help)
	_tutorial_help.install(%ActionRow, "tutorial_salvage")
	if _android_offline:
		_retry_save_button = Button.new()
		_retry_save_button.name = "RetrySaveButton"
		_retry_save_button.text = "Retry saving"
		_retry_save_button.custom_minimum_size = Vector2(48, 56)
		_retry_save_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_retry_save_button.hide()
		%ActionRow.add_child(_retry_save_button)
		_retry_save_button.pressed.connect(_retry_save)
		_start_offline_run()
	_refresh()


func _update_layout() -> void:
	site_layout.vertical = size.x < 570.0
	%ActionRow.vertical = size.x < 480.0


func _on_enter_pressed() -> void:
	var step: int = int(_state["step"])
	_submit({"type": "enter", "site": step, "step": step})


func _on_skip_pressed() -> void:
	var step: int = int(_state["step"])
	_submit({"type": "skip", "site": step, "step": step})


func _on_close_pressed() -> void:
	if not _kernel_post_pending:
		_tutorial_help.dismiss()
		Last100PresentationJuice.change_scene(SCENE_BUNKER)


func _submit(input: Dictionary) -> void:
	if _reward_initial_pending:
		outcome_label.text = "Checking bunker connection…"
		return
	if _finished:
		return
	_state = Last100RuinCrawlRules.apply_input(_state, input)
	var last: Dictionary = (_state["resolutions"] as Array).back()
	var points: int = int(last["points"])
	var name_at_site: String = SITES[str(last["kind"])][0]
	if points > 0:
		outcome_label.text = "%s searched · +%d points" % [name_at_site, points]
	elif last["outcome"] == "hazard":
		outcome_label.text = "%s · Falling rubble · −%d points" % [name_at_site, absi(points)]
	elif last["outcome"] == "empty":
		outcome_label.text = "%s searched · No salvage" % name_at_site
	else:
		outcome_label.text = "%s bypassed · 0 points" % name_at_site
	outcome_label.add_theme_color_override("font_color", _resolution_color(last, Last100ThemeTokens.INK))
	if points != 0:
		Last100PresentationJuice.play_feedback_flash(self, _flash_rect, "ok" if points > 0 else "bad")
	if int(_state["step"]) == int(_state["timeLimit"]):
		_finish_round()
	_refresh()


func _finish_round() -> void:
	_finished = true
	_last_result = Last100RuinCrawlRules.finish(_state)
	if _android_offline:
		_commit_offline_finish()
		return
	Last100ScavengeDemoState.record_finish(_last_result)
	_write_input_log(_last_result)
	enter_button.disabled = true
	skip_button.disabled = true
	enter_button.hide()
	skip_button.hide()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio:
		audio.call("reward")
	_try_post_kernel_reward(_last_result)
	if not close_button.disabled and not _tutorial_help.is_open():
		close_button.grab_focus()


func _start_offline_run() -> void:
	if _run_id.is_empty():
		var bytes := Crypto.new().generate_random_bytes(16)
		if bytes.size() != 16:
			_show_save_error("id")
			return
		_run_id = "ruin-" + bytes.hex_encode()
	var opened: Dictionary = Last100RunState.begin_ruin_run(_run_id, _seed)
	if not bool(opened.get("ok", false)) or bool(opened.get("duplicate", false)):
		_show_save_error("start")
		return
	_save_error_phase = ""
	_finished = false
	enter_button.disabled = false
	skip_button.disabled = false
	_retry_save_button.hide()


func _show_save_error(phase: String) -> void:
	_save_error_phase = phase
	_finished = true
	enter_button.disabled = true
	skip_button.disabled = true
	enter_button.hide()
	skip_button.hide()
	_retry_save_button.show()
	close_button.text = "Abandon and return" if phase == "finish" else "Return to bunker"


func _retry_save() -> void:
	if _save_error_phase == "finish":
		_commit_offline_finish()
	else:
		_start_offline_run()
		if _save_error_phase == "":
			enter_button.show()
			skip_button.show()
	_refresh()


func _commit_offline_finish() -> void:
	var committed: Dictionary = Last100RunState.commit_ruin_run(_run_id, _last_result, _state.get("inputs", []))
	if not bool(committed.get("ok", false)):
		_show_save_error("finish")
		return
	_committed_receipt = committed.get("receipt", {}).duplicate(true)
	_last_result = _committed_receipt.get("result", _last_result).duplicate(true)
	_save_error_phase = ""
	_retry_save_button.hide()
	enter_button.disabled = true
	skip_button.disabled = true
	enter_button.hide()
	skip_button.hide()
	# record_finish would apply the rewards a second time; only publish the
	# confirmed result to the presentation state here.
	Last100ScavengeDemoState.last_result = _last_result.duplicate(true)
	Last100ScavengeDemoState.has_result = true
	Last100ScavengeDemoState.last_applied_to_kernel = false
	Last100ScavengeDemoState.last_kernel_minigame_id = ""
	Last100ScavengeDemoState.last_kernel_rewards = {}
	if not bool(committed.get("duplicate", false)):
		_write_input_log(_last_result)
		var audio := get_node_or_null("/root/Last100Audio")
		if audio:
			audio.call("reward")
	if not _tutorial_help.is_open():
		close_button.grab_focus()


func _try_post_kernel_reward(result: Dictionary) -> void:
	if not _sidecar.is_desktop():
		return
	var host_id := Last100ScavengeDemoState.host_minigame_id_for(str(result["gameId"]))
	if host_id.is_empty():
		return
	if not bool(_reward_binding.get("valid", false)):
		_bunker_delivery_unconfirmed = true
		_end_bunker_delivery()
		return
	_kernel_post_pending = true
	close_button.disabled = true
	if not _sidecar.apply_minigame_reward(host_id, int(result["score"]), _reward_binding):
		_bunker_delivery_unconfirmed = true
		_end_bunker_delivery()


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if _reward_initial_pending:
		_reward_binding = _sidecar.reward_binding(snapshot)
		_reward_initial_pending = false
		return
	if not _kernel_post_pending:
		return
	var command_value: Variant = snapshot.get("command")
	var command: Dictionary = command_value if command_value is Dictionary else {}
	var detail_value: Variant = command.get("detail")
	var detail: Dictionary = detail_value if detail_value is Dictionary else {}
	var rewards: Variant = detail.get("rewards")
	var score: int = int(_last_result["score"])
	var confirmed: bool = _sidecar.reward_confirmed(snapshot, _reward_binding, Last100ScavengeDemoState.HOST_RUIN_ID, score)
	if confirmed:
		Last100ScavengeDemoState.mark_kernel_applied(
			Last100ScavengeDemoState.HOST_RUIN_ID, rewards, score
		)
		_write_input_log(_last_result)
	_bunker_delivery_unconfirmed = not confirmed
	_end_bunker_delivery()


func _on_sidecar_unavailable(_message: String) -> void:
	_reward_initial_pending = false
	if _kernel_post_pending:
		_bunker_delivery_unconfirmed = true
		_end_bunker_delivery()


func _on_sidecar_command_failed(_message: String) -> void:
	if _kernel_post_pending:
		_bunker_delivery_unconfirmed = true
		_end_bunker_delivery()


func _end_bunker_delivery() -> void:
	_kernel_post_pending = false
	close_button.disabled = false
	if not _tutorial_help.is_open():
		close_button.grab_focus()
	_refresh()


func _refresh() -> void:
	var step: int = int(_state["step"])
	var limit: int = int(_state["timeLimit"])
	var resolutions: Array = _state["resolutions"]
	var points := 0
	for i in range(limit):
		var segment := route.get_child(i) as ColorRect
		if i < step:
			var row: Dictionary = resolutions[i]
			points += int(row["points"])
			segment.color = _resolution_color(row, Color("7b807e"))
		else:
			segment.color = Last100ThemeTokens.GOLD if i == step else Color("333a3b")
	if _finished:
		if _android_offline and not _save_error_phase.is_empty():
			_show_offline_save_error()
		else:
			_show_result(limit)
	else:
		_site_kind = str(Last100RuinCrawlRules.current_site(_state)["kind"])
		var site: Array = SITES[_site_kind]
		enter_button.text = "Search site"
		skip_button.text = "Bypass  ·  0"
		_site_color = site[3]
		progress_label.text = "Site %d of %d   ·   %d points" % [step + 1, limit, points]
		status_label.text = site[1]
		site_name.text = site[0]
		site_clue.text = str(site[2])
		if _site_kind != "hazard" and _site_kind != "empty":
			site_clue.text += " Searching adds to your haul. Skipping earns zero."
		reward_label.text = _next_reward(points)
		if step == 0:
			outcome_label.text = "Scout six sites to bring your haul back to the bunker."
	status_label.add_theme_color_override("font_color", _site_color)
	site_art.queue_redraw()


func _show_offline_save_error() -> void:
	_site_kind = "bunker"
	_site_color = COLOR_BAD
	status_label.text = "Expedition not saved"
	site_name.text = "Could not save"
	progress_label.text = "Save required"
	if _save_error_phase == "finish":
		site_clue.text = "No supplies were awarded. Retry saving, or abandon this expedition."
	else:
		site_clue.text = "The expedition could not start. Check storage and retry."
	reward_label.text = ""
	outcome_label.text = ""


func _show_result(limit: int) -> void:
	_site_kind = "bunker"
	_site_color = Last100ThemeTokens.GOLD
	progress_label.text = "%d sites covered   ·   %d points" % [limit, int(_last_result["score"])]
	status_label.text = "Bunker return"
	site_name.text = "Route complete"
	var resources := _resource_line(_last_result["rewards"])
	site_clue.text = "No salvage earned on this run." if resources.is_empty() else "Supplies collected\n%s" % resources
	var finds := PackedStringArray()
	for item in _last_result["itemDrops"]:
		finds.append(str(item["name"]))
	reward_label.text = "" if finds.is_empty() else "Gear recovered\n%s" % ", ".join(finds)
	if _android_offline and _committed_receipt.get("chipDeltas") is Dictionary:
		var changes := PackedStringArray()
		for key in ["air", "water", "food", "power", "gold"]:
			var amount := int(_committed_receipt["chipDeltas"].get(key, 0))
			if amount != 0:
				changes.append("%s %s%d" % [key, "+" if amount > 0 else "", amount])
		if not changes.is_empty():
			reward_label.text = (reward_label.text + "\nApplied to bunker: " + " · ".join(changes)).strip_edges()
	if _kernel_post_pending:
		reward_label.text = (reward_label.text + "\nDelivering supplies to the bunker…").strip_edges()
	elif _bunker_delivery_unconfirmed:
		var delivery_note := "Bunker delivery unconfirmed."
		if not resources.is_empty():
			delivery_note += " Your bag holds the salvage from this run."
		reward_label.text = (reward_label.text + "\n" + delivery_note).strip_edges()
	close_button.text = "Return to bunker"


func _next_reward(points: int) -> String:
	for tier in Last100RuinCrawlRules.GRANT_TABLE:
		var threshold := int(tier["minScore"])
		if points < threshold and threshold > 0:
			return "At %d points\n%s" % [threshold, _resource_line(tier["resources"])]
	return "Top haul secured so far. Finish the route to bring it home."


func _resource_line(rewards: Array) -> String:
	var resources := PackedStringArray()
	for reward in rewards:
		var id: String = reward["resource"]
		resources.append("+%d %s" % [reward["amount"], RESOURCE_NAMES[id]])
	return "  ·  ".join(resources)


func _resolution_color(row: Dictionary, neutral: Color) -> Color:
	if int(row["points"]) > 0:
		return COLOR_OK
	if row["outcome"] == "hazard":
		return COLOR_BAD
	return neutral


func _write_input_log(result: Dictionary) -> void:
	var kernel_ok: bool = Last100ScavengeDemoState.last_applied_to_kernel
	var payload := {
		"gameId": "ruin-crawl",
		"seed": _seed,
		"inputs": _state["inputs"],
		"presentationOnly": not kernel_ok,
		"appliedToKernel": kernel_ok,
		"hostMinigameId": Last100ScavengeDemoState.last_kernel_minigame_id if kernel_ok else "",
		"note": "Written by the Godot ruin-crawl demo.",
		"gdscriptResult": {
			"score": result["score"],
			"rewards": result["rewards"],
			"transcriptDigest": result["transcriptDigest"],
			"resultDigest": result["resultDigest"],
		},
	}
	var file := FileAccess.open("user://ruin_crawl_input_log.json", FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(payload, "\t"))
		file.close()


## Draw the ruin as a shallow cutaway, with each clue visible in the foreground.
func _draw_site() -> void:
	var canvas := site_art
	var frame := canvas.size
	canvas.draw_rect(Rect2(Vector2.ZERO, frame), Color("171e20"))
	var photo := _site_photo(_site_kind)
	if photo:
		var image_size := photo.get_size()
		var scale_factor := maxf(frame.x / image_size.x, frame.y / image_size.y)
		var crop_size := frame / scale_factor
		canvas.draw_texture_rect_region(photo, Rect2(Vector2.ZERO, frame), Rect2((image_size - crop_size) * 0.5, crop_size))
		canvas.draw_rect(Rect2(Vector2.ZERO, frame), Color(0.02, 0.04, 0.04, 0.14))
		canvas.draw_rect(Rect2(Vector2(0, frame.y * 0.78), Vector2(frame.x, frame.y * 0.22)), Color(0.02, 0.03, 0.04, 0.34))
		canvas.draw_rect(Rect2(Vector2.ZERO, frame), _site_color.darkened(0.25), false, 2)
		return
	var scale_factor := minf(frame.x / 480.0, frame.y / 300.0)
	var offset := (frame - Vector2(480, 300) * scale_factor) * 0.5
	canvas.draw_set_transform(offset, 0.0, Vector2.ONE * scale_factor)
	_draw_room(canvas)
	match _site_kind:
		"metal":
			_draw_metal(canvas)
		"wood":
			_draw_wood(canvas)
		"construction-material":
			_draw_repair_yard(canvas)
		"medicine":
			_draw_clinic(canvas)
		"hazard":
			_draw_collapse(canvas)
		"empty":
			_draw_racks(canvas)
		"bunker":
			_draw_bunker(canvas)
	canvas.draw_set_transform(Vector2.ZERO)
	canvas.draw_rect(Rect2(Vector2.ZERO, frame), Color("414645"), false, 1)


func _install_backdrop_art() -> void:
	var margin := get_node_or_null("Margin") as Control
	if margin == null:
		return
	var path := "res://assets/ui/generated/workshop/workshop_bg_aaa.png"
	var tex: Texture2D = load(path) as Texture2D if ResourceLoader.exists(path, "Texture2D") else null
	if tex == null and FileAccess.file_exists(path):
		var img := Image.load_from_file(path)
		if img != null and not img.is_empty():
			tex = ImageTexture.create_from_image(img)
	if tex == null:
		return
	var bg := TextureRect.new()
	bg.name = "RuinBgArt"
	bg.texture = tex
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	bg.modulate = Color(1, 1, 1, 0.18)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)
	move_child(bg, margin.get_index())


func _site_photo(kind: String) -> Texture2D:
	# The Android preset exports all imported resources. The scene can still
	# open with drawn rooms before these optional plates have been imported.
	if not _site_photos.has(kind):
		var path := "res://assets/ui/generated/ruin/%s.jpg" % kind
		# CanvasItem uses the texture after the draw callback returns.
		_site_photos[kind] = load(path) as Texture2D if ResourceLoader.exists(path, "Texture2D") else null
	return _site_photos[kind] as Texture2D


func _draw_room(canvas: Control) -> void:
	var slab := Rect2(48, 47, 384, 171)
	canvas.draw_rect(slab, Color("2c3739"))
	canvas.draw_rect(Rect2(48, 47, 384, 22), Color("354246"))
	canvas.draw_rect(Rect2(48, 187, 384, 31), Color("252f32"))
	for x in [76, 158, 240, 322, 404]:
		canvas.draw_line(Vector2(x, 69), Vector2(x, 187), Color("465154"), 1)
	for y in [101, 146]:
		canvas.draw_line(Vector2(52, y), Vector2(428, y), Color("202a2d"), 2)
	_polygon(canvas, [Vector2(48, 217), Vector2(432, 217), Vector2(463, 256), Vector2(17, 256)], Color("465053"))
	canvas.draw_rect(Rect2(17, 256, 446, 14), Color("0d1416"))
	canvas.draw_line(Vector2(17, 256), Vector2(463, 256), Color("72807c"), 2)
	canvas.draw_rect(Rect2(48, 68, 11, 150), Color("536061"))
	canvas.draw_rect(Rect2(421, 68, 11, 150), Color("536061"))
	for x in [53, 426]:
		for y in [81, 118, 156, 195]:
			canvas.draw_circle(Vector2(x, y), 2, Color("263234"), true, -1.0, true)
	var glow := _site_color
	glow.a = 0.10
	_polygon(canvas, [Vector2(178, 78), Vector2(302, 78), Vector2(392, 229), Vector2(88, 229)], glow)
	canvas.draw_rect(Rect2(177, 69, 126, 11), Color("192327"))
	canvas.draw_rect(Rect2(183, 74, 114, 3), _site_color)


func _draw_metal(canvas: Control) -> void:
	_box(canvas, Rect2(118, 111, 77, 104), 15, Color("52676e"))
	canvas.draw_rect(Rect2(133, 129, 47, 58), Color("19292f"))
	canvas.draw_rect(Rect2(152, 129, 10, 34), _site_color)
	canvas.draw_rect(Rect2(131, 175, 51, 8), Color("697b80"))
	for i in range(3):
		var beam := Rect2(224 + i * 7, 196 - i * 17, 123, 14)
		_box(canvas, beam, 12, _site_color.darkened(0.35))
		canvas.draw_line(beam.position + Vector2(2, 6), beam.position + Vector2(120, 6), Color("2e4a55"), 4)


func _draw_wood(canvas: Control) -> void:
	_box(canvas, Rect2(146, 205, 184, 12), 21, Color("6c5038"))
	for i in range(4):
		var board := Rect2(150 + i * 9, 191 - i * 19, 171 - i * 9, 16)
		_box(canvas, board, 24, Color("ac734c").lerp(_site_color, float(i) * 0.12))
		canvas.draw_line(board.position + Vector2(18, 8), board.position + Vector2(101, 8), Color("674832"), 2)
	for x in [195, 278]:
		canvas.draw_line(Vector2(x + 24, 126), Vector2(x, 143), Color("423e34"), 6)
		canvas.draw_line(Vector2(x, 143), Vector2(x - 9, 206), Color("423e34"), 6)


func _draw_repair_yard(canvas: Control) -> void:
	_draw_crate(canvas, Rect2(126, 159, 92, 59))
	_draw_crate(canvas, Rect2(228, 143, 99, 75))
	_draw_crate(canvas, Rect2(170, 105, 75, 43))


func _draw_crate(canvas: Control, rect: Rect2) -> void:
	_box(canvas, rect, 21, Color("9b814f"))
	canvas.draw_rect(rect.grow(-6), Color("b2955f"), false, 2)
	canvas.draw_line(rect.position + Vector2(6, 6), rect.end - Vector2(6, 6), Color("d7b678"), 5)
	canvas.draw_rect(Rect2(rect.get_center() - Vector2(15, 6), Vector2(30, 12)), Color("303232"))
	canvas.draw_line(rect.get_center() - Vector2(8, 0), rect.get_center() + Vector2(8, 0), _site_color, 2)


func _draw_clinic(canvas: Control) -> void:
	var bench := Color("637f7d")
	canvas.draw_rect(Rect2(138, 184, 9, 34), bench)
	canvas.draw_rect(Rect2(327, 184, 9, 34), bench)
	_box(canvas, Rect2(128, 172, 218, 16), 13, bench)
	canvas.draw_rect(Rect2(226, 109, 32, 13), Color("223c36"), false, 4)
	_box(canvas, Rect2(193, 118, 98, 53), 17, Color("507b68"))
	canvas.draw_rect(Rect2(236, 129, 12, 31), Color("e2f6ec"))
	canvas.draw_rect(Rect2(226, 139, 32, 11), Color("e2f6ec"))


func _draw_collapse(canvas: Control) -> void:
	var crack := PackedVector2Array([Vector2(187, 83), Vector2(211, 100), Vector2(206, 112), Vector2(227, 126)])
	canvas.draw_polyline(crack, Color("10181a"), 4, true)
	_polygon(canvas, [Vector2(109, 218), Vector2(157, 176), Vector2(179, 185), Vector2(239, 120), Vector2(270, 136), Vector2(285, 169), Vector2(339, 218)], Color("6c5651"))
	_polygon(canvas, [Vector2(179, 211), Vector2(220, 184), Vector2(244, 211)], Color("aa7b70"))
	_polygon(canvas, [Vector2(254, 211), Vector2(276, 174), Vector2(299, 188), Vector2(317, 218)], Color("51413e"))
	_polygon(canvas, [Vector2(341, 98), Vector2(378, 161), Vector2(304, 161)], _site_color)
	canvas.draw_rect(Rect2(337, 119, 8, 21), Color("452725"))
	canvas.draw_rect(Rect2(337, 144, 8, 7), Color("452725"))
	canvas.draw_rect(Rect2(93, 227, 294, 10), Color("352b29"))
	for x in range(95, 378, 22):
		canvas.draw_line(Vector2(x, 236), Vector2(x + 9, 228), _site_color, 4)


func _draw_racks(canvas: Control) -> void:
	for x in [122, 245]:
		var rack := Color("7a817c")
		canvas.draw_rect(Rect2(x, 111, 113, 107), rack, false, 5)
		for y in [141, 174, 207]:
			canvas.draw_rect(Rect2(x, y, 113, 5), rack)


func _draw_bunker(canvas: Control) -> void:
	_box(canvas, Rect2(154, 94, 151, 124), 19, Color("65706c"))
	canvas.draw_rect(Rect2(169, 105, 121, 113), Color("202d2e"))
	canvas.draw_rect(Rect2(182, 112, 95, 106), Color("5d685e"))
	canvas.draw_line(Vector2(230, 114), Vector2(230, 217), Color("273432"), 3)
	canvas.draw_rect(Rect2(198, 129, 63, 13), _site_color)
	canvas.draw_rect(Rect2(311, 153, 14, 27), Color("202d2e"))
	canvas.draw_circle(Vector2(318, 161), 4, COLOR_OK, true, -1.0, true)
	_draw_crate(canvas, Rect2(303, 197, 50, 29))


func _box(canvas: Control, front: Rect2, depth: float, color: Color) -> void:
	var left := front.position
	var right := Vector2(front.end.x, front.position.y)
	var bottom := front.end
	var slant := Vector2(depth, -depth * 0.55)
	_polygon(canvas, [left, left + slant, right + slant, right], color.lightened(0.22))
	_polygon(canvas, [right, right + slant, bottom + slant, bottom], color.darkened(0.30))
	canvas.draw_rect(front, color)


func _polygon(canvas: Control, points: Array[Vector2], color: Color) -> void:
	canvas.draw_colored_polygon(PackedVector2Array(points), color)
