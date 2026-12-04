# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).
Binding list of all open points, blockers, and evidence: [`PERSISTENT_GOAL.md`](PERSISTENT_GOAL.md).

Measured 2026-12-05 on Node v22.22.3, Windows 10: `node --test "tests/**/*.test.js"` → **699 tests, 699 pass, 0 fail, `duration_ms` 19481.4865**. Godot 4.7.1 is installed at `%USERPROFILE%\craftera-tools\godot\`; the adapter resolves it without a `PATH` entry. The former non-hermetic `ollamaFreeKey` test is fixed. The desktop sidecar now exposes live trade, refugee/sabotage, defense/repair, and save/load commands on the same kernel; the Godot panels for those commands are still open.

SIM-10 file-bridge plus Node bridge smoke is in as of 2026-12-02. `node scripts/sim-accept.js --write` stores `games/the-last-100/godot/data/live/sim_accept_report.json`. `node scripts/smoke-last100-bridge.js` proves sidecar HTTP + file export chips + advance/accept-crew without requiring Godot; optional headless Godot load passed on this machine. Godot does not spawn Node. `meets365DaySurvivalGate` stays false in the seeded HUD file. Focused bridge suite: 16 pass, 0 fail, `duration_ms` 8294.7741.

The Last 100 Slice A game-rules layer has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. The host loads the content pack, creates residents, crafts Gold, builds hydroponics, auto-fills and locks a job, teaches, evaluates the power edge, and records the outcomes in the generic kernel. The catalog is 16 factories. SIM-08's host imports seven Slice A modules (founding-crew, progression, gold, construction, labor, teaching, infrastructure). Refugees, trade, tower-defense, speed, score, disease, weather, government, and events remain tested rules/stubs; the live sidecar does not expose trade, refugees, defense, or save/load yet. Playable Godot UI and the full editor playthrough smoke remain open — SIM-10 is not complete.
