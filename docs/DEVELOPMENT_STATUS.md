# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-10 file-bridge slice is in as of 2026-12-02. `node scripts/sim-accept.js --write` stores `games/the-last-100/godot/data/live/sim_accept_report.json`. `node scripts/export-last100-host.js` writes that file too. When the sidecar is down, the bunker HUD loads it and applies the HUD chips and the broken power edge. Godot does not spawn Node. `meets365DaySurvivalGate` stays false. Focused tests: 8 pass, 0 fail, `duration_ms` 3990.5483. Playable UI is still open. Early authoring tools are Codex and OpenCode Go only.

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`. The catalog is 16 factories. SIM-08's host imports the seven Slice A modules (founding-crew, progression, gold, construction, labor, teaching, infrastructure). Refugees, trade, tower-defense, speed, score, disease, weather, government, and events remain tested stubs only.
