# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-08A is complete as of 2026-12-02. The kernel now builds a generic structure, seats a worker, runs it when its utilities are live, and darkens that work when the last path breaks. A second intact path keeps it live. The Last 100 host was not changed. Latest `npm test`: 558 tests, 551 pass, 7 fail (`duration_ms` 42934.8286). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-08B (faction economy, recruitment, risky trade, and admission).

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`. The catalog is 16 factories. SIM-08's host imports the seven Slice A modules (founding-crew, progression, gold, construction, labor, teaching, infrastructure). Refugees, trade, tower-defense, speed, score, disease, weather, government, and events remain tested stubs only.
