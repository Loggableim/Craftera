extends SceneTree

const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const ROOMS := "BunkerShell/Rooms"
const STORAGE := ROOMS + "/room.storage"
const CLASSROOM := ROOMS + "/room.classroom"

func _initialize() -> void:
	call_deferred("_probe")

func _require(condition: bool, message: String) -> bool:
	if not condition:
		printerr("FAIL: ", message)
		quit(1)
	return condition

func _probe() -> void:
	if not _require(not FileAccess.file_exists(Last100RunState.SAVE_PATH), "Use a fresh Godot profile for the legacy-save probe."):
		return
	var scene := BUNKER.instantiate()
	var shell := scene.get_node("BunkerShell")
	scene.remove_child(shell)
	scene.free()
	var bunker := Node3D.new()
	bunker.add_child(shell)
	root.add_child(bunker)

	var starter := bunker.get_node(ROOMS + "/room.generator") as Node3D
	var storage := bunker.get_node(STORAGE) as Node3D
	var workshop := bunker.get_node(ROOMS + "/room.workshop") as Node3D
	var classroom := bunker.get_node(CLASSROOM) as Node3D
	var stock_light := storage.get_node("RoomLight") as OmniLight3D
	var stock_light_energy := stock_light.light_energy
	var stock_light_color := stock_light.light_color
	var hidden := Node3D.new()
	hidden.visible = false
	storage.add_child(hidden)
	var unrelated := Node3D.new()
	unrelated.name = "InhabitantBodies"
	bunker.get_node(ROOMS).add_child(unrelated)

	Last100BunkerBayState.apply_starter_bays(bunker)
	if not _require(starter.get_node("Shell").visible and starter.get_node("Props").visible and starter.get_node("RoomLight").visible, "Startup rooms stay unchanged."):
		return
	if not _require(not unrelated.has_node(Last100BunkerBayState.RIM_NODE_NAME), "Generated room state cannot alter unrelated nodes."):
		return
	var rock := storage.get_node(Last100BunkerBayState.RIM_NODE_NAME) as CSGBox3D
	var stone := rock.material as StandardMaterial3D
	if not _require(rock.visible and rock.size.z > 5.0 and rock.size.x < 8.0 and stone != null
		and stone.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED and stone.albedo_texture is NoiseTexture2D
		and not rock.use_collision and rock.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,
		"Unbuilt space must be full-depth opaque rock within its own bay, with no collision or added shadows."):
		return
	if not _require(not stock_light.visible and not storage.get_node("Shell").visible and not storage.get_node("BayFixtures").visible
		and not storage.get_node("Props").visible, "No floor, lamps, fixtures or props can show before construction."):
		return
	if not _require(not classroom.visible and not classroom.get_node("Props").visible, "Unbuilt Classroom annex must stay hidden."):
		return

	var legacy := FileAccess.open(Last100RunState.SAVE_PATH, FileAccess.WRITE)
	if not _require(legacy != null, "Could not write an isolated legacy save."):
		return
	legacy.store_string(JSON.stringify({"schemaVersion": 1, "built_room_ids": ["room.storage"], "materials": {"wood": 9}}))
	legacy.close()
	var previous := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	if not _require(Last100RunState.load_from_disk(), "Legacy save did not load."):
		return
	Last100BunkerBayState.apply_bay_progress(bunker, Last100RunState.get_built_room_ids())
	if not _require(not rock.visible and stock_light.visible and storage.get_node("Shell").visible and storage.get_node("Props").visible
		and storage.get_node("BayFixtures").visible and not hidden.visible
		and stock_light.light_energy == stock_light_energy and stock_light.light_color == stock_light_color,
		"Legacy constructed rooms display their exact original shell, fixture, prop and light settings."):
		return
	if not _require(workshop.get_node(Last100BunkerBayState.RIM_NODE_NAME).visible and not classroom.visible and
		FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) == previous,
		"A legacy reload opens only built bays and the visual projection must not rewrite its save."):
		return

	Last100BunkerBayState.apply_bay_progress(bunker, ["room.classroom"])
	if not _require(classroom.visible and classroom.get_node("Props").visible and classroom.get_node("RoomLight").visible
		and classroom.get_node("DeckExtension").visible and rock.visible and not stock_light.visible,
		"Authoritative projection opens the Desktop Classroom and restores rock to reverted bays."):
		return
	Last100BunkerBayState.apply_bay_progress(bunker, [])
	if not _require(not classroom.visible and not classroom.get_node("Props").visible and not classroom.get_node("RoomLight").visible
		and rock == storage.get_node(Last100BunkerBayState.RIM_NODE_NAME) and rock.visible,
		"Repeated and older projections do not duplicate rock or leak annex light."):
		return
	print("PASS starter, opaque rock, authored fixtures/lights, legacy save/reload and desktop Classroom")
	quit()
