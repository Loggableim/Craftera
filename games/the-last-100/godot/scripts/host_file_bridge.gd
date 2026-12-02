class_name Last100HostFileBridge
extends RefCounted
## godot-presentation file bridge.
## Prefers JSON written by the Node export helper, then the checked-in stub.
## Does not spawn Node. playable stays false. Not a playable game.

const LIVE_HOST := "res://data/live/slice_a_host_report.json"
const STUB_HOST := "res://data/slice_a_host_report.json"
const LIVE_CREW := "res://data/live/intro_flow.json"
const STUB_CREW := "res://data/intro_flow_stub.json"


static func load_host_report() -> Dictionary:
	return _load(LIVE_HOST, STUB_HOST, "slice_a_host_report.json", "host")


static func load_crew() -> Dictionary:
	return _load(LIVE_CREW, STUB_CREW, "intro_flow.json", "crew")


static func _load(live_path: String, stub_path: String, file_name: String, kind: String) -> Dictionary:
	var env_dir := OS.get_environment("LAST100_HOST_DIR").strip_edges()
	if env_dir != "":
		var from_env := _read_json(env_dir.path_join(file_name))
		if from_env is Dictionary:
			return _hit(from_env, env_dir.path_join(file_name), true, kind)
	var live := _read_json(live_path)
	if live is Dictionary:
		return _hit(live, live_path, true, kind)
	var stub := _read_json(stub_path)
	if stub is Dictionary:
		return _hit(stub, stub_path, false, kind)
	return {
		"ok": false,
		"live": false,
		"playable": false,
		"path": "",
		"data": {},
		"label": "JS bridge missing. No host JSON. Not a playable game." if kind == "host" else "JS bridge missing. No intro-flow stub. Not a live crew accept.",
	}


static func _hit(data: Dictionary, path: String, live: bool, kind: String) -> Dictionary:
	var label := ""
	if kind == "host":
		if live:
			label = "Host file loaded. playable false. Godot did not call Node. Not a live simulation."
		else:
			label = "JS bridge missing. Checked-in Slice A host report. Not a live simulation."
	elif live:
		label = "Host file loaded for %s. playable false. Not a live accept." % str(data.get("templateId", "—"))
	else:
		label = "JS bridge missing. Checked-in intro-flow stub for %s. Not a live accept." % str(data.get("templateId", "—"))
	return {
		"ok": true,
		"live": live,
		"playable": false,
		"path": path,
		"data": data,
		"label": label,
	}


static func _read_json(path: String):
	if path == "" or not FileAccess.file_exists(path):
		return null
	var parsed = JSON.parse_string(FileAccess.get_file_as_string(path))
	if parsed is Dictionary:
		return parsed
	return null
