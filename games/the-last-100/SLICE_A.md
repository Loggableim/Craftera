# The Last 100 — Slice A

Status: **acceptance descriptor only**. Not playable. This file does not claim a bunker loop, a content pack, or a kernel feature.

## What this is

A bounded first-playable scenario recorded as data plus a thin CommonJS descriptor that a later host can `require`. It names unlock gates, difficulty profile ids, labor policy, and the 1-hour tick. It does not step a world.

| Path | Role |
| --- | --- |
| `games/the-last-100/slice-a/data/acceptance.json` | Frozen acceptance data |
| `games/the-last-100/slice-a/descriptor.js` | Validate, freeze, planned envelopes |
| `games/the-last-100/slice-a/index.js` | Public `require` surface |
| `tests/theLast100SliceA.test.js` | Descriptor + out-of-scope checks |

## In scope (ids only)

- Tutorial-gated unlock sequence: `stabilize-power` → `stabilize-water` → `stabilize-air` → `stabilize-food` → `assign-labor` → `construct-room` → `teach-novice`
- Difficulty profile ids `calm`, `standard`, `harsh`, each a string reference to content pack `the-last-100` (`games/the-last-100/content/`). Balance numbers stay in the pack.
- Labor policy: `autofill`, `assign`, `jobLock` (mapped to pack flags `autoFill`, `manualAssign`, `jobLock` as strings)
- Time: 1 tick = 1 hour, 24 ticks = 1 day; needs resolve daily; production every tick; pause/1x do not change outcomes

## Out of scope

Explicitly absent from Slice A: **trade**, **refugees**, **TD levels**, **2x**, **5x**, **leaderboard**. Those stay later slices / SIM-08B, SIM-08C, SIM-13, SIM-14.

## How it binds to SIM-03+

The kernel stays generic. A Node (then Godot-in-process) host loads this descriptor and the content pack separately, then feeds **ids and policy flags** into generic modules. This tree never imports `simulation/kernel/` or `games/the-last-100/content/`.

| Package | What the descriptor hands over |
| --- | --- |
| **SIM-03** (resources, needs, health) | `time.tickDurationHours`, `ticksPerDay`, `needsResolve`, `productionAdvances` so daily needs and hourly production share one clock |
| **SIM-04** (skills, teaching, records) | unlock gate id `teach-novice` |
| **SIM-08** (Last 100 scenario host) | scenario id, content pack name strings, labor policy, difficulty profile ids, tutorial sequence |
| **SIM-08A** (construction, staffing, utilities) | labor `autofill` / `assign` / `jobLock` and the room/system unlock ids |
| **SIM-09** (headless acceptance) | this descriptor as the Slice A run to execute once the modules exist |

Planned command types (`advance`, `assign`, `lock-job`, `unlock-job`, `complete-unlock-gate`, `set-difficulty-profile`) are wrapped with `simulation/contract.js` envelopes in tests. Unknown later types (trade, refugee, TD, speed, leaderboard) are rejected here. Envelopes are not applied; `kernelStepsWorld` is false until a host exists.

`advance` already exists on the SIM-02 kernel. The other planned types wait for labor/tutorial modules; do not treat this file as those implementations.
