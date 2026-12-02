# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-10 file-bridge plus Node bridge smoke is in as of 2026-12-02. `node scripts/sim-accept.js --write` stores `games/the-last-100/godot/data/live/sim_accept_report.json`. `node scripts/smoke-last100-bridge.js` proves sidecar HTTP + file export chips + advance/accept-crew without requiring Godot; optional headless Godot load passed on this machine. Godot does not spawn Node. `meets365DaySurvivalGate` stays false. Focused bridge suite: 16 pass, 0 fail, `duration_ms` 8294.7741. Playable Godot UI is still open. Early authoring tools are Codex and OpenCode Go only.

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`. The catalog is 16 factories. SIM-08's host imports the seven Slice A modules (founding-crew, progression, gold, construction, labor, teaching, infrastructure). Refugees, trade, tower-defense, speed, score, disease, weather, government, and events remain tested stubs only.
