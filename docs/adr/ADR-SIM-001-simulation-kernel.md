# ADR-SIM-001 — Host-agnostic JavaScript kernel

- Status: accepted
- Date: 2026-12-02
- Work package: SIM-01
- Deciders: simulation cycle (see `docs/SIMULATION_GOAL.md`)

## Decision

The authoritative simulation is a **host-agnostic JavaScript kernel** under `simulation/kernel/` (not implemented in SIM-01). **Godot 4 is presentation**, input, and export. It is not a second rules engine.

One kernel source runs in-process in whichever host is active:

| Role | Authority | When |
|------|-----------|------|
| `node-in-process` | authoritative | Headless tests, CLI, CI. This is the only host that exists after SIM-01. |
| `godot-in-process` | authoritative | Later Godot 4 host that loads the same kernel files inside the game process. |
| `godot-presentation` | non-authoritative | Renders snapshots and submits command envelopes. |
| `node-development-bridge` | non-authoritative | May ferry envelopes during desktop bring-up. It must not apply rules. |

A Godot child process, a Node child process, or a GDScript port must not become a second authoritative simulation. Android and iOS builds cannot depend on a Node subprocess. Until `godot-in-process` exists, mobile export stays an open gate (SIM-10 / SIM-11), and Node remains the only authority.

## Context

SIM-01 audited `Loggableim/Craftera` at `f3d013eb5999af9d606addb5e08aa15779b29a02` after a clean fetch into `C:\Users\proki\Documents\godotengine`. The repository is a JavaScript UGC platform (client, studio, editor engine, package registry, AI scaffolding) plus design docs for The Last 100. It does not contain a bunker simulation.

`docs/SIMULATION_GOAL.md` requires one authoritative simulation, deterministic ticks, a seeded RNG, versioned saves, headless tests, and Godot 4 as the presentation/export layer. Game rules for The Last 100 must not be hardcoded into generic modules.

### What was claimed

- `README.md` and `docs/COMPLETION.md`: phases 1–15 done or explicitly skipped; `npm test` 248/248 passed; Godot not installed so phase 7 skipped.
- `docs/DEVELOPMENT_PLAN.md`: AP-7.1 through AP-7.11 marked done, including “Godot installieren + im PATH”.
- `docs/DECISIONS.md` D-003: Godot runtime still open because it is not installed.
- `docs/SKIPPED_POINTS.md`: phase 7, 8, 13, and 14 skipped for missing Godot, AI keys, or Android SDK.
- No `simulation/` tree, no ADR, and no SIM checkbox was checked on `main`.

### What the code and this machine actually do

Baseline on 2026-12-02, Node.js v22.22.3, Windows 10:

```text
npm test
# tests 329
# pass 322
# fail 7
# duration_ms 22276.7556
```

After `simulation/contract.js` and its 7 tests were added, the same command reported 336 tests, 329 pass, 7 fail, `duration_ms` 13615.3891. The 7 failures did not change. The new contract tests passed, including the check that `simulation/kernel/` is still absent.

Failures, same set in both runs:

| Test | Result |
|------|--------|
| `launch startet installierte Experience real (Godot startet)` | `spawn godot ENOENT` |
| `play baut das Projekt und startet Godot real (Exit 0)` | `spawn godot ENOENT` |
| `RuntimeSession start/stop steuert Godot real` | `spawn godot ENOENT` |
| `RuntimeSession restart startet neu` | `spawn godot ENOENT` |
| `RuntimeSession pause setzt Zustand paused` | `spawn godot ENOENT` |
| `testAsPublished baut Package und startet Godot real (Exit 0)` | `spawn godot ENOENT` |
| `ollamaFreeKey liest OLLAMA_FREE_KEY_* aus der Umgebung` | `typeof null === 'object'` because no `OLLAMA_FREE_KEY_*` variable is set |

`where.exe godot` finds nothing. `GODOT_BIN` is unset. `%USERPROFILE%\craftera-tools\godot\` does not exist. `runtime/godot/runtimeSession.js` falls back to the command name `godot` after checking for `Godot_v4.7.1-stable_win64_console.exe` under that folder. The editor compiler can write a Godot 4 project (`config/features=PackedStringArray("4.7")`, `Node2D` scenes) without launching Godot. Those file-generation tests passed. Process-launch tests did not.

The local registry server does start. With `PORT=3017`, `GET http://127.0.0.1:3017/health` returned HTTP 200 and a JSON body whose `status` is `ok` and whose `service` is `craftera` (the body also includes process uptime). That verifies the UGC shell, not a simulation tick.

There is no clock, seeded PRNG, resource ledger, needs model, save schema, or replay driver. `engine/ids.js` draws IDs from `crypto.randomBytes`. `engine/events.js` is a WHEN/THEN content trigger and also allocates crypto IDs. `studio/studio.js` uses `Date.now()` and `Math.random()` for editor ids. None of that can be the deterministic world.

## Options considered

1. **Reuse `engine/` as the simulation.** Rejected. It is an editor project model: scenes, undoable commands, 2D transforms, and nondeterministic ids. Bending it into a tick kernel would couple The Last 100 to the UGC editor and still would not be deterministic. The passing tests cover that editor model; they are not evidence of a simulation.
2. **Move the rules to GDScript now.** Rejected as the authority. Godot is not runnable here, so SIM-02 through SIM-09 would be blocked on a missing binary. A GDScript port beside a JavaScript kernel would be two simulations. The existing Godot adapter compiles editor projects; it does not step a world.
3. **Host-agnostic JavaScript kernel, Godot as presentation.** Accepted. The current test runner is Node. The kernel stays free of `fs`, `path`, `child_process`, `http`, `net`, and `crypto`, so a later in-process Godot host can load the same files. Presentation code never owns authoritative state.

A native rewrite (Rust/C++) is not justified by a measured tick budget. Revisit only if SIM-11 shows the embedded JavaScript host cannot hold 100 residents on a target phone.

## Consequences

- Generic UGC layers (`engine`, `runtime`, `platform`, `client`, `studio`, `ai`, `server`) stay. They must not import `games/the-last-100` or `simulation/`.
- `runtime/godot/` remains the UGC project compiler. The Last 100 does not send bunker rules through it.
- New simulation code lands in the paths below. Game numbers, rooms, and factions live only in a data pack.
- Entity ids inside the kernel are `deterministic-counter-from-seed`. Do not call `engine/ids.js` `createId` from the kernel.
- Snapshot `stateHash` is SHA-256 of the canonical JSON, computed inside the kernel with a pure implementation. The kernel does not import `node:crypto`, so Node and a future Godot host produce the same digest. `simulation/contract.js` only checks that the digest is 64 lowercase hex characters.
- Envelopes deep-copy command payloads, snapshot state, and snapshot events. They do not step the world.
- `simulation/kernel/` is intentionally absent at the end of SIM-01.

## Paths

| Path | Role |
|------|------|
| `simulation/contract.js` | Envelope validation and host roles. Implemented. |
| `simulation/kernel/` | Clock, RNG, entities, commands, journal. SIM-02. Not created yet. |
| `simulation/hosts/node/` | Node host: load the kernel, write save files, CLI. Later. |
| `simulation/hosts/godot/` | In-process loader plus presentation bridge. SIM-10. |
| `games/<game-id>/content/` | Versioned data pack. The Last 100 content only. |
| `games/<game-id>/presentation/` | Godot 4 scenes, UI, camera, placeholders. |
| `engine/` | UGC editor model. Not the kernel. |
| `runtime/godot/` | UGC Godot project compiler. Not the kernel. |

## Integration contract (schema 1)

Implemented by `simulation/contract.js` and `tests/simulationContract.test.js`.

Command, issued by a player or host, applied only by an authoritative host:

```json
{ "contract": 1, "type": "command", "tick": 3, "commands": [{ "type": "assign", "payload": {} }] }
```

Query:

```json
{ "contract": 1, "type": "query", "tick": 0, "name": "snapshot" }
```

Snapshot, produced only by an authoritative host:

```json
{ "contract": 1, "type": "snapshot", "tick": 2, "stateHash": "<64 lowercase hex>", "state": {}, "events": [] }
```

Error, no state body:

```json
{ "contract": 1, "type": "error", "tick": 4, "code": "invalid-command", "message": "rejected" }
```

Canonical state, enforced by the kernel starting in SIM-02. This envelope checker only requires a plain object and a SHA-256 hex shape:

- JSON-serializable values only
- Object keys sorted lexicographically before hashing
- Array order is significant
- No `undefined`, functions, or host objects
- `tick` is a non-negative integer
- RNG state is inside `state`

Fixed logical ticks. Wall-clock speed (later 1x/2x/5x) never changes rules, hashes, or leaderboard time. No network and no LLM call on the simulation path.

## Reuse

| Existing piece | SIM use |
|----------------|---------|
| Command validate-then-apply shape in `engine/commands/` | Pattern only. Undo/redo stacks are not a replay journal. |
| `formatVersion` checks in `engine/version.js` | Pattern for save schema versions. Different schema. |
| `platform/package/contentHash.js` | Host-side hashing idea only. Kernel must not import it (`crypto`). |
| `engine/ids.js`, `engine/events.js`, `engine/entity.js` | Do not reuse. Wrong identity and wrong responsibility. |
| `runtime/godot/*` | Keep for the UGC editor. Do not route bunker state through it. |
| Platform, client, studio, AI, server | Preserve. Out of the simulation critical path. |

## Early AI tooling

Authoring help in this phase is Codex and OpenCode Go only. Do not add further BYOK vendors or expand the provider matrix while the simulation kernel and the first playable bunker slice are unfinished. Gameplay still must not call an LLM. The existing `ollamaFreeKey` test failure is recorded as a non-hermetic UGC test, not as a task to integrate Ollama or any other vendor.

## Blockers left open

- Godot 4 binary is not installed on this machine, so phase-7 launch claims are not reproducible here.
- `OLLAMA_FREE_KEY_*` is unset, so AP-8.6’s environment test fails. That failure stays out of the simulation critical path. No additional AI provider will be wired to “fix” it.
- Android SDK / iOS toolchain were not re-probed beyond the existing skip record. They are not required for SIM-02.
