class_name Last100HostFileBridge
extends RefCounted
## godot-presentation file bridge.
## Prefers JSON written by the Node export helper, then packed files, then
## embedded stubs (Android FileAccess on loose assets/ JSON is unreliable).
## Does not spawn Node. playable stays false. Not a playable game.

const LIVE_SIM := "res://data/live/sim_accept_report.json"
const LIVE_HOST := "res://data/live/slice_a_host_report.json"
const STUB_HOST := "res://data/slice_a_host_report.json"
const LIVE_CREW := "res://data/live/intro_flow.json"
const STUB_CREW := "res://data/intro_flow_stub.json"

## Checked-in Slice A host report (seed 1). Kept in-script so Android APK HUD works
## even when packed loose JSON under assets/ is not readable via FileAccess.
const EMBEDDED_HOST_JSON := """{
  "bridge": "missing",
  "playable": false,
  "godotCallsNode": false,
  "seed": 1,
  "tick": 41,
  "note": "Embedded Slice A host report for seed 1. Godot does not spawn Node. Not a live simulation.",
  "hud": {
    "chips": {
      "hud.chip.food": 16,
      "hud.chip.water": 16,
      "hud.chip.power": 72,
      "hud.chip.air": 0,
      "hud.chip.gold": 60
    },
    "resources": {
      "food": 16,
      "water": 16,
      "power": 72,
      "oxygen": 0,
      "gold": 60
    },
    "alerts": [
      { "text": "room.ventilation power dark", "severity": "critical" }
    ]
  },
  "overlay": {
    "edges": [
      {
        "from": "room.generator",
        "to": "room.ventilation",
        "network": "power",
        "broken": true
      }
    ]
  }
}"""

const EMBEDDED_CREW_JSON := """{
  "bridge": "missing",
  "playable": false,
  "godotCallsNode": false,
  "source": "intro-flow-shape",
  "seed": 1,
  "templateId": "crew.shape.mixed",
  "ok": true,
  "pointsRemaining": 2,
  "crewSize": 8,
  "capacity": 100,
  "budget": 100,
  "creationPointsAreNotGold": true,
  "members": [
    { "archetype": "expert", "count": 2 },
    { "archetype": "generalist", "count": 6 }
  ],
  "note": "Embedded intro-flow crew accept for seed 1. Godot does not call Node. Not a live accept."
}"""


static func load_host_report() -> Dictionary:
	var env_dir := OS.get_environment("LAST100_HOST_DIR").strip_edges()
	if env_dir != "":
		var sim_env: Variant = _read_json(env_dir.path_join("sim_accept_report.json"))
		if sim_env is Dictionary and _host_hud(sim_env):
			return _hit(sim_env as Dictionary, env_dir.path_join("sim_accept_report.json"), true, "host")
	var sim_live: Variant = _read_json(LIVE_SIM)
	if sim_live is Dictionary and _host_hud(sim_live):
		return _hit(sim_live as Dictionary, LIVE_SIM, true, "host")
	return _load(LIVE_HOST, STUB_HOST, "slice_a_host_report.json", "host")


static func _host_hud(parsed: Variant) -> bool:
	if not (parsed is Dictionary):
		return false
	var hud_raw: Variant = (parsed as Dictionary).get("hud", null)
	if not (hud_raw is Dictionary):
		return false
	var chips_raw: Variant = (hud_raw as Dictionary).get("chips", null)
	return chips_raw is Dictionary and not (chips_raw as Dictionary).is_empty()


static func load_crew() -> Dictionary:
	return _load(LIVE_CREW, STUB_CREW, "intro_flow.json", "crew")


static func _load(live_path: String, stub_path: String, file_name: String, kind: String) -> Dictionary:
	var env_dir := OS.get_environment("LAST100_HOST_DIR").strip_edges()
	if env_dir != "":
		var from_env: Variant = _read_json(env_dir.path_join(file_name))
		if _usable(from_env, kind):
			return _hit(from_env as Dictionary, env_dir.path_join(file_name), true, kind)
	var live: Variant = _read_json(live_path)
	if _usable(live, kind):
		return _hit(live as Dictionary, live_path, true, kind)
	var stub: Variant = _read_json(stub_path)
	if _usable(stub, kind):
		return _hit(stub as Dictionary, stub_path, false, kind)
	# Always-available in-script Slice A numbers (Android FileAccess miss).
	var embedded: Variant = _embedded(kind)
	if embedded is Dictionary:
		return _hit(embedded as Dictionary, "embedded:%s" % kind, false, kind)
	return {
		"ok": false,
		"live": false,
		"playable": false,
		"path": "",
		"data": {},
		"label": "JS bridge missing. No host JSON. Not a playable game." if kind == "host" else "JS bridge missing. No intro-flow stub. Not a live crew accept.",
	}


static func _usable(parsed: Variant, kind: String) -> bool:
	if not (parsed is Dictionary):
		return false
	if kind == "host":
		return _host_hud(parsed)
	var data: Dictionary = parsed as Dictionary
	return data.has("crewSize") or data.has("members") or data.has("pointsRemaining")


static func _embedded(kind: String) -> Variant:
	var raw := EMBEDDED_HOST_JSON if kind == "host" else EMBEDDED_CREW_JSON
	var parsed: Variant = JSON.parse_string(raw)
	if parsed is Dictionary:
		return parsed
	return null


static func _hit(data: Dictionary, path: String, live: bool, kind: String) -> Dictionary:
	var label := ""
	if kind == "host" and path.ends_with("sim_accept_report.json"):
		label = "Sim-accept report loaded. playable false. Godot did not call Node. Not a 365-day survival run."
	elif kind == "host":
		if live:
			label = "Host file loaded. playable false. Godot did not call Node. Not a live simulation."
		elif path.begins_with("embedded:"):
			label = "Embedded Slice A host. Food 16 Water 16 Power 72 Air 0 Gold 60. Not a live simulation."
		else:
			label = "JS bridge missing. Checked-in Slice A host report. Not a live simulation."
	elif live:
		label = "Host file loaded for %s. playable false. Not a live accept." % str(data.get("templateId", "—"))
	elif path.begins_with("embedded:"):
		label = "Embedded intro-flow stub for %s. playable false. Not a live accept." % str(data.get("templateId", "—"))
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
	var file := FileAccess.open(path, FileAccess.READ)
	if file != null:
		var contents := file.get_as_text()
		file.close()
		if contents != "":
			return contents
	if FileAccess.file_exists(path):
		var as_string := FileAccess.get_file_as_string(path)
		if as_string != "":
			return as_string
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
