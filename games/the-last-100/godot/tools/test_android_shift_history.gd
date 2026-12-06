extends SceneTree

func _initialize() -> void:
    call_deferred("_run")

func check(ok: bool, message: String) -> bool:
    if not ok:
        printerr("FAIL: ", message)
        quit(1)
    return ok

func _run() -> void:
    if not check(not FileAccess.file_exists(Last100RunState.SAVE_PATH), "isolated profile must start empty"):
        return
    Last100RunState.reset()
    Last100RunState.set_crew_roster([{ "id": "a", "displayName": "Alice" }, { "id": "b", "displayName": "Bo" }, { "id": "c", "displayName": "Cy" }, { "id": "d", "displayName": "Dee" }], false)
    Last100RunState.set_built_room_ids(["room.hydroponics"])
    Last100RunState.survival_chips_seeded = true
    Last100RunState.survival_chips.power = 72
    Last100RunState.survival_chips.water = 30
    if not check(Last100RunState.set_ventilation_operator("a") and Last100RunState.set_water_treatment_operator("b") and Last100RunState.set_hydroponics_operator("c"), "three distinct assignments"):
        return
    var result := Last100RunState.advance_android_day(1)
    if not check(result.ok and result.shift.active and result.waterShift.active and result.foodShift.active, "all three shifts actually ran"):
        return
    for entry in [["air", "Alice"], ["water", "Bo"], ["food", "Cy"]]:
        var receipt: Dictionary = _receipt(entry[0])
        if not check(receipt.get("operatorNameAtShift", "") == entry[1] and int(receipt.get("day", 0)) == 2, "historical name and day for " + entry[0]):
            return
    if not check(Last100RunState.set_ventilation_operator("d"), "reassign air"):
        return
    Last100RunState.upsert_bewohner({"id":"a", "displayName":"Renamed"})
    if not check(Last100RunState.remove_bewohner("b"), "remove historical operator"):
        return
    Last100RunState.upsert_bewohner({"id":"b", "displayName":"Replacement"})
    if not check(Last100RunState.save() and Last100RunState.load_from_disk(), "save and reload"):
        return
    var presenter = load("res://scripts/presentation_root.gd").new()
    var scene := load("res://scenes/ventilation_view.tscn") as PackedScene
    for entry in [["air", "Alice", "d"], ["water", "Bo", ""], ["food", "Cy", "c"]]:
        var state: Dictionary = presenter._supply_shift_snapshot(entry[0])
        if not check(state.operatorId == entry[2] and state.lastShift.operatorNameAtShift == entry[1] and state.lastShift.day == 2, "current and historical operators separated after reload for " + entry[0]):
            return
        var view = scene.instantiate()
        view.configure_station(entry[0])
        root.add_child(view)
        view.open(state)
        await process_frame
        if not check(view._result.text.contains(entry[1]) and view._result.text.contains("Day 2") and view._result.text.contains("Operator"), "view shows saved operator for " + entry[0]):
            return
        view.queue_free()
    # Old receipts cannot infer historical identity from the current roster.
    var legacy: Dictionary = Last100RunState.flags[Last100RunState.VENTILATION_SHIFT_FLAG]
    legacy.lastDay.erase("operatorNameAtShift")
    Last100RunState.flags[Last100RunState.VENTILATION_SHIFT_FLAG] = legacy
    var old: Dictionary = presenter._supply_shift_snapshot("air")
    if not check(not old.lastShift.has("operatorNameAtShift"), "legacy snapshot must not derive a name"):
        return
    var legacy_view = scene.instantiate()
    root.add_child(legacy_view)
    legacy_view.open(old)
    await process_frame
    if not check(legacy_view._result.text.contains("Last operator unknown") and not legacy_view._result.text.contains("Renamed"), "legacy view must not invent identity"):
        return
    legacy_view.queue_free()
    # A failed write must preserve both saved data and all in-memory receipts.
    var before_flags := Last100RunState.flags.duplicate(true)
    var before_day := Last100RunState.day
    var before_disk := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
    var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
    if not check(DirAccess.make_dir_absolute(temp) == OK, "create isolated failing save fixture"):
        return
    var failed := Last100RunState.advance_android_day(before_day)
    if not check(not failed.ok and failed.reason == "save-failed" and Last100RunState.day == before_day and Last100RunState.flags == before_flags and FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) == before_disk, "save failure rolls back histories and leaves disk unchanged"):
        return
    DirAccess.remove_absolute(temp)
    # Power shortage produces a blocked receipt, never a successful shift.
    Last100RunState.survival_chips.power = 0
    var blocked := Last100RunState.advance_android_day(before_day)
    if not check(blocked.ok and not blocked.shift.active and blocked.shift.airProduced == 0 and blocked.shift.powerSpent == 0, "blocked air shift produces and spends nothing"):
        return
    var blocked_snapshot: Dictionary = presenter._supply_shift_snapshot("air")
    var blocked_view = scene.instantiate()
    root.add_child(blocked_view)
    blocked_view.open(blocked_snapshot)
    await process_frame
    if not check(not blocked_snapshot.lastShift.ran and blocked_view._result.text.contains("Assigned") and not blocked_view._result.text.contains("Last shift ran"), "blocked view describes assignment rather than work"):
        return
    presenter.free()
    print("PASS three shift receipts, reassign/rename/removal/ID reuse, reload, legacy, save rollback, blocked and view")
    quit(0)

func _receipt(station: String) -> Dictionary:
    match station:
        "air": return Last100RunState.ventilation_state().lastDay
        "water": return Last100RunState.water_treatment_state().lastDay
        _: return Last100RunState.hydroponics_state().lastDay
