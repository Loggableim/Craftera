extends SceneTree

class FakeClient extends Node:
	var connected := true
	var posts: Array[Dictionary] = []
	var refreshes := 0
	func is_desktop() -> bool:
		return true
	func refresh_snapshot() -> void:
		refreshes += 1
	func post_command(type: String, payload: Dictionary) -> void:
		posts.append({"type": type, "payload": payload})

func _initialize() -> void:
	call_deferred("_run")

func _require(condition: bool, message: String) -> bool:
	if not condition:
		printerr("FAIL: ", message)
		quit(1)
	return condition

func _run() -> void:
	root.size = Vector2i(1100, 600)
	var scene := load("res://scenes/desktop_recruitment.tscn") as PackedScene
	if not _require(scene != null, "Recruitment dialog scene is missing"):
		return
	var dialog: Variant = scene.instantiate()
	root.add_child(dialog)
	var client := FakeClient.new()
	root.add_child(client)
	dialog._client = client
	dialog._bunker_id = "bunker-a"
	var snapshot := {
		"bunkerId": "bunker-a", "recruitment": {"bunkerId": "bunker-a", "options": [
			{"groupSize": 1, "available": true, "living": 98, "capacity": 100, "requiredSupplies": {"food": 99, "water": 99}},
			{"groupSize": 2, "available": true, "living": 98, "capacity": 100, "requiredSupplies": {"food": 100, "water": 100}},
			{"groupSize": 3, "available": false, "code": "over-capacity", "reason": "There is not enough room for the invited group."},
		]}
	}
	dialog._sync(snapshot)
	dialog.popup_centered(Vector2i(460, 350))
	await create_timer(0.05).timeout
	if not _require(dialog.visible and dialog.size.y <= 450, "Invitation options must fit the desktop viewport"):
		return
	if not _require(not dialog._buttons[0].disabled and not dialog._buttons[1].disabled and dialog._buttons[2].disabled, "Only host-approved group sizes should be enabled"):
		return
	if not _require(dialog._details[1].text.contains("100 food") and dialog._details[2].text.contains("not enough room"), "The host supply threshold and visible denial reason are needed"):
		return
	dialog._buttons[1].pressed.emit()
	dialog._buttons[0].pressed.emit()
	if not _require(client.posts == [{"type": "invite-travelers", "payload": {"expectedBunkerId": "bunker-a", "groupSize": 2}}], "An in-flight invitation must suppress duplicate clicks"):
		return
	dialog._failed("The connection was interrupted.")
	if not _require(dialog._buttons[0].disabled and not dialog.refresh.disabled, "Failure should disable offers but allow a refresh"):
		return
	dialog.refresh.pressed.emit()
	if not _require(client.refreshes == 1 and client.posts.size() == 1, "Reconnect may refresh state and must never retry the invite"):
		return
	var wrong_bunker := snapshot.duplicate(true)
	wrong_bunker["bunkerId"] = "bunker-b"
	wrong_bunker["recruitment"]["bunkerId"] = "bunker-b"
	dialog._sync(wrong_bunker)
	if not _require(dialog._buttons[0].disabled and dialog.status.text.contains("Bunker changed"), "A response for another bunker must close off stale invitations"):
		return
	# A bunker change locks the old panel; a new scene represents reopening.
	dialog.queue_free()
	await process_frame
	dialog = scene.instantiate()
	root.add_child(dialog)
	dialog._client = client
	dialog._bunker_id = "bunker-a"
	dialog._sync(snapshot)
	dialog._buttons[1].pressed.emit()
	var accepted := snapshot.duplicate(true)
	accepted["command"] = {"type": "invite-travelers", "detail": {"groupSize": 2, "occurrenceId": "recruit-1"}}
	accepted["pendingEvent"] = {"eventId": "event.refugee-at-door", "occurrenceId": "recruit-1"}
	accepted["recruitment"]["options"] = [
		{"groupSize": 1, "available": false, "reason": "Resolve the current arrival first."},
		{"groupSize": 2, "available": false, "reason": "Resolve the current arrival first."},
		{"groupSize": 3, "available": false, "reason": "Resolve the current arrival first."},
	]
	dialog._sync(accepted)
	if not _require(dialog.status.text.contains("Invitation confirmed") and dialog.status.text.contains("Incident") and dialog._buttons[1].disabled, "A confirmed invitation must point to the existing Incident, with the invitation locked"):
		return
	print("PASS recruitment sizes, thresholds, denial, duplicate guard, reconnect and incident confirmation")
	quit()
