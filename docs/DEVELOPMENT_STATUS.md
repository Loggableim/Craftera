# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-01 is complete as of 2026-12-02. The kernel is not implemented. Latest `npm test`: 336 tests, 329 pass, 7 fail (`duration_ms` 13615.3891). The 7 failures are Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-02.
