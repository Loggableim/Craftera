# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-06 is complete as of 2026-12-02. The kernel records age, birth, death, and succession. A role passes only from a dead holder to a living descendant, and the clock does not age anyone. Latest `npm test`: 489 tests, 482 pass, 7 fail (`duration_ms` 27718.7577). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-07 (versioned save/load and deterministic replay).

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`.
