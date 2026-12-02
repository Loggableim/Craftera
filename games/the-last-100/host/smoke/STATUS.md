# Host↔presentation bridge smoke

Status: Node proof for SIM-10 bridge wiring. **Not** a finished playable Godot UI.

## What it proves

- Desktop sidecar HTTP (`/health`, `/snapshot`, resume, advance, accept-crew) returns positive food/water/power/gold HUD chips and moves tick. Air/oxygen may already be 0 after Slice A drain.
- File export writes `sim_accept_report.json` with positive food/water/power/gold HUD chips for the Godot file bridge.
- Optional headless Godot project load is attempted when a binary is found under `%USERPROFILE%\craftera-tools\godot\` or `GODOT_BIN`. Failure there does **not** fail the smoke unless `--require-godot` is set.

## What it does not prove

- Playable Godot vertical slice (crew → bunker → jobs → trade → defense loop).
- Android embedded live authority (phone APK stays on stubs / presentation clock).
- `meets365DaySurvivalGate` (stays false).
- Godot spawning Node (it does not).

## Run

From repo root:

```powershell
node scripts/smoke-last100-bridge.js
node --test tests/theLast100BridgeSmoke.test.js
```

Skip optional Godot: `node scripts/smoke-last100-bridge.js --skip-godot`
