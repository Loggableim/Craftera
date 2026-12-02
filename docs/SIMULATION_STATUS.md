# Simulation development status

Last updated: 2026-12-02. This file records measured state. Checkboxes in `docs/SIMULATION_GOAL.md` are updated only for packages verified here.

## Current milestone

SIM-01 complete. Next package is SIM-02: deterministic clock, seeded RNG, entities, commands, and event journal under `simulation/kernel/`.

## Completed and verified

| Package | Evidence |
| --- | --- |
| SIM-01 | Audit below. Decision: `docs/adr/ADR-SIM-001-simulation-kernel.md` (also indexed as D-006 in `docs/DECISIONS.md`). Executable contract: `simulation/contract.js`, covered by `tests/simulationContract.test.js` (7 tests, all passing inside `npm test`). |

The kernel directory `simulation/kernel/` is intentionally absent. No bunker rules are implemented.

## Pending work packages

SIM-02 through SIM-15 in `docs/SIMULATION_GOAL.md`. SIM-13, SIM-14, and SIM-15 stay off the critical path until the headless acceptance gate.

## Architecture decision

Authoritative simulation: one host-agnostic JavaScript kernel, not started. Godot 4 is presentation and export only. The UGC editor in `engine/` and the Godot project compiler in `runtime/godot/` are not the bunker simulation. Details and rejected alternatives are in the ADR.

## Repository audit

What exists:

- UGC platform in JavaScript (client, studio, engine, runtime, platform, ai, server) with 159 commits on `main` at the start of this package (`f3d013e`).
- Editor model: scenes, entities, components, undoable commands, WHEN/THEN events, JSON project saves.
- Godot adapter that writes `project.godot` / `.tscn` and spawns a Godot process. It does not tick a world.
- The Last 100 design: `games/the-last-100/GOAL.md` and `games/the-last-100/design/DESIGN_SYSTEM.md`. No game content pack, no Godot presentation project, no image mockups in the tree.
- No JavaScript reference to `the-last-100` before this package. Generic layers still do not import `games/` or `simulation/`.

What the older docs claim, and what ran:

- `README.md` previously said 248 tests and that phases 1–15 were done or explicitly skipped. The suite is larger. Phase 7 is marked skipped in the README and in `docs/COMPLETION.md` because Godot is missing, while `docs/DEVELOPMENT_PLAN.md` marks AP-7.1 through AP-7.11 as done. The spawn failures below match the README, not those checkmarks.
- `docs/DECISIONS.md` D-002 says Node v11.13.0. This machine has Node v22.22.3.
- `docs/ARCHITECTURE.md` still describes itself as a Phase 0 draft. The code for the UGC platform is present and its non-Godot tests pass.

Reusable for the kernel, as patterns only:

- `node:test` and the `{ type, payload }` command shape.
- Schema version plus migration style in `engine/serialization.js`.
- Prefixed IDs as a naming idea. Do not call `engine/ids.js`: it uses `crypto.randomBytes`.

Not reusable as simulation state:

- Editor entities, the undo stack, WHEN/THEN events, and `runtime/godot/*`.

## Test and runtime results

Environment: Windows 10, Node v22.22.3, shell PowerShell. `godot` is not on `PATH`. `GODOT_BIN` is unset. These files are absent:

- `%USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe`
- `%USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64.exe`

Command: `npm test` (`node --test "tests/**/*.test.js"`).

| Run | Tests | Pass | Fail | Duration |
| --- | --- | --- | --- | --- |
| Baseline, before SIM-01 files | 329 | 322 | 7 | 22276.7556 ms |
| After SIM-01 contract tests | 336 | 329 | 7 | 13615.3891 ms |

Failing tests, same set in both runs:

| Test | Cause |
| --- | --- |
| `launch startet installierte Experience real (Godot startet)` | `spawn godot ENOENT` |
| `play baut das Projekt und startet Godot real (Exit 0)` | `spawn godot ENOENT` |
| `RuntimeSession start/stop steuert Godot real` | `spawn godot ENOENT` |
| `RuntimeSession restart startet neu` | `spawn godot ENOENT` |
| `RuntimeSession pause setzt Zustand paused` | `spawn godot ENOENT` |
| `testAsPublished baut Package und startet Godot real (Exit 0)` | `spawn godot ENOENT` |
| `ollamaFreeKey liest OLLAMA_FREE_KEY_* aus der Umgebung` | No `OLLAMA_FREE_KEY_*` in the environment. `ollamaFreeKey()` returns `null`, and `typeof null` is `object`. The test expects a string. It is not hermetic. |

Static check: `node --check simulation/contract.js` and `node --check tests/simulationContract.test.js` exited 0.

Runtime: `node server/src/index.js` with `PORT=3017` answered `GET http://127.0.0.1:3017/health` with HTTP 200 and JSON `status` `ok`, `service` `craftera`, `uptime` 0.516941. A separate process logged that it was listening on `127.0.0.1:31991` and then exited. Port 3000 was not used for these checks.

## Known defects and technical debt

- Godot 4 is not installed, so every test that starts a real Godot process fails. Project-file generation tests that do not spawn Godot still pass.
- `docs/DEVELOPMENT_PLAN.md` marks the Godot phase done. That claim is not true on this machine.
- The Ollama key test depends on the developer environment. It is not a prompt to add providers. Early authoring tools are Codex and OpenCode Go only.
- D-003 still says the Godot adapter is pending, while `runtime/godot/` now contains a compiler. The compiler cannot be executed here.
- There is no in-process JavaScript host for Godot. Mobile export therefore cannot run the kernel yet. That is an open gate, not a second implementation.

## External blockers

- Godot 4 executable (the adapter looks for a 4.7.1 Windows console build, then falls back to `godot` on `PATH`).
- Android SDK, already recorded against AP-14 in `docs/SKIPPED_POINTS.md`.
- iOS/Xcode verification needs macOS. This machine is Windows.
- No API key is required for the simulation. Gameplay must not call an LLM. Early phase authoring stays on Codex and OpenCode Go. Do not expand the BYOK provider set for SIM-02 or the first playable slice.

## Next actionable task

SIM-02. Add `simulation/kernel/` as pure ECMAScript (no Node built-ins, no Godot APIs, no The Last 100 rules) with a deterministic clock, seeded RNG, stable entity ids, ordered command application, and an append-only event journal. Load it in-process from Node. Extend tests for replay of the same seed and command list, and for rejection of invalid commands. Do not mark SIM-02 done until `npm test` shows those tests passing.
