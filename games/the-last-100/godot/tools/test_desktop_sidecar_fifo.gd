extends SceneTree

var seen: Array = []
var failure := ""

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var client := Last100HostSidecarClient.new()
	client.fetch_snapshot_on_ready = false
	root.add_child(client)
	client._http.timeout = 0.0
	client.snapshot_received.connect(func(snapshot): seen.append(int(snapshot.get("qaSequence", -1))))
	client.sidecar_unavailable.connect(func(message): failure = message)
	client.refresh_snapshot()
	client.refresh_snapshot()
	var deadline := Time.get_ticks_msec() + 12000
	while seen.size() < 2 and failure.is_empty() and Time.get_ticks_msec() < deadline:
		await process_frame
		OS.delay_msec(5)
	if seen != [1, 2] or not failure.is_empty():
		push_error("FAIL actual client FIFO: %s %s" % [seen, failure])
		quit(1)
		return
	print("PASS real sidecar client FIFO after deliberately delayed first response")
	quit(0)
