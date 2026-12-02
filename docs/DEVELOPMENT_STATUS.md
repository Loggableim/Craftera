# Development status

Canonical simulation status: [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md).

SIM-04 is complete as of 2026-12-02. The kernel records skill proficiency, prerequisites, teaching, and knowledge records. Forgetting a level disables actions that need it. The level comes back only from an explicit grant, teach, or study, not from the clock. Latest `npm test`: 454 tests, 447 pass, 7 fail (`duration_ms` 9272.7813). The 7 failures are unchanged: Godot process spawn (`ENOENT`) and the non-hermetic `ollamaFreeKey` test. That Ollama failure is not in scope to fix by adding vendors. Early authoring tools are Codex and OpenCode Go only. Next package: SIM-05 (relationships and explainable autonomous NPC decisions).

The Last 100 Slice A game-rules layer now has host-agnostic `create*Rules` factories under `games/the-last-100/rules/` plus a headless smoke harness. They consume the content pack as data, stay unplayable, and do not bind the kernel. See `games/the-last-100/rules/STATUS.md`.
