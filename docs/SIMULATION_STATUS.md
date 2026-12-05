# Simulation development status

Last updated: 2026-12-05. This file records measured state. Checkboxes in `docs/SIMULATION_GOAL.md` are updated only for packages verified here. The binding list of all open points is [`PERSISTENT_GOAL.md`](PERSISTENT_GOAL.md).

## Current milestone

Measured 2026-12-05 on Node v22.22.3: `node --test "tests/**/*.test.js"` → **717 tests, 717 pass, 0 fail, `duration_ms` 46382.5113**. The former non-hermetic `ollamaFreeKey` test is now hermetic (sets and restores its own `OLLAMA_FREE_KEY_*` value). Godot 4.7.1 is installed at `%USERPROFILE%\craftera-tools\godot\` and the six spawn tests pass; `godot` itself is not on `PATH`. The desktop sidecar now binds trade, refugee/sabotage, defense/repair, and save/load to the live kernel via `host/sidecar/council.js`; `tests/theLast100CouncilSidecar.test.js` covers the hidden-preview, kernel-effect, and hash round-trip paths (4 tests). `node scripts/smoke-last100-loop.js` runs the whole loop (baseline → day cycle → trade → saboteur → sabotage → raid → repair → save/load → continue) in ~0.5 s. `node scripts/smoke-editor-playthrough.js` proves the UGC editor path end to end, including a real Godot headless `test-as-published` exit 0. `scenes/council_panel.tscn` (Council button in the bunker) binds trade, refugees, defense, save/load, speed, and local records to the sidecar; `tools/council_smoke.gd` + `tests/theLast100CouncilUi.test.js` run the real Godot panel against a live sidecar and assert trade/refugee/defense/speed/record/save rendering. `tests/theLast100SpeedSidecar.test.js` proves 1x and 5x produce the same kernel hash; `platform/records/localSurvivalRecords.js` + `tests/theLast100Records.test.js` persist a local best run and a replay log, and `verify-record` replays it to the same `stateHash` (including after save/load); `scripts/sim-difficulty-report.js` + `tests/theLast100DifficultyReport.test.js` cover 365 days, three profiles, 20 deterministic growth seeds with min/median/max, smooth band transitions, damage recovery, and speed independence.

SIM-10 Node bridge smoke is in (`games/the-last-100/host/smoke/`, `node scripts/smoke-last100-bridge.js`): ephemeral sidecar + file export, positive food/water/power/gold chips, resume/advance/accept-crew (tick 41→42), optional Godot headless `--quit-after 2` exit 0. Focused bridge suite 16 pass, `duration_ms` 8294.7741. Parallel SIM-09 survival follow-up: harness day stepper (`survivalStep.js`) and host day cycle (`dayCycle.js`) issue real `consume` / `age` / `strike-wave` around kernel `advance`; focused day-cycle suite 10 pass, `duration_ms` 8071.6302; harness `meets365DaySurvivalGate` true for 20×100×365. Seeded HUD/`sim_accept_report.json` still reports the gate false. Kernel `advance` remains a pure clock bump. The sidecar now exposes advance, pause/resume, accept-crew, minigame-reward, event-draw/choose/advance-day, expand-spend, reset, trade-offer/accept/reject, refugee-arrive/admit/deny/decide, defense-status/alert/raid/repair, speed-status/select, record-run/records, crew-status/job-assign/job-lock/job-unassign/teach-run, and save/load. Trade, refugees, defense, save/load, speed, records, jobs, and teaching are kernel-bound and tested; the Godot council panel binds them on desktop. Playable Godot UI and a full editor playthrough smoke stay open — do not mark SIM-10 complete.

## Completed and verified

| Package | Evidence |
| --- | --- |
| SIM-01 | Audit below. Decision: `docs/adr/ADR-SIM-001-simulation-kernel.md` (also indexed as D-006 in `docs/DECISIONS.md`). Executable contract: `simulation/contract.js`, covered by `tests/simulationContract.test.js` (7 tests, all passing inside `npm test`). |
| SIM-02 | `simulation/kernel/` (11 modules) and `tests/simulationKernel.test.js` (22 tests). Full `npm test` on 2026-12-02: 366 tests, 359 pass, 7 fail, `duration_ms` 12466.152. The 22 kernel tests passed inside that run, including the xoshiro128** case (`ok 292`). |
| SIM-03 | `simulation/kernel/` (16 modules, world schema 2) and `tests/simulationAccounting.test.js` (9 tests). Full `npm test` on 2026-12-02: 433 tests, 426 pass, 7 fail, `duration_ms` 8215.531. The 9 accounting tests passed inside that run (TAP `ok 291` through `ok 299`). The 22 kernel tests passed in the same run and are not among the seven failures. |
| SIM-04 | `simulation/kernel/knowledge.js` (17 modules, world schema 3) and `tests/simulationKnowledge.test.js` (8 tests). Full `npm test` on 2026-12-02: 454 tests, 447 pass, 7 fail, `duration_ms` 9272.7813. The 8 knowledge tests passed inside that run (TAP `ok 329` through `ok 336`). |
| SIM-05 | `simulation/kernel/relations.js`, `simulation/kernel/decisions.js` (19 modules, world schema 4) and `tests/simulationDecisions.test.js` (7 tests). Full `npm test` on 2026-12-02: 470 tests, 463 pass, 7 fail, `duration_ms` 27555.6523. The 7 decision tests passed inside that run (TAP `ok 307` through `ok 313`). |
| SIM-06 | `simulation/kernel/lifecycle.js` (20 modules, world schema 5) and `tests/simulationLifecycle.test.js` (6 tests). Full `npm test` on 2026-12-02: 489 tests, 482 pass, 7 fail, `duration_ms` 27718.7577. The 6 life tests passed inside that run (TAP `ok 344` through `ok 349`). |
| SIM-07 | `simulation/kernel/persistence.js` (21 modules, save format 1, world schema 5) and `tests/simulationPersistence.test.js` (4 tests). Full `npm test` on 2026-12-02: 510 tests, 503 pass, 7 fail, `duration_ms` 15160.893. The 4 persistence tests passed inside that run (TAP `ok 350` through `ok 353`). |
| SIM-08 | `games/the-last-100/host/` and `tests/theLast100Scenario.test.js` (4 tests). Full `npm test` on 2026-12-02: 531 tests, 524 pass, 7 fail, `duration_ms` 15797.4794. The 4 scenario tests passed inside that run (TAP `ok 455` through `ok 458`). The kernel was not changed. |
| SIM-08A | `simulation/kernel/plant.js` (22 modules, world schema 6) and `tests/simulationPlant.test.js` (4 tests). Full `npm test` on 2026-12-02: 558 tests, 551 pass, 7 fail, `duration_ms` 42934.8286. The 4 plant tests passed inside that run (TAP `ok 360` through `ok 363`). The Last 100 host was not changed. |
| SIM-08B | `simulation/kernel/exchange.js` (23 modules, world schema 7) and `tests/simulationExchange.test.js` (4 tests). Full `npm test` on 2026-12-02: 610 tests, 602 pass, 8 fail, `duration_ms` 54548.3825. The 4 exchange tests passed inside that run (TAP `ok 326` through `ok 329`). The Last 100 host was not changed. |
| SIM-08C | `simulation/kernel/defense.js` (24 modules, world schema 8) and `tests/simulationDefense.test.js` (4 tests). Full `npm test` on 2026-12-02: 627 tests, 626 pass, 1 fail, `duration_ms` 73740.1229. The 4 defense tests passed inside that run (TAP `ok 326` through `ok 329`). The Last 100 host was not changed. |
| SIM-09 | `simulation/harness/` (incl. `survivalStep.js`) and `scripts/sim-accept.js`. Survival follow-up 2026-12-02: focused `node --test tests/simulationHarness.test.js tests/theLast100DayCycle.test.js tests/theLast100Sidecar.test.js`: 10 pass, 0 fail, `duration_ms` 8071.6302. `meets365DaySurvivalGate` true for 20×100×365 (consume + age + strike; same-seed replay matched). Kernel `advance` unchanged. |
| SIM-10 file bridge | `simulation/harness/liveReport.js`, `scripts/sim-accept.js --write`, `scripts/export-last100-host.js`, and `games/the-last-100/godot/scripts/host_file_bridge.gd`. The bunker prefers `data/live/sim_accept_report.json`. That HUD file still sets `meets365DaySurvivalGate` false. |
| SIM-10 Node bridge smoke | `games/the-last-100/host/smoke/`, `scripts/smoke-last100-bridge.js`, `tests/theLast100BridgeSmoke.test.js`. Measured 2026-12-02, Node v22.22.3: CLI smoke `ok` with steps `sidecar`, `file`, `godot-headless` (tick 41→42; chips food 16 / water 16 / power 72 / gold 60; Godot exit 0, `durationMs` 983). Focused bridge suite 16 pass, 0 fail, `duration_ms` 8294.7741. Playable UI and full editor playthrough remain open. SIM-10 is not complete. |

## Kernel

Host-agnostic CommonJS, same module format as `simulation/contract.js`. Kernel files import only relative `./` modules. They do not import Node built-ins, Godot, or The Last 100 rules. `node --check` on every file in `simulation/kernel/` and on `tests/simulationKernel.test.js` and `tests/simulationContract.test.js` completed without a syntax error. The contract absence check now walks those files and still rejects `Math.random`, `Date.now`, and the forbidden built-ins.

`createKernel({ seed })` starts a world whose canonical state is exactly:

`schemaVersion`, `seed`, `tick`, `rng`, `nextEntitySeq`, `nextRecordSeq`, `defense`, `entities`, `exchange`, `resources`, `inventories`, `needs`, `health`, `skills`, `proficiency`, `records`, `relationKinds`, `relations`, `options`, `plant`, `lives`, `roles`, `journal`

- Schema version is 8 as of SIM-08C. Schema 7 was the SIM-08B shape without `defense`. Older saves are rejected. There is no migration. `tick` starts at 0. `advance`, `teach`, and `study-record` move it by a positive safe-integer step. A decision does not, and neither does aging, construction, staffing, a utility link, recruitment, a deal, an arrival, an alert, or a wave. There is no wall clock and no host callback queue.
- `seed` is a safe integer (default 0, and `-0` is stored as 0) or a non-empty string of at most 1024 well-formed characters. Integer `1` and string `"1"` are different seeds.
- RNG algorithm is `xoshiro128**`. The four uint32 words are the first 16 bytes of SHA-256 over `craftera-sim-seed-v1\0` plus `n:<integer>` or `s:<string>`. Draws happen only through the `draw-random` command (count 1..32). The journal records the values. The running words stay inside `state.rng`. SHA-256 is implemented in `simulation/kernel/sha256.js` and matched Node's digest, including the empty string, `abc`, and the 56-byte FIPS vector. The xoshiro step matched an independent Python implementation: state `[1,2,3,4]` yields `11520` then `0`, and state `[0, 2147483648, 0, 0]` yields `576`. Those constants are locked in the test.
- Entity ids are `e1`, `e2`, … from `nextEntitySeq`, which starts at 1. Removed ids are not reused. Allocation does not consume the RNG, so two seeds given the same create commands get the same ids and different hashes. The id strategy string remains `deterministic-counter-from-seed`.
- Commands in one `apply` or `applyEnvelope` run in array order. Each call is atomic: a thrown `KernelError` leaves the previous tick, RNG, entities, accounting tables, knowledge tables, relations, options, plant tables, exchange tables, defense tables, lives, roles, and journal in place. An earlier successful `apply` stays committed. `applyEnvelope` accepts contract 1 command envelopes and requires `envelope.tick` to equal the current tick. The envelope contract stays 1; world `schemaVersion` is separate.
- The journal is append-only. Events carry `seq` (from 1), `tick` (the tick at which the command ran), and `type`. `advance` records `tick-advanced` at the pre-advance tick, then stores `nextTick`. Snapshot `events` are a copy of the journal. `stateHash` is SHA-256 of the canonical JSON of the whole state: object keys sorted by UTF-16 code units, array order kept, no whitespace. Undefined, functions, non-finite numbers, `-0`, holes, and host objects are rejected.

Command types: `admit`, `advance`, `age`, `appoint`, `arm-director`, `arm-wave`, `begin-life`, `break-link`, `change-health`, `change-need`, `change-relation`, `change-trust`, `close-health`, `close-inventory`, `close-need`, `close-relation`, `close-trust`, `collect`, `connect`, `consume`, `create-entity`, `create-record`, `decide`, `define-alert`, `define-network`, `define-option`, `define-relation`, `define-resource`, `define-role`, `define-skill`, `define-trust`, `deny`, `destroy-record`, `disburse`, `dismiss`, `draw-random`, `end-life`, `enlist`, `escalate`, `finish-structure`, `forget-proficiency`, `found-faction`, `give-birth`, `grant-access`, `grant-proficiency`, `inflict`, `lock-post`, `maintain-structure`, `need-utility`, `open-health`, `open-integrity`, `open-inventory`, `open-need`, `open-post`, `open-relation`, `open-structure`, `open-trust`, `perform`, `produce`, `propose-deal`, `raise-alert`, `record-arrival`, `remove-component`, `remove-entity`, `repair`, `repair-link`, `reveal-arrival`, `reveal-deal`, `revoke-access`, `run-structure`, `sabotage`, `seat`, `set-component`, `set-output`, `settle-deal`, `start-structure`, `strike-wave`, `study-record`, `succeed`, `supply`, `teach`, `transfer`, `unlock-post`, `unseat`, `withdraw-deal`, `work-structure`.

Scenario rules are still outside the kernel. `save()` returns a versioned document and does not write a file. The Godot presentation shell is not attached to this kernel.

## Second content pack (SIM-09 prep)

`tests/dualPackIsolation.test.js` runs The Last 100 Slice A host and the Ridge Watch host sequentially through the public kernel API with the same seed. Pack ids differ (`the-last-100.slice-a` vs `demo-outpost`), resource catalogs differ (Gold vs scrap/rations), and `stateHash` values differ. Neither world imports the other pack's stocks or rooms. This is not SIM-09 complete.

## Accounting (SIM-03)

Generic stock and stats. Resource names, units, and need names are identifiers. Nothing here names a room, a wage, or a currency.

- `resources` is a catalog of `{ unit }`. The unit is a label copied into each stock event. The kernel does not convert units.
- `inventories` is per entity. Amounts are positive safe integers. A zero balance is an absent key, not a stored zero. There is no command that sets an absolute balance.
- `needs` holds many named stats per entity, each `{ min, max, value }`. `health` holds one stat of that shape. Bounds are fixed when the stat opens.
- `produce`, `consume`, and `transfer` are the only stock changes. `change-need` and `change-health` are the only stat changes. `advance` and `draw-random` leave all four tables unchanged. Writing a component does not mint stock.
- A consume or transfer that would go negative throws `insufficient-stock` and does not clamp. A sum past the maximum safe integer throws `amount-overflow`. A stat delta that would leave its stored range throws `out-of-bounds` and does not clamp. Bounds may be negative when the opener says so. Inventory amounts may not.
- Unknown entities, closed inventories, undefined resources, and missing needs or health are rejected. An open inventory, need, or health blocks `remove-entity` until a close command records the ending values. Removed ids are not reused.
- The journal event stores the catalog unit and the resulting balances. Folding those events rebuilds the tables. The same seed and command list replays to the same hash.

A shared store is an entity with an inventory. Per-tick consumption stays a host/harness scenario rule (`survivalStep.js` / `dayCycle.js`), not a kernel `advance` side effect.

## Knowledge (SIM-04)

Generic holders and snapshots in `simulation/kernel/knowledge.js`. Skill names are identifiers. Bands, lesson prices, and scenario curricula stay in content packs. The game teaching module under `games/the-last-100/rules/teaching/` is not this kernel and is not imported here.

- `skills` stores `{ prerequisites }`. Each prerequisite is `{ skill, level }` with a positive level. The list is sorted by skill name. A skill cannot require itself, and every prerequisite must already be defined. Definitions are not edited in place.
- `proficiency` maps an entity to skill levels. A missing key means the entity does not hold that skill. `grant-proficiency` seeds a level only when it is absent. `forget-proficiency` removes it and journals the previous level.
- `teach` requires a different teacher and learner. The teacher must already hold the skill strictly above the learner. The learner gains one level, and only if the learner currently meets the prerequisites. The command moves the tick by its `ticks` value.
- `records` are `r1`, `r2`, … from `nextRecordSeq`. Creating one copies the creator's current level and admits the creator. `grant-access` and `revoke-access` change the reader list. Destroyed ids are not reused. A record stays after the creator forgets the skill or is removed.
- `study-record` spends ticks and raises the reader one level, never past the snapshot, and only if that reader is on the access list and meets the prerequisites. `perform` checks the held level and the prerequisites, then journals the action. It does not raise a level.
- `advance` does not restore a forgotten level. Forgetting a prerequisite leaves the dependent level in place and makes `perform` of that skill fail until the prerequisite is granted, taught, or studied again.
- Held proficiency blocks `remove-entity`. Records do not.

## Relations and decisions (SIM-05)

Directed bonds and utility choices. Names are identifiers. Factions, trust plots, and crew priorities stay in content packs. Nothing here names a room or a currency.

- `relationKinds` stores `{ min, max }`. `relations` stores a directed value from one entity to another. `open-relation` rejects a self-bond and a value outside the kind. `change-relation` rejects a step that would leave the range or overflow. It does not clamp. Closing the bond is explicit.
- Either endpoint of an open bond blocks `remove-entity`. The kind definition stays. Knowledge records still do not.
- `options` stores scored terms. A term reads a need, health, a defined skill's level (missing level is 0), an open bond, or a constant. The weight is a non-zero safe integer. The same signal cannot be listed twice.
- `decide` does not take a chosen name. It scores every option, picks the highest, and breaks ties by option name. The `decision-made` event lists every option, score, amount, and contribution. It does not spend ticks, draw from the RNG, or apply another command.
- A missing need, health record, skill name, entity, or bond fails the decision and writes nothing. `advance` does not choose.

## Life and succession (SIM-06)

Generic life records in `simulation/kernel/lifecycle.js`. An entity with no life record is not mortal. Names are identifiers. Households, wages, and rooms stay outside.

- `begin-life` attaches `{ born, age, lifespan, alive, parents, generation }` to an existing entity. Age starts below lifespan. Generation is 1 and parents are empty. `born` is the current tick. Age is not derived from the tick.
- `give-birth` takes one or two distinct living parents and creates the next entity id. The child starts at age 0. Generation is one more than the older parent. Parent order in the stored list is sorted. The child does not copy skills, stock, or bonds.
- `age` adds a positive amount. If that would reach lifespan, age stops at lifespan and a second event, `life-ended` with cause `lifespan`, is written in the same command. `end-life` records any other identifier cause and leaves age unchanged. Neither command deletes the entity, stock, skills, or bonds.
- A dead life record cannot age, give birth, produce, consume, transfer, teach, study, perform, decide, or change needs or health. Forgetting a skill still works, so knowledge is not trapped on the dead entity. A living reader can still study a record.
- `define-role` creates a vacant role. `appoint` fills it with a living holder. `succeed` requires the holder to be dead and the named successor to be a living descendant. The kernel does not pick the successor.
- A life record blocks `remove-entity`, so a parent id remains for lineage.

## Save and replay (SIM-07)

Documents only. `simulation/kernel/persistence.js` does not import a filesystem or network module. A host can store the canonical JSON string.

- Save format is 1. The document fields are `format`, `schemaVersion`, `stateHash`, and `state`. `state` is the whole world, including tick, seed, RNG, and journal. `stateHash` is SHA-256 of that state's canonical JSON.
- World `schemaVersion` is 8. Format 0 and format 2 fail with `unsupported-format`. Schema 7 and schema 9 fail with `unsupported-schema`. There is no migration. A hash that does not match the state fails with `hash-mismatch`. A missing field or non-JSON text fails with `invalid-save`. `plant`, `exchange`, and `defense` are object fields a save must contain.
- `loadKernel` restores that world. Further commands continue the tick, RNG, and journal sequence. A save taken after one batch, then loaded and given the remaining batches, matches a kernel that ran every batch.
- `replay(seed, batches)` and `replayLog` apply each command batch in order on a fresh kernel. The same batches produce the same `stateHash`. A different batch order does not. A replay log uses format 1 and schema 8 as well.

## Plant (SIM-08A)

Generic structures, posts, and directed utility links in `simulation/kernel/plant.js`. Names are identifiers. Rooms, wages, and bunker networks stay in content packs. Nothing here names a room.

- `plant.structures` stores one structure per entity: status `planned`, `building`, `ready`, `up`, or `down`, plus work, wear, condition, a material list, and a stock entity. `open-structure` plans it. `start-structure` consumes the materials. `work-structure` adds work and stops at the required amount. `finish-structure` sets status `up` and condition to the stored maximum.
- `plant.posts` is optional. `open-post` is allowed only after the structure is finished. `seat` and `unseat` change holders. `lock-post` and `unlock-post` hold a seated worker in place. A locked worker cannot be unseated.
- `set-output` names the resource, amount, and stock. `run-structure` requires status `up`, an output, and, when a post exists, at least one living holder. It produces into that stock, subtracts wear from condition, and sets status `down` at condition 0.
- `maintain-structure` consumes a named part from a stock, raises condition up to the maximum, and sets a down structure back to `up` when condition is above 0.
- `define-network`, `supply`, `need-utility`, `connect`, `break-link`, and `repair-link` describe directed links. A node supplies a network only while it is up, if it is a structure, and every network it needs is already live. Intact links carry that supply. A down structure does not forward. A second intact path keeps the consumer live. Breaking the last path journals the consumer as dark, and `run-structure` then fails with `utility-dark`.
- Those graph changes, plus finish, run, and maintain, also append `utilities-resolved` with sorted live and dark rows. `advance` does not build, staff, produce, or reroute.
- A structure, post, supply, need, or link endpoint blocks `remove-entity` with `entity-in-plant`.

## Exchange (SIM-08B)

Generic factions, trust, deals, and arrivals in `simulation/kernel/exchange.js`. Names are identifiers. Factions, currencies, and arrival stories stay in content packs.

- `found-faction` names an entity, a treasury inventory, and a capacity. `enlist` adds a different living entity. An optional fee moves stock from the treasury to that member. `dismiss` drops a member. `collect` moves stock from a member to the treasury. `disburse` moves it back. A full faction fails with `faction-full`. A short treasury fails with `insufficient-stock` and enlists nobody.
- `define-trust`, `open-trust`, `change-trust`, and `close-trust` store a directed bond with fixed bounds. A step that would leave the range fails with `out-of-bounds` and does not clamp.
- `propose-deal` records two bundles, an intention, and whether the second bundle will move. The proposal event omits the intention and the delivery flag. `settle-deal` always moves the pay bundle. It moves the other bundle only when delivery was stored. A stored trust step then rises or falls with that outcome. `reveal-deal` is what writes the intention into the journal. `withdraw-deal` closes an open deal without moving stock.
- Two proposals with the same public event and different intentions have different `stateHash` values. A save taken before settlement still holds the intention, and settling after `loadKernel` matches a direct replay.
- `record-arrival` stores a face and an intention. The recorded, admitted, and denied events include the face and omit the intention. `admit` requires a waiting arrival who can act. `deny` closes a waiting arrival. `reveal-arrival` writes the intention once.
- `advance` does not enlist, settle, admit, or move trust. A faction, treasury, member, trust endpoint, deal party, deal stock, arrival, or gate blocks `remove-entity` with `entity-in-exchange`.

## Defense (SIM-08C)

Generic alerts, a director, waves, integrity, sabotage, and repair in `simulation/kernel/defense.js`. Names are identifiers. Rooms and scenarios stay in content packs. A draw still happens only through `draw-random`.

- `define-alert` stores `{ min, max, value }`. `raise-alert` adds a non-zero step and fails with `out-of-bounds` rather than clamping.
- `arm-director` stores a level, a step, and a ceiling. `escalate` adds the step and stops on the ceiling. A further escalate fails with `director-capped`.
- `open-integrity` stores `{ max, value }` with value starting at max. `inflict` lowers it and stops at zero, journaling the applied amount. A target already at zero fails with `integrity-down`.
- `arm-wave` names a pressure, an alert, and one or more integrity targets. `strike-wave` adds director level to pressure, subtracts the alert, and applies that blow to each target in sorted id order. A blow below zero is stored as zero. A second strike fails with `wave-closed`.
- `sabotage` requires a living actor and a different target. It harms integrity. Optional link fields call the existing break-link path, so a broken utility goes dark. A second break of the same link rolls the harm back.
- `repair` consumes a named stock and raises integrity up to the stored maximum. A full target fails with `integrity-full`. A short stock fails with `insufficient-stock` and leaves integrity where it was.
- `advance` does not raise an alert, escalate, strike, or repair. An integrity record, wave target, sabotage actor, sabotage target, or stored link endpoint blocks `remove-entity` with `entity-in-defense`.

## Slice A host (SIM-08)

`games/the-last-100/host/` loads the Slice A descriptor and the content pack, asks the existing rules modules for the game decisions, and records the result in the generic kernel. The kernel gained no Last 100 rules. This is not a Godot session.

One mixed-crew run, seeds 1, 2, and 7:

- The template fits capacity 100 and the creation-point budget. Those points are not Gold.
- Gold is one stock. The electronics craft debits it. The journal shows one Gold produce and one Gold consume. No salary debit.
- Hydroponics spends its material bag. The kernel advances by that room's labor hours, then one teaching tick.
- Auto-fill seats a resident and job-lock holds the post.
- Teaching rules raise the learner one band. The kernel records one `teach` step.
- The generator-to-ventilation power edge breaks, ventilation goes dark, and the pause is acknowledged.
- Trade, refugees, and tower defense are not called.
- The same seed reloads from the post-craft save and replays to the same `stateHash`. The other seeds keep those outcomes and change the hash.
- `crew.shape.generalist-heavy` and `crew.shape.expert-heavy` are legal crews. The full lesson needs an expert teacher and a non-expert learner, so only the mixed template runs that path.

`games/the-last-100/host/STATUS.md` says the same limit: headless proof, not a finished playable bunker.

## Headless soak (not the acceptance gate)

`games/the-last-100/soak/` replays the Slice A host, then applies kernel `advance` only. `tests/theLast100Soak.test.js` is 4 tests: seeds 1, 2, and 7 for 72 extra hour-ticks, seed 1 for 168, a repeated same-seed hash, and the CLI JSON report. Measured twice with `node --test tests/theLast100Soak.test.js` on 2026-12-02, Node v22.22.3, Windows 10: 4 pass, 0 fail, `duration_ms` 1575.1019 and 4053.7367. The slower figure is mostly the CLI child process. The same seed, including a mid-run save/load, kept `stateHash`. Nothing threw.

The mixed crew is 8 residents, not 100. Slice A debits supplies once (food 16, water 16, oxygen 0, power 72 on this run). Further `advance` commands do not keep consuming, do not move needs or health, and do not age lives. Twenty seeds for 365 daily ticks was not run. `meetsAcceptanceGate` is false. Godot is not started. Printed `stateHash` values follow the kernel schema and are not a contract. Detail and the loggable CLI: `games/the-last-100/soak/STATUS.md`. `node scripts/soak-last100.js`.

## Pending work packages

The rest of SIM-10 (playable Godot UI and a full editor playthrough smoke), then SIM-11 through SIM-15, in `docs/SIMULATION_GOAL.md`. The Node bridge smoke and optional headless project load are in; they are not a playable vertical slice. The harness 365-day survival gate now passes with host-side consume/age/strike. SIM-13, SIM-14, and SIM-15 stay off the critical path until a playable vertical slice.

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

Environment: Windows 10, Node v22.22.3, shell PowerShell. `godot` is not on `PATH`; `GODOT_BIN` is unset. Godot 4.7.1 is installed under `%USERPROFILE%\craftera-tools\godot\` and the adapter resolves it:

- `%USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe`
- `%USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64.exe`

`Godot_v4.7.1-stable_win64_console.exe --version` prints `4.7.1.stable.official.a13da4feb`. Optional headless `--path games/the-last-100/godot --quit-after 2` exited 0. Command: `node --test "tests/**/*.test.js"`.

| Run | Tests | Pass | Fail | Duration |
| --- | --- | --- | --- | --- |
| Baseline, before SIM-01 files | 329 | 322 | 7 | 22276.7556 ms |
| After SIM-01 contract tests | 336 | 329 | 7 | 13615.3891 ms |
| SIM-02 kernel, measured on the `e8b1bf6` tree plus these files | 366 | 359 | 7 | 12466.152 ms |
| SIM-03 accounting, current `main` plus these files | 433 | 426 | 7 | 8215.531 ms |
| SIM-04 knowledge, current `main` plus these files | 454 | 447 | 7 | 9272.7813 ms |
| SIM-05 relations and decisions, current `main` plus these files | 470 | 463 | 7 | 27555.6523 ms |
| SIM-06 life and succession, current `main` plus these files | 489 | 482 | 7 | 27718.7577 ms |
| SIM-07 save and replay, current `main` plus these files | 510 | 503 | 7 | 15160.893 ms |
| SIM-08 Slice A host, current `main` plus these files | 531 | 524 | 7 | 15797.4794 ms |
| SIM-08A plant, current `main` plus these files | 558 | 551 | 7 | 42934.8286 ms |
| SIM-08B exchange, current `main` plus these files | 610 | 602 | 8 | 54548.3825 ms |
| SIM-08C defense, current `main` plus these files | 627 | 626 | 1 | 73740.1229 ms |
| SIM-09 harness, `--test-force-exit` on the current tree | 634 | 632 | 2 | 101369.0867 ms |
| PG-02 hermetic suite, current tree (2026-12-05) | 695 | 695 | 0 | 12852.0809 ms |
| PG-04/PG-05 council sidecar, current tree (2026-12-05) | 699 | 699 | 0 | 19481.4865 ms |
| PG-06/PG-07 gameflow + editor smoke, current tree (2026-12-05) | 701 | 701 | 0 | 29731.1153 ms |
| PG-08 Godot council UI smoke, current tree (2026-12-05) | 702 | 702 | 0 | 51781.0353 ms |
| PG-14/15/16 speed, records, difficulty, current tree (2026-12-05) | 710 | 710 | 0 | 52467.1365 ms |
| PG-19 crew jobs + teaching, current tree (2026-12-05) | 713 | 713 | 0 | 54763.6061 ms |
| PG-15 replay verification, current tree (2026-12-05) | 714 | 714 | 0 | 49248.3376 ms |
| PG-14 local entitlement restore, current tree (2026-12-05) | 717 | 717 | 0 | 46382.5113 ms |

The step from 336 to 366 is 30 tests: 8 already on `main` in `tests/theLast100Presentation.test.js` (TAP `ok 329` through `ok 336` in this run) and 22 new tests in `tests/simulationKernel.test.js`. Pass count 359 = 329 + 8 + 22. Fail count stayed 7. After that run, `dc91f0f` changed only `games/the-last-100/design/DESIGN_GRILL.md`. That file is not part of `npm test`.

SIM-03 measured `npm test` again on the same machine: 433 tests, 426 pass, 7 fail, `duration_ms` 8215.531. Nine new tests in `tests/simulationAccounting.test.js` passed (TAP `ok 291` through `ok 299` in that run). The 22 kernel tests passed in that run and are not among the seven failures. The count is higher than 366 because commits after `7d982db` added Last 100 content, crew, labor, infrastructure, Slice A, gold, and teaching tests. Those tests passed in that run. They are not kernel accounting. `node --check` on the kernel files and `tests/simulationAccounting.test.js` exited 0 before the suite.

SIM-04 measured `npm test` on Node v22.22.3: 454 tests, 447 pass, 7 fail, `duration_ms` 9272.7813. Eight new tests in `tests/simulationKnowledge.test.js` passed (TAP `ok 329` through `ok 336` in this run). The same seven test names failed. The count is 21 higher than the SIM-03 measurement: these 8 knowledge tests, plus tests from commits after `a6449fa` (progression, construction, and the headless slice harness). Those other tests passed. `node --check` on `simulation/kernel/knowledge.js` exited 0 before the suite. The phrase "in this run" in the SIM-02 paragraph above refers to the SIM-02 run, not to these TAP numbers.

SIM-05 measured `npm test` on Node v22.22.3: 470 tests, 463 pass, 7 fail, `duration_ms` 27555.6523. Seven new tests in `tests/simulationDecisions.test.js` passed (TAP `ok 307` through `ok 313`). The same seven test names failed. The count is higher than the SIM-04 measurement of 454 because other committed and working-tree tests were present. Those tests passed. They are not kernel decisions. `node --check` on `simulation/kernel/relations.js` and `simulation/kernel/decisions.js` exited 0 before the focused simulation tests.

SIM-06 measured `npm test` on Node v22.22.3: 489 tests, 482 pass, 7 fail, `duration_ms` 27718.7577. Six new tests in `tests/simulationLifecycle.test.js` passed (TAP `ok 344` through `ok 349`). The same seven test names failed. The count is higher than the SIM-05 measurement of 470 because commits after `e04f793` added further game tests that passed in this run, plus these 6 life tests. `node --check` on `simulation/kernel/lifecycle.js` exited 0 before the focused simulation tests.

SIM-07 measured `npm test` on Node v22.22.3: 510 tests, 503 pass, 7 fail, `duration_ms` 15160.893. Four new tests in `tests/simulationPersistence.test.js` passed (TAP `ok 350` through `ok 353`). The same seven test names failed. The count is higher than the SIM-06 measurement of 489 because other tests on the tree passed in this run, plus these 4 persistence tests. `node --check` on `simulation/kernel/persistence.js` exited 0 before the focused kernel tests.

SIM-08 measured `npm test` on Node v22.22.3: 531 tests, 524 pass, 7 fail, `duration_ms` 15797.4794. Four new tests in `tests/theLast100Scenario.test.js` passed (TAP `ok 455` through `ok 458`). The same seven test names failed. The count is higher than the SIM-07 measurement of 510 because other tests on the tree passed in this run, plus these 4 scenario tests. `node --check` on `games/the-last-100/host/index.js` exited 0 before that suite. The kernel directory was not part of this change.

SIM-08A measured `npm test` on Node v22.22.3: 558 tests, 551 pass, 7 fail, `duration_ms` 42934.8286. Four new tests in `tests/simulationPlant.test.js` passed (TAP `ok 360` through `ok 363`). The same seven test names failed. The count is higher than the SIM-08 measurement of 531 because other tests on the tree passed in this run, plus these 4 plant tests. `node --check` on `simulation/kernel/plant.js` exited 0 before the focused kernel tests. `games/the-last-100/host/` was not part of this change.

SIM-08B measured `npm test` on Node v22.22.3: 610 tests, 602 pass, 8 fail, `duration_ms` 54548.3825. Four new tests in `tests/simulationExchange.test.js` passed (TAP `ok 326` through `ok 329`). The same seven environment failures failed, plus `project.godot is Godot 4.7 with orthographic cutaway main scene` (TAP `not ok 488`) because `run/main_scene` is `res://scenes/main_menu.tscn`. That presentation file was not part of this change. The count is higher than the SIM-08A measurement of 558 because other tests on the tree passed in this run, plus these 4 exchange tests. `node --check` on `simulation/kernel/exchange.js` exited 0 before the focused kernel tests. `games/the-last-100/host/` was not part of this change.

SIM-08C measured `npm test` on Node v22.22.3: 627 tests, 626 pass, 1 fail, `duration_ms` 73740.1229. Four new tests in `tests/simulationDefense.test.js` passed (TAP `ok 326` through `ok 329`). The only failure was `ollamaFreeKey` (TAP `not ok 166`). The six Godot spawn tests passed in this run. The count is higher than the SIM-08B measurement of 610 because other tests on the tree passed in this run, plus these 4 defense tests. `node --check` on `simulation/kernel/defense.js` exited 0 before the focused kernel tests. `games/the-last-100/host/` was not part of this change.

SIM-09 original harness measure used `node --test --test-force-exit "tests/**/*.test.js"` on Node v22.22.3: 634 tests, 632 pass, 2 fail. Survival follow-up 2026-12-02 focused `node --test tests/simulationHarness.test.js tests/theLast100DayCycle.test.js tests/theLast100Sidecar.test.js`: 10 pass, 0 fail, `duration_ms` 8071.6302. `meets365DaySurvivalGate` is true for the acceptance clock stress.

Historical failure set (all rows resolved by 2026-12-05):

| Test | Former cause / resolution |
| --- | --- |
| `launch startet installierte Experience real (Godot startet)` | Former `spawn godot ENOENT`; Godot 4.7.1 now found under `craftera-tools`. |
| `play baut das Projekt und startet Godot real (Exit 0)` | Former `spawn godot ENOENT`; now passes. |
| `RuntimeSession start/stop steuert Godot real` | Former `spawn godot ENOENT`; now passes. |
| `RuntimeSession restart startet neu` | Former `spawn godot ENOENT`; now passes. |
| `RuntimeSession pause setzt Zustand paused` | Former `spawn godot ENOENT`; now passes. |
| `testAsPublished baut Package und startet Godot real (Exit 0)` | Former `spawn godot ENOENT`; now passes. |
| `ollamaFreeKey liest OLLAMA_FREE_KEY_* aus der Umgebung` | Was non-hermetic; the test now sets and restores its own env value, and a second test covers the `null` path. |
| `project.godot is Godot 4.7 with orthographic cutaway main scene` | Seen in the SIM-08B run only; not reproduced since. |

The 2026-12-05 suite has no failing tests.

Static check: `node --check` on each `simulation/kernel/*.js` file and on `tests/simulationContract.test.js` exited 0 before the final suite. The final `npm test` loaded the updated `tests/simulationKernel.test.js` (the uint32-wrap xoshiro assertion) and that test passed.

Runtime note from SIM-01, not re-run for SIM-02: `node server/src/index.js` with `PORT=3017` answered `GET http://127.0.0.1:3017/health` with HTTP 200 and JSON `status` `ok`, `service` `craftera`. That verified the UGC shell, not a simulation tick. SIM-02 does not need the server.

## Known defects and technical debt

- Earlier runs on this machine failed every test that starts a real Godot process with `spawn godot ENOENT`. Godot 4.7.1 is now present under `%USERPROFILE%\craftera-tools\godot\`, the adapter resolves it without a PATH entry, and the six spawn tests pass.
- `docs/DEVELOPMENT_PLAN.md` now records that Godot is installed locally but not on `PATH`; AP-7.1's terminal check is satisfied by the adapter candidate path, not by `godot --version`.
- The Ollama key test is hermetic as of 2026-12-05. Early authoring tools remain Codex and OpenCode Go only; do not add providers for SIM-10.
- D-003 still says the Godot adapter is pending, while `runtime/godot/` contains a compiler and the local Godot runs it.
- There is no in-process JavaScript host for Godot. The presentation shell does not load `simulation/kernel/`. Mobile export therefore cannot run the kernel yet. That is an open gate, not a second implementation.
- The kernel uses CommonJS relative imports, like the contract. A later Godot host has to load that format. No second copy of the kernel was added. The mobile-authority decision is `docs/adr/ADR-SIM-002-godot-kernel-authority.md` (D-007): bundled JS host spike, no GDScript port, desktop sidecar remains the reference.
- Android build 2026-12-05 (`1b456e9b`, Redmi 2201117TY, Android 13): APK export/install passed (68,090,012 bytes), but a launch while the device was locked/sleeping failed Vulkan surface creation and crashed in `VkThread`; the secure keyguard blocked visual verification. See `games/the-last-100/godot/DEVICE_TEST.md`.
- The kernel returns a save document and does not write it. A host that wants a file stores `saveJson()` itself. Older world schemas are rejected rather than migrated.

## External blockers

- Godot 4 executable (the adapter looks for a 4.7.1 Windows console build, then falls back to `godot` on `PATH`).
- Android SDK, already recorded against AP-14 in `docs/SKIPPED_POINTS.md`.
- iOS/Xcode verification needs macOS. This machine is Windows.
- No API key is required for the simulation. Gameplay must not call an LLM. Early phase authoring stays on Codex and OpenCode Go. Do not expand the BYOK provider set for SIM-10 or the first playable slice.

## Next actionable task

The rest of SIM-10, tracked as PG-09 plus the remaining slice work in [`PERSISTENT_GOAL.md`](PERSISTENT_GOAL.md). The sidecar trade/refugee/defense/save-load/speed/record/job/teach commands, the end-to-end gameflow smoke, the Godot council panel, and the full editor playthrough smoke are in and tested. The desktop loop now covers create crew, assign jobs, train, build, trade, handle arrivals, defend, advance, inspect, and save/reload. Remaining: a single uninterrupted interactive playthrough video, store purchase/restore, global leaderboard backend, and the mobile kernel-authority implementation. SIM-15's 365-day report passes escalation, recovery, and speed-independence checks; global score comparability stays tied to SIM-14. The bunker can already load `data/live/sim_accept_report.json`, and `node scripts/smoke-last100-bridge.js` proves sidecar + file chips + advance. The harness 365-day survival gate can pass; the seeded HUD file is still not a survival claim. Godot still does not spawn Node. SIM-10 is not complete.
