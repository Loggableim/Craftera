# Live host files

`node scripts/export-last100-host.js` writes `slice_a_host_report.json` and `intro_flow.json` here. Those JSON files are gitignored.

Godot's file bridge reads them when the project runs from this disk folder (editor or desktop). It does not spawn Node. If the files are absent, the screens fall back to `data/slice_a_host_report.json` and `data/intro_flow_stub.json`.

An Android APK does not run Node. It only sees files packed at export time, so a phone build keeps the checked-in stub unless you export again after writing this folder. `playable` stays false either way.

`node scripts/score-last100-minigame.js --in <input-log.json> --write` can write `scavenge_result.json` here. That is a scored mini-game log, not a kernel grant.
