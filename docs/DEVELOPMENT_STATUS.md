# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-08 is complete as of 2026-12-02. A headless host runs the Slice A crew, Gold craft, hydroponics build, labor lock, teaching step, and ventilation power break on the generic kernel. It is not a Godot session. Latest `npm test`: 531 tests, 524 pass, 7 fail (`duration_ms` 15797.4794). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-08A (generic construction, staffing, and utility failures).

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`. The catalog is 16 factories. SIM-08's host imports the seven Slice A modules (founding-crew, progression, gold, construction, labor, teaching, infrastructure). Refugees, trade, tower-defense, speed, score, disease, weather, government, and events remain tested stubs only.
