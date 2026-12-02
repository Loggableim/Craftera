# Live host files

`node scripts/sim-accept.js --write` writes `sim_accept_report.json` here. `node scripts/export-last100-host.js` writes that same file plus `slice_a_host_report.json` and `intro_flow.json`. Those JSON files are gitignored.

Godot's file bridge reads them when the project runs from this disk folder (editor or desktop). The bunker HUD prefers `sim_accept_report.json`, then `slice_a_host_report.json`. It does not spawn Node. If both are absent, the screens fall back to `data/slice_a_host_report.json` and `data/intro_flow_stub.json`. `meets365DaySurvivalGate` in the sim-accept file stays false.

An Android APK does not run Node. It only sees files packed at export time, so a phone build keeps the checked-in stub unless you export again after writing this folder. `playable` stays false either way.

`node scripts/score-last100-minigame.js --in <input-log.json> --write` can write `scavenge_result.json` here. That is a scored mini-game log, not a kernel grant.

The desktop sidecar may write `pending_event.json` when an incident is drawn (`event-draw` or chance-draw on advance). Godot's Incident panel prefers that file when the sidecar is down. Choice tags stay journal/presentation-only (`appliedToKernel` false).
