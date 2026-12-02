# ADR-SIM-001 — Authoritative simulation kernel and Godot boundary

- Status: accepted
- Date: 2026-12-02
- Work package: SIM-01
- Supersedes: nothing
- Related: D-001 and D-003 still govern the UGC studio. This decision governs simulation games, starting with The Last 100.

## Decision

The authoritative simulation is a **host-agnostic JavaScript kernel** that does not exist yet and will live in `simulation/kernel/`. **Godot 4 is presentation**, input, and export. It is not a second simulation.

SIM-01 ships only the message contract in `simulation/contract.js`. Clock, RNG, entities, and rules begin in SIM-02.

## Context

The active goal is a deterministic, offline-first simulation proved by The Last 100, a bunker management game. Godot 4 is the intended renderer and mobile exporter. The repository already contains a JavaScript UGC platform: an editor project model, a command stack, and a compiler that writes Godot projects.

Measured on this machine during SIM-01:

- Node.js v22.22.3 is installed.
- `godot` is not on `PATH`. `GODOT_BIN` is unset. The fallback binaries under `%USERPROFILE%\craftera-tools\godot\` are absent.
- Before this package, `npm test` ran 329 tests in about 22.3 seconds: 322 passed, 7 failed. After adding `tests/simulationContract.test.js`, the same command ran 335 tests in 13.7 seconds: 328 passed, 7 failed. The seven failures are unchanged. Six are `spawn godot ENOENT`. One is `ollamaFreeKey()` returning `null` when no `OLLAMA_FREE_KEY_*` variable is set (`typeof null === 'object'`).
- No JavaScript file references The Last 100. `games/the-last-100/` contains design documents only.
- `docs/DEVELOPMENT_PLAN.md` marks AP-7.1 (Godot installed) as done. `README.md`, `docs/COMPLETION.md`, and `docs/SKIPPED_POINTS.md` say Godot is missing. The test run confirms the binary is missing.

A Node child process cannot be the long-term mobile host. Android and iOS builds must run offline inside the exported game. A GDScript rewrite of the same rules would be a second authoritative simulation, which the simulation goal forbids.

## Options

### 1. Reuse `engine/` as the simulation

Rejected. The editor model is a different authority:

- `engine/ids.js` draws IDs from `crypto.randomBytes`. Those IDs cannot be replayed from a seed.
- `engine/entity.js` stores scene parent and a 2D transform. That is editor placement, not a sim entity.
- `engine/commands/` is an undo stack for the studio. Simulation needs an append-only command journal tied to a tick.
- `engine/events.js` is a WHEN/THEN content trigger, not a causal journal.
- `engine/serialization.js` versions `game.project.json`. That schema is the editor project, not world state plus RNG.
- `runtime/godot/` compiles a GameProject into `.tscn` files and spawns Godot. It does not tick a world.

Reuse the ideas, not the objects: prefixed IDs, `{ type, payload }` commands, explicit schema versions, JSON round-trips, and `node:test`. Do not call `createId()` or store simulation state in a GameProject. `platform/package/contentHash.js` uses `node:crypto` and `node:fs`; package hashing stays in the UGC platform. The kernel must hash canonical state without Node built-ins so every host produces the same digest.

### 2. Move the simulation to GDScript

Rejected as the authoritative implementation. Godot 4 remains the presentation runtime. A GDScript simulation would:

- make headless acceptance depend on a Godot binary this environment does not have
- leave the existing Node test runner unable to execute the rules
- invite a later JavaScript port, or the reverse, and thus two rule implementations

GDScript is appropriate for camera, animation, input forwarding, and drawing infrastructure overlays.

### 3. Host-agnostic JavaScript kernel (accepted)

One implementation, loaded in-process by a host:

| Role | Authority | When |
| --- | --- | --- |
| `node-in-process` | Runs the kernel for tests and headless acceptance | SIM-02 onward. Available now. |
| `godot-in-process` | Same kernel source inside the Godot process | SIM-10. Not available until an embedder exists. |
| `godot-presentation` | Sends command envelopes, draws snapshots | SIM-10. No rule code. |
| `node-development-bridge` | Desktop-only subprocess speaking the same envelopes | Optional development aid. Not the mobile architecture and not a second ruleset. |

The kernel is pure ECMAScript. It must not import `fs`, `path`, `child_process`, `http`, `net`, `crypto`, or any Godot API. It must not mention bunker rooms, gold, clans, or other The Last 100 rules. Those live in versioned content packs under `games/<game-id>/content/`.

Speed multipliers change how fast the host calls `step`. They are not simulation commands and must not change outcomes. Store purchases stay out of the kernel until SIM-13.

## Integration contract

Executable checks live in `simulation/contract.js`. Messages use `contract: 1`.

Command, host to kernel:

```json
{ "contract": 1, "type": "command", "tick": 0, "commands": [{ "type": "assign", "payload": {} }] }
```

Query:

```json
{ "contract": 1, "type": "query", "tick": 0, "name": "snapshot" }
```

Snapshot, kernel to host:

```json
{ "contract": 1, "type": "snapshot", "tick": 0, "stateHash": "<64 lowercase hex chars>", "state": {}, "events": [] }
```

Rules the kernel must satisfy once SIM-02 starts, and which this contract does not implement:

- `state` is JSON-serializable canonical state: object keys sorted lexicographically, array order significant, no `undefined`, no functions.
- `tick` is a non-negative integer. The kernel applies commands for that tick in array order.
- `state` includes the RNG state. IDs are a deterministic counter derived from the seed, not `engine/ids.js`.
- `stateHash` is SHA-256 of the canonical JSON, computed inside the kernel.
- Save files include schema version, tick, RNG state, and world state. Replay of the same seed and command list must reproduce `stateHash`.
- Presentation state, UI selection, and camera position are not part of `state`.

## Paths

| Path | Role in SIM-01 |
| --- | --- |
| `simulation/contract.js` | Message contract. Implemented. |
| `simulation/kernel/` | Authoritative modules. Absent on purpose. |
| `simulation/hosts/node/` | In-process Node host. Not created yet. |
| `simulation/hosts/godot/` | In-process Godot host. Not created yet. |
| `games/the-last-100/content/` | Game data pack. Not created yet. |
| `games/the-last-100/presentation/` | Godot 4 project. Not created yet. |
| `engine/`, `runtime/godot/` | Existing UGC editor and project compiler. Unchanged and not authoritative for the bunker. |

## Consequences

- SIM-02 adds the kernel under `simulation/kernel/` and loads it from Node without going through Godot.
- SIM-10 may not reimplement rules in GDScript. If no in-process JavaScript host exists inside Godot by then, the mobile gate stays open and the desktop bridge must still call this kernel.
- The UGC platform, its Godot compiler, and its tests stay in place. Their six Godot spawn failures remain environment failures, not simulation failures.
- D-001 (web UI for the studio) is unchanged. The Last 100 player UI is a Godot presentation, not a new page in `client/`.

## Blockers recorded, not solved

- Godot 4 executable is not installed, so presentation and export cannot be verified.
- Android SDK is absent (`docs/SKIPPED_POINTS.md`, AP-14). This Windows machine cannot verify iOS builds.
- No embedded JavaScript runtime for Godot is vendored in this repository.
