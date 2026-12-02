# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-05 is complete as of 2026-12-02. The kernel stores directed relations and scores every option when an actor decides. The journal lists each score, and the clock does not choose. Latest `npm test`: 470 tests, 463 pass, 7 fail (`duration_ms` 27555.6523). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-06 (aging, death, births, and generational succession).

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`.
