extends SceneTree

const BUNKER := preload("res://scenes/bunker_cutaway.tscn")

func _initialize() -> void:
	call_deferred("_probe")

func _require(ok: bool, message: String) -> bool:
	if not ok:
		printerr("FAIL: ", message)
		quit(1)
	return ok

func _steps_reach(stairs: Node3D, low: float, high: float) -> bool:
	var minimum := INF
	var maximum := -INF
	var count := 0
	for child in stairs.get_children():
		if child is CSGBox3D:
			var box := child as CSGBox3D
			var y := box.global_position.y
			minimum = minf(minimum, y - box.size.y * 0.5)
			maximum = maxf(maximum, y + box.size.y * 0.5)
			count += 1
	return count >= 4 and absf(minimum - low) < 0.8 and absf(maximum - high) < 0.8

func _probe() -> void:
	var source := BUNKER.instantiate()
	var shell := source.get_node("BunkerShell") as Node3D
	var rig := source.get_node("CameraRig") as Node3D
	source.remove_child(shell)
	source.remove_child(rig)
	source.free()
	var bunker := Node3D.new()
	bunker.add_child(shell)
	bunker.add_child(rig)
	root.add_child(bunker)
	var rooms := shell.get_node("Rooms")
	var starter := rooms.get_node("room.generator") as Node3D
	var original_room_transform := starter.transform
	var original_room_count := rooms.get_child_count()
	var surface := shell.get_node("SurfaceLandscape") as Node3D
	var rock := shell.get_node("RockOverburden") as Node3D
	var frame := shell.get_node("SteelFrame") as CSGBox3D
	var lower_rail := shell.get_node("CorridorRail") as CSGBox3D
	var upper_rail := shell.get_node("CorridorRailUpper") as CSGBox3D
	var original_surface := surface.transform
	var original_rock := rock.transform
	var original_frame := frame.transform
	var original_frame_size := frame.size
	var original_lower_rail := lower_rail.transform
	var original_upper_rail := upper_rail.transform
	var original_lower_size := lower_rail.size
	var original_upper_size := upper_rail.size
	var floor := shell.get_node_or_null("FloorExpansion") as Node3D
	if not _require(floor != null, "Missing dedicated floor projection outside Rooms."):
		return
	var lower := floor.get_node_or_null("StairsLower") as Node3D
	var upper := floor.get_node_or_null("StairsUpper") as Node3D
	var deck := floor.get_node_or_null("UpperDeck") as Node3D
	if not _require(lower != null and upper != null and deck != null, "Missing stair flights or upper deck."):
		return
	Last100BunkerBayState.apply_floor_expansion(bunker, false)
	if not _require(not floor.visible and surface.transform == original_surface and rock.transform == original_rock, "Closed projection must keep the authored bunker."):
		return
	Last100BunkerBayState.apply_floor_expansion(bunker, true)
	if not _require(floor.visible and surface.position.y > original_surface.origin.y and rock.position.y > original_rock.origin.y, "Open level must clear the surface and overburden."):
		return
	if not _require(_steps_reach(lower, -0.45, 4.72) and _steps_reach(upper, 4.72, 9.92), "Both flights must physically reach their deck heights."):
		return
	if not _require(absf(deck.global_position.y - 9.92) < 0.8, "The top flight must meet the upper deck."):
		return
	if not _require(lower_rail.position.x + lower_rail.size.x * 0.5 <= 18.0 and upper_rail.position.x + upper_rail.size.x * 0.5 <= 18.0, "Existing railings must leave a passage to the stairs."):
		return
	if not _require(rooms.get_child_count() == original_room_count and starter.transform == original_room_transform, "Floor projection must not move or add existing rooms."):
		return
	var opened_surface := surface.transform
	var opened_rock := rock.transform
	var opened_frame := frame.transform
	var opened_size := frame.size
	Last100BunkerBayState.apply_floor_expansion(bunker, true)
	if not _require(surface.transform == opened_surface and rock.transform == opened_rock and frame.transform == opened_frame and frame.size == opened_size, "Repeated open must not accumulate geometry offsets."):
		return
	if not _require(rig.has_method("set_floor_expanded"), "Camera must expose expanded-floor bounds."):
		return
	rig.call("set_floor_expanded", true)
	rig.call("pan_by", Vector2(0, 100))
	var open_target := rig.get("_pan_target") as Vector3
	if not _require(open_target.y > (rig.get("pan_max") as Vector2).y, "Camera must pan higher when the floor is open."):
		return
	var cam := rig.get_node("Camera3D") as Camera3D
	root.size = Vector2i(1080, 490)
	await process_frame
	rig.position = Vector3(20, 9, 32)
	rig.rotation_degrees = Vector3(-4, 5, 0)
	cam.size = 19.5
	rig.force_update_transform()
	var lower_screen := cam.unproject_position(Vector3(20, -0.45, 4.25))
	var landing_screen := cam.unproject_position(Vector3(20, 4.72, 4.25))
	var upper_screen := cam.unproject_position(Vector3(20, 9.92, 4.25))
	var room_screen := cam.unproject_position((floor.get_node("EmptyBayBack") as Node3D).global_position)
	var viewport_size := get_root().get_visible_rect().size
	print("Projection viewport ", viewport_size, " room ", room_screen, " stairs ", lower_screen, " / ", landing_screen, " / ", upper_screen)
	for world_point in [Vector3(10.5, 9.95, -3), Vector3(17.5, 9.95, -3), Vector3(10.5, 14.05, -3), Vector3(17.5, 14.05, -3)]:
		var point := cam.unproject_position(world_point) * Vector2(1080.0 / viewport_size.x, 490.0 / viewport_size.y)
		print("ROOM CORNER 1080x490 ", world_point, " => ", point)
		if not _require(point.x >= 0 and point.x <= 1080 and point.y >= 0 and point.y <= 490, "Every upper-room corner must be in the mobile frame."):
			return
	var height := viewport_size.y
	if not _require(lower_screen.y > landing_screen.y and landing_screen.y > upper_screen.y and upper_screen.y >= 0 and lower_screen.y <= height, "Camera projection must frame the continuous lower-to-upper connection."):
		return
	if not _require(room_screen.x >= 0 and room_screen.x <= viewport_size.x and room_screen.y >= 0 and room_screen.y <= height, "The same camera must frame the new room place and connection."):
		return
	Last100BunkerBayState.apply_floor_expansion(bunker, false)
	rig.call("set_floor_expanded", false)
	var closed_target := rig.get("_pan_target") as Vector3
	if not _require(not floor.visible and surface.transform == original_surface and rock.transform == original_rock and frame.transform == original_frame and frame.size == original_frame_size, "Closing restores surface and frame exactly."):
		return
	if not _require(lower_rail.transform == original_lower_rail and upper_rail.transform == original_upper_rail and lower_rail.size == original_lower_size and upper_rail.size == original_upper_size, "Closing restores both original railings."):
		return
	if not _require(closed_target.y <= (rig.get("pan_max") as Vector2).y, "Closing must clamp camera to its original Y limit."):
		return
	print("PASS: reversible floor projection, connected stairs, clear railing, rooms and camera bounds")
	quit(0)
