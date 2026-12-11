# SIM-09 acceptance checklist (Alpine Watch prep)

Last updated: 2026-12-02.

This is a **prep** list for the second content pack. It does **not** mark SIM-09 complete. Fill Status with `pass`, `fail`, or `n/a`. Evidence must name a real test, file, or measured run. Empty slots stay empty; do not invent 365-day or 20-seed reports.

SIM-09 goal (from `docs/SIMULATION_GOAL.md`): headless harness, balance reports, acceptance scenarios, and a second data pack.

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| P1 | Second pack id is `demo-alpine`, not `the-last-100` | pass | `tests/demoOutpostPack.test.js`, `tests/demoOutpostScenario.test.js` |
| P2 | Pack validates independently of Last 100 | pass | `tests/demoOutpostPack.test.js` |
| P3 | Headless host binds Alpine Watch to the public kernel API | pass | `games/demo-alpine/host/index.js`, `tests/demoOutpostScenario.test.js` |
| P4 | Produce/consume berries or timber; one day (48 ticks); save/load or hash | pass | `tests/demoOutpostScenario.test.js` |
| P5 | Dual-pack isolation: same seed, different vocabularies and hashes | pass | `tests/dualPackIsolation.test.js` |
| P6 | Registry lists both packs; smoke vs product flags | pass | `tests/packRegistry.test.js` |
| P7 | Bounded soak: 7 days = 336 ticks, same seed replays to the same hash, CI under ~30s | pass | `runDemoOutpostSoak({ days: 7 })`, `tests/demoOutpostSoak.test.js` |
| A1 | 365 daily ticks, 100 residents, no invalid state | fail | Alpine Watch has no crew of 100. No 365-tick harness. |
| A2 | 20 seeds × 365 ticks with population, shortages, knowledge-loss, runtime report | fail | Not run. Soak is 7 days / default seed only. |
| A3 | Balance reports for the second pack | pass | `simulation/harness/` prints a seed-1 HUD and overlay document. `runAcceptance` also runs Alpine Watch for one day. The 365-day survival gate stays false. |
| A4 | Knowledge-holder death and teaching recovery on this pack | n/a | Pack has no skills or teaching modules. |
| A5 | Player priority changes and explainable NPC decisions on this pack | n/a | Pack has no decision tables. |
| A6 | Godot vertical slice for Alpine Watch | fail | No Godot project. `godot: false`. |
| A7 | Playable product claim | fail | `playable: false`, `product: false`. Must stay that way for prep. |

## Soak slot (P7)

| Field | Value |
| --- | --- |
| Command | `node --test tests/demoOutpostSoak.test.js` |
| Days | 7 |
| Ticks | 336 (48 per Alpine Watch day) |
| Hash check | same seed + batches → same `stateHash`; `loadKernel` checkpoint then remaining batches |
| CI bound | wall time under 30s |
| Measured | fill from the soak test (`durationMs`) when run |

## Still open for SIM-09 complete

- Headless acceptance harness for Slice A (crew, 365 days, 20 seeds).
- Balance reports that hosts can print without hiding failures.
- Alpine Watch is only the second data pack proof, not that harness.
