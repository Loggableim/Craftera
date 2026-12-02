# Simulation development status

Last updated: 2026-12-02. This file records measured state. Checkboxes in `docs/SIMULATION_GOAL.md` are updated only for packages verified here.

## Current milestone

SIM-03 complete. Next package is SIM-04: skills, knowledge, teaching, records, prerequisites, and knowledge-loss tests. The kernel still has no scenario rules. Advancing the tick does not consume stock or move needs or health.

## Completed and verified

| Package | Evidence |
| --- | --- |
| SIM-01 | Audit below. Decision: `docs/adr/ADR-SIM-001-simulation-kernel.md` (also indexed as D-006 in `docs/DECISIONS.md`). Executable contract: `simulation/contract.js`, covered by `tests/simulationContract.test.js` (7 tests, all passing inside `npm test`). |
| SIM-02 | `simulation/kernel/` (11 modules) and `tests/simulationKernel.test.js` (22 tests). Full `npm test` on 2026-12-02: 366 tests, 359 pass, 7 fail, `duration_ms` 12466.152. The 22 kernel tests passed inside that run, including the xoshiro128** case (`ok 292`). |
| SIM-03 | `simulation/kernel/` (16 modules, world schema 2) and `tests/simulationAccounting.test.js` (9 tests). Full `npm test` on 2026-12-02: 433 tests, 426 pass, 7 fail, `duration_ms` 8215.531. The 9 accounting tests passed inside that run (TAP `ok 291` through `ok 299`). The 22 kernel tests passed in the same run and are not among the seven failures. |

## Kernel

Host-agnostic CommonJS, same module format as `simulation/contract.js`. Kernel files import only relative `./` modules. They do not import Node built-ins, Godot, or The Last 100 rules. `node --check` on every file in `simulation/kernel/` and on `tests/simulationKernel.test.js` and `tests/simulationContract.test.js` completed without a syntax error. The contract absence check now walks those files and still rejects `Math.random`, `Date.now`, and the forbidden built-ins.

`createKernel({ seed })` starts a world whose canonical state is exactly:

`schemaVersion`, `seed`, `tick`, `rng`, `nextEntitySeq`, `entities`, `resources`, `inventories`, `needs`, `health`, `journal`

- Schema version is 2 as of SIM-03. Schema 1 was the SIM-02 shape without the four accounting fields. No save file exists to migrate; save/load remains SIM-07. `tick` starts at 0. The only clock command is `advance` with a positive safe-integer step. There is no wall clock and no host callback queue.
- `seed` is a safe integer (default 0, and `-0` is stored as 0) or a non-empty string of at most 1024 well-formed characters. Integer `1` and string `"1"` are different seeds.
- RNG algorithm is `xoshiro128**`. The four uint32 words are the first 16 bytes of SHA-256 over `craftera-sim-seed-v1\0` plus `n:<integer>` or `s:<string>`. Draws happen only through the `draw-random` command (count 1..32). The journal records the values. The running words stay inside `state.rng`. SHA-256 is implemented in `simulation/kernel/sha256.js` and matched Node's digest, including the empty string, `abc`, and the 56-byte FIPS vector. The xoshiro step matched an independent Python implementation: state `[1,2,3,4]` yields `11520` then `0`, and state `[0, 2147483648, 0, 0]` yields `576`. Those constants are locked in the test.
- Entity ids are `e1`, `e2`, … from `nextEntitySeq`, which starts at 1. Removed ids are not reused. Allocation does not consume the RNG, so two seeds given the same create commands get the same ids and different hashes. The id strategy string remains `deterministic-counter-from-seed`.
- Commands in one `apply` or `applyEnvelope` run in array order. Each call is atomic: a thrown `KernelError` leaves the previous tick, RNG, entities, accounting tables, and journal in place. An earlier successful `apply` stays committed. `applyEnvelope` accepts contract 1 command envelopes and requires `envelope.tick` to equal the current tick. The envelope contract stays 1; world `schemaVersion` is separate.
- The journal is append-only. Events carry `seq` (from 1), `tick` (the tick at which the command ran), and `type`. `advance` records `tick-advanced` at the pre-advance tick, then stores `nextTick`. Snapshot `events` are a copy of the journal. `stateHash` is SHA-256 of the canonical JSON of the whole state: object keys sorted by UTF-16 code units, array order kept, no whitespace. Undefined, functions, non-finite numbers, `-0`, holes, and host objects are rejected.

Command types: `advance`, `change-health`, `change-need`, `close-health`, `close-inventory`, `close-need`, `consume`, `create-entity`, `define-resource`, `draw-random`, `open-health`, `open-inventory`, `open-need`, `produce`, `remove-component`, `remove-entity`, `set-component`, `transfer`.

Skills, knowledge, save/load, replay-from-disk, NPC decisions, and scenario rules are still outside the kernel. `exportState()` and `snapshot()` expose canonical state for a later save format. They do not write files. The Godot presentation shell is not attached to this kernel.

## Accounting (SIM-03)

Generic stock and stats. Resource names, units, and need names are identifiers. Nothing here names a room, a wage, or a currency.

- `resources` is a catalog of `{ unit }`. The unit is a label copied into each stock event. The kernel does not convert units.
- `inventories` is per entity. Amounts are positive safe integers. A zero balance is an absent key, not a stored zero. There is no command that sets an absolute balance.
- `needs` holds many named stats per entity, each `{ min, max, value }`. `health` holds one stat of that shape. Bounds are fixed when the stat opens.
- `produce`, `consume`, and `transfer` are the only stock changes. `change-need` and `change-health` are the only stat changes. `advance` and `draw-random` leave all four tables unchanged. Writing a component does not mint stock.
- A consume or transfer that would go negative throws `insufficient-stock` and does not clamp. A sum past the maximum safe integer throws `amount-overflow`. A stat delta that would leave its stored range throws `out-of-bounds` and does not clamp. Bounds may be negative when the opener says so. Inventory amounts may not.
- Unknown entities, closed inventories, undefined resources, and missing needs or health are rejected. An open inventory, need, or health blocks `remove-entity` until a close command records the ending values. Removed ids are not reused.
- The journal event stores the catalog unit and the resulting balances. Folding those events rebuilds the tables. The same seed and command list replays to the same hash.

A shared store is an entity with an inventory. Per-tick consumption is a later scenario rule, not this package.

## Pending work packages

SIM-04 through SIM-15 in `docs/SIMULATION_GOAL.md`. SIM-13, SIM-14, and SIM-15 stay off the critical path until the headless acceptance gate.

## Architecture decision

Authoritative simulation: the host-agnostic JavaScript kernel in `simulation/kernel/`. Godot 4 is presentation and export only. The UGC editor in `engine/` and the Godot project compiler in `runtime/godot/` are not the bunker simulation. `games/the-last-100/godot/` is a presentation shell added after SIM-01; its tests say it does not implement the kernel. Details and rejected alternatives remain in ADR-SIM-001. That ADR is the SIM-01 record: it still says the kernel directory was absent at the end of SIM-01.

## Repository audit

What existed at the SIM-01 audit (`f3d013e`, then the contract commit):

- UGC platform in JavaScript (client, studio, engine, runtime, platform, ai, server) with 159 commits on `main` at the start of SIM-01 (`f3d013e`).
- Editor model: scenes, entities, components, undoable commands, WHEN/THEN events, JSON project saves.
- Godot adapter that writes `project.godot` / `.tscn` and spawns a Godot process. It does not tick a world.
- The Last 100 design: `games/the-last-100/GOAL.md` and `games/the-last-100/design/DESIGN_SYSTEM.md`. At the SIM-01 audit there was no game content pack and no Godot presentation project. After SIM-01, `c8b09f7` and `e8b1bf6` added `games/the-last-100/godot/` and `tests/theLast100Presentation.test.js`. Those commits are presentation, not SIM-02.
- Generic layers still do not import `games/` or `simulation/`. The contract test checked that again in this run.

What the older docs claim, and what ran at SIM-01:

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
| SIM-02 kernel, measured on the `e8b1bf6` tree plus these files | 366 | 359 | 7 | 12466.152 ms |
| SIM-03 accounting, current `main` plus these files | 433 | 426 | 7 | 8215.531 ms |

The step from 336 to 366 is 30 tests: 8 already on `main` in `tests/theLast100Presentation.test.js` (TAP `ok 329` through `ok 336` in this run) and 22 new tests in `tests/simulationKernel.test.js`. Pass count 359 = 329 + 8 + 22. Fail count stayed 7. After that run, `dc91f0f` changed only `games/the-last-100/design/DESIGN_GRILL.md`. That file is not part of `npm test`.

SIM-03 measured `npm test` again on the same machine: 433 tests, 426 pass, 7 fail, `duration_ms` 8215.531. Nine new tests in `tests/simulationAccounting.test.js` passed (TAP `ok 291` through `ok 299`). The 22 kernel tests passed in that run and are not among the seven failures. The count is higher than 366 because commits after `7d982db` added Last 100 content, crew, labor, infrastructure, Slice A, gold, and teaching tests. Those tests passed in this run. They are not kernel accounting. `node --check` on the kernel files and `tests/simulationAccounting.test.js` exited 0 before the suite.

Failing tests, same set as SIM-01:

| Test | Cause |
| --- | --- |
| `launch startet installierte Experience real (Godot startet)` | `spawn godot ENOENT` |
| `play baut das Projekt und startet Godot real (Exit 0)` | `spawn godot ENOENT` |
| `RuntimeSession start/stop steuert Godot real` | `spawn godot ENOENT` |
| `RuntimeSession restart startet neu` | `spawn godot ENOENT` |
| `RuntimeSession pause setzt Zustand paused` | `spawn godot ENOENT` |
| `testAsPublished baut Package und startet Godot real (Exit 0)` | `spawn godot ENOENT` |
| `ollamaFreeKey liest OLLAMA_FREE_KEY_* aus der Umgebung` | No `OLLAMA_FREE_KEY_*` in the environment. `ollamaFreeKey()` returns `null`, and `typeof null` is `object`. The test expects a string. It is not hermetic. |

Static check: `node --check` on each `simulation/kernel/*.js` file and on `tests/simulationContract.test.js` exited 0 before the final suite. The final `npm test` loaded the updated `tests/simulationKernel.test.js` (the uint32-wrap xoshiro assertion) and that test passed.

Runtime note from SIM-01, not re-run for SIM-02: `node server/src/index.js` with `PORT=3017` answered `GET http://127.0.0.1:3017/health` with HTTP 200 and JSON `status` `ok`, `service` `craftera`. That verified the UGC shell, not a simulation tick. SIM-02 does not need the server.

## Known defects and technical debt

- Godot 4 is not installed, so every test that starts a real Godot process fails. Project-file generation tests that do not spawn Godot still pass. The new presentation-shell tests do not spawn Godot; they passed.
- `docs/DEVELOPMENT_PLAN.md` marks the Godot phase done. That claim is not true on this machine.
- The Ollama key test depends on the developer environment. It is not a prompt to add providers. Early authoring tools are Codex and OpenCode Go only.
- D-003 still says the Godot adapter is pending, while `runtime/godot/` now contains a compiler. The compiler cannot be executed here.
- There is no in-process JavaScript host for Godot. The presentation shell does not load `simulation/kernel/`. Mobile export therefore cannot run the kernel yet. That is an open gate, not a second implementation.
- The kernel uses CommonJS relative imports, like the contract. A later Godot host has to load that format. No second copy of the kernel was added.
- Save/load and replay from a stored file are not implemented. They are SIM-07. Replay covered here is a second `createKernel` plus the same command list.

## External blockers

- Godot 4 executable (the adapter looks for a 4.7.1 Windows console build, then falls back to `godot` on `PATH`).
- Android SDK, already recorded against AP-14 in `docs/SKIPPED_POINTS.md`.
- iOS/Xcode verification needs macOS. This machine is Windows.
- No API key is required for the simulation. Gameplay must not call an LLM. Early phase authoring stays on Codex and OpenCode Go. Do not expand the BYOK provider set for SIM-04 or the first playable slice.

## Next actionable task

SIM-04. Add skills, knowledge, teaching, records, prerequisites, and knowledge-loss tests to the kernel. Keep it generic: proficiency, holders, and records are data, and lost knowledge is not recreated silently. Do not hardcode The Last 100 teaching rules. Do not mark SIM-04 done until `npm test` shows those tests passing. The seven failures above are not part of that work.
