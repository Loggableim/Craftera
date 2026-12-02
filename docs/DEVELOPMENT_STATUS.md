# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-07 is complete as of 2026-12-02. The kernel saves a versioned document of the world and journal, reloads only format 1 and schema 5, and replays command batches to the same state hash. It does not write files. Latest `npm test`: 510 tests, 503 pass, 7 fail (`duration_ms` 15160.893). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-08 (The Last 100 headless scenario).

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`.
