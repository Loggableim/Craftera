# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-03 is complete as of 2026-12-02. The kernel accounts for resource inventories, needs, and health: nonnegative stock, explicit production and consumption, bounded stats, reference checks, and atomic command batches. Latest `npm test`: 433 tests, 426 pass, 7 fail (`duration_ms` 8215.531). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-04 (skills, knowledge, teaching, records, prerequisites, and knowledge-loss tests).
