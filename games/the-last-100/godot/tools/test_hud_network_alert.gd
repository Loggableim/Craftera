extends SceneTree

const HUD := preload("res://scenes/hud.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	var hud := HUD.instantiate()
	root.add_child(hud)
	# Exact HUD projection from the fresh Redmi file-bridge report.
	var offline := {"chips":{"hud.chip.power":72,"hud.chip.air":1}, "alerts":[{"text":"e2 power dark", "severity":"critical"}]}
	var original := offline.duplicate(true)
	hud.apply_snapshot(offline)
	var message := hud.find_child("Message", true, false) as Label
	if message == null or message.text != "Power network: a system is unpowered." or hud.get_snapshot() != original:
		_fail("Offline entity alert must be readable without changing the snapshot.")
		return
	var embedded: Variant = JSON.parse_string(Last100HostFileBridge.EMBEDDED_HOST_JSON)
	if not embedded is Dictionary or not embedded.has("hud"):
		_fail("Embedded bridge fixture is invalid.")
		return
	var desktop: Dictionary = embedded.hud
	hud.set_sidecar_controls(true, false, 42, "sidecar")
	hud.apply_snapshot(desktop)
	if message.text != "Ventilation has lost power.":
		_fail("Desktop's named ventilation alert must name its actual system.")
		return
	hud.apply_snapshot({"alerts":[{"text":"e99 power dark", "severity":"critical"}]})
	if message.text != "Power network: a system is unpowered.":
		_fail("Unknown entities must not be assigned a room.")
		return
	hud.apply_snapshot({"alerts":[{"text":"e2 power dark", "severity":"caution"}, {"text":"FIRE — Ventilation", "severity":"critical"}]})
	if message.text != "FIRE — Ventilation":
		_fail("Critical fire must retain its priority and text.")
		return
	hud.apply_snapshot({"alerts":[{"text":"e2 power dark", "severity":"critical"}, {"text":"FIRE — Ventilation", "severity":"critical"}]})
	if message.text != "Power network: a system is unpowered.":
		_fail("Equal severity must preserve original order.")
		return
	hud.apply_snapshot({"alerts":[{"text":"FIRE — Ventilation", "severity":"critical"}, {"text":"e2 power dark", "severity":"critical"}]})
	if message.text != "FIRE — Ventilation":
		_fail("A leading critical fire must remain selected at equal severity.")
		return
	hud.apply_snapshot({"alerts":["e2 power dark"]})
	if message.text != "Power network: a system is unpowered.":
		_fail("String alerts must also be readable.")
		return
	hud.apply_snapshot({"alerts":["Unrelated warning"]})
	if message.text != "Unrelated warning":
		_fail("Other warnings must remain unchanged.")
		return
	print("PASS: offline and desktop alert wording, snapshot, priority and fire")
	hud.queue_free()
	quit(0)
