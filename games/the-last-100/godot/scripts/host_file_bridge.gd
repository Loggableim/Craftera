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
		var from_env: Variant = _read_json(env_dir.path_join(file_name))
		if from_env is Dictionary:
			return _hit(from_env as Dictionary, env_dir.path_join(file_name), true, kind)
	var live: Variant = _read_json(live_path)
	if live is Dictionary:
		return _hit(live as Dictionary, live_path, true, kind)
	var stub: Variant = _read_json(stub_path)
	if stub is Dictionary:
		return _hit(stub as Dictionary, stub_path, false, kind)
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


## Prefer opening over FileAccess.file_exists — on Android packed res://
## files, file_exists can return false even when the file is readable.
static func _read_json(path: String) -> Variant:
	if path == "":
		return null
	var text := _read_text(path)
	if text == "":
		return null
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Dictionary:
		return parsed
	return null


static func _read_text(path: String) -> String:
	# 1) Direct open (works for packed res:// on Android when file_exists lies).
	var file := FileAccess.open(path, FileAccess.READ)
	if file != null:
		var contents := file.get_as_text()
		file.close()
		if contents != "":
			return contents
	# 2) get_file_as_string as a second path for editor / desktop.
	if FileAccess.file_exists(path):
		var as_string := FileAccess.get_file_as_string(path)
		if as_string != "":
			return as_string
	# 3) ResourceLoader for any imported/packed text resource edge cases.
	if ResourceLoader.exists(path):
		var res: Resource = ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_REUSE)
		if res is JSON:
			var json_res := res as JSON
			var data: Variant = json_res.data
			if data is Dictionary or data is Array:
				return JSON.stringify(data)
			if typeof(data) == TYPE_STRING:
				return str(data)
	return ""
