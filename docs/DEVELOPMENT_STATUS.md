# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-08C is complete as of 2026-12-02. The kernel now arms an alert and a capped threat director, strikes a wave for pressure plus director level minus the alert, and lets sabotage break a utility link. Repair spends stock and restores integrity up to its maximum. The tick does not strike. The Last 100 host was not changed. Latest `npm test`: 627 tests, 626 pass, 1 fail (`duration_ms` 73740.1229). The failure is the non-hermetic `ollamaFreeKey` test. The Godot spawn tests passed in this run. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-09 (headless harness, balance reports, and a second data pack).

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`. The catalog is 16 factories. SIM-08's host imports the seven Slice A modules (founding-crew, progression, gold, construction, labor, teaching, infrastructure). Refugees, trade, tower-defense, speed, score, disease, weather, government, and events remain tested stubs only.
