# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-02 is complete as of 2026-12-02. `simulation/kernel/` applies ordered commands for a deterministic tick, a seeded RNG, stable entity ids, and an append-only journal. Latest `npm test`: 366 tests, 359 pass, 7 fail (`duration_ms` 12466.152). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-03 (resources, needs, health, and invariant tests).
