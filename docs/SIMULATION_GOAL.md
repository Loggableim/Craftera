# Craftera Simulation Engine — The Last 100

Status: active cycle. SIM-01 through SIM-08A are accepted. The kernel has a deterministic clock, seeded RNG, stable entity ids, ordered commands, an append-only journal, resource and health accounting, skills and records, directed relations, explainable utility decisions, a life record, versioned save/replay documents, and generic structures, posts, and utility links. A headless Slice A host drives that kernel. This package did not rework that host. Preserve the existing UGC platform vision and code.

## Product goal
Build a reusable, deterministic, offline-first simulation core and prove it with a genuinely playable standalone mobile-first game, The Last 100 (working title). Godot 4 is the intended presentation/export layer. Audit the existing JavaScript engine/runtime before choosing the integration boundary; document an ADR comparing reuse of JS, a portable core, and GDScript. Do not maintain two competing authoritative simulations. Avoid rewriting working components without evidence.

## Game design
The binding game-specific specification is [The Last 100 Master Game Design Goal](../games/the-last-100/GOAL.md). Build a bunker management, construction, economy and tower-defense simulator. Initial capacity is 100; the player selects a founding crew using a limited creation-point budget separate from starting Gold. No recurring salaries. Residents consume physical supplies. Experts teach novices; knowledge may be lost. External recruitment, refugees with pre-generated hidden intentions, dynamic clans, risky trade, room construction, utilities, maintenance and defense are core mechanics. Keep the bunker central. Use fictional configurable scenarios.

## Architecture and invariants
- Separate simulation state, commands, rules, presentation and content. No game-specific rules in generic core.
- Stable entity IDs, seeded PRNG, fixed logical ticks, deterministic ordering, versioned data schemas, explicit units and validation.
- Generic modules: clock/scheduler, entity registry, command validation, event journal, resources, needs/health, skills/knowledge, relationships, utility-based NPC decisions, lifecycle, persistence and replay.
- Knowledge: distinguish proficiency, prerequisites, holders and records; teaching consumes time and requires a learner and teacher; records require creation and access. Lost knowledge disables dependent actions until recovered through a defined rule. Never silently recreate knowledge.
- Resource accounting: nonnegative inventories, explicit production/consumption, bounded stats, valid references and atomic actions. Explain NPC decisions and causal chains through event logs.
- Save includes tick, RNG state, schema version and world state. Replay from seed and commands must reproduce canonical state. No network or paid LLM required at runtime.
- Game-specific content lives in versioned data packs. Provide a second tiny synthetic scenario to prove reuse without copying the core.
- Godot UI: mobile-first, orientation validated by playtesting, readable overview, survivor list/detail, knowledge-at-risk view, resource dashboard, priorities, event timeline, pause and advance controls. Use placeholder visuals initially. No mandatory monetization, cloud, multiplayer or marketplace in MVP.

## Ordered work items (one per autonomous run)
- [x] SIM-01: Audit repository, existing tests and runtime; run baseline; record blockers and architecture ADR, paths and integration contracts. Evidence: `docs/adr/ADR-SIM-001-simulation-kernel.md`, `docs/SIMULATION_STATUS.md`, `simulation/contract.js` (verified 2026-12-02; kernel not started).
- [x] SIM-02: Implement deterministic clock, RNG, entities, commands and event journal with tests. Evidence: `simulation/kernel/`, `tests/simulationKernel.test.js` (22 tests). `npm test` on 2026-12-02, Node v22.22.3: 366 tests, 359 pass, 7 fail, `duration_ms` 12466.152. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test.
- [x] SIM-03: Implement resources, needs, health and invariant tests. Evidence: `simulation/kernel/` schema 2, `tests/simulationAccounting.test.js` (9 tests). `npm test` on 2026-12-02, Node v22.22.3: 433 tests, 426 pass, 7 fail, `duration_ms` 8215.531. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test.
- [x] SIM-04: Implement skills, knowledge, teaching, records, prerequisites and knowledge-loss tests. Evidence: `simulation/kernel/knowledge.js` schema 3, `tests/simulationKnowledge.test.js` (8 tests). `npm test` on 2026-12-02, Node v22.22.3: 454 tests, 447 pass, 7 fail, `duration_ms` 9272.7813. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test.
- [x] SIM-05: Implement relationships and explainable autonomous NPC decisions. Evidence: `simulation/kernel/relations.js`, `simulation/kernel/decisions.js`, schema 4, `tests/simulationDecisions.test.js` (7 tests). `npm test` on 2026-12-02, Node v22.22.3: 470 tests, 463 pass, 7 fail, `duration_ms` 27555.6523. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test.
- [x] SIM-06: Implement aging, death, births and generational succession with tests. Evidence: `simulation/kernel/lifecycle.js`, schema 5, `tests/simulationLifecycle.test.js` (6 tests). `npm test` on 2026-12-02, Node v22.22.3: 489 tests, 482 pass, 7 fail, `duration_ms` 27718.7577. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test.
- [x] SIM-07: Implement versioned save/load and deterministic replay. Evidence: `simulation/kernel/persistence.js`, save format 1, world schema 5, `tests/simulationPersistence.test.js` (4 tests). `npm test` on 2026-12-02, Node v22.22.3: 510 tests, 503 pass, 7 fail, `duration_ms` 15160.893. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test.
- [x] SIM-08: Build The Last 100 scenario with capacity 100, validated point-budget crew creation, separate Gold, no wages, configurable balance and player priorities; playable headless loop. Evidence: `games/the-last-100/host/`, `tests/theLast100Scenario.test.js` (4 tests). `npm test` on 2026-12-02, Node v22.22.3: 531 tests, 524 pass, 7 fail, `duration_ms` 15797.4794. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test. Headless only; Godot is not wired.
- [x] SIM-08A: Implement generic construction, room staffing, utility dependencies, maintenance and production/logistics; test cascading failures. Evidence: `simulation/kernel/plant.js`, world schema 6, `tests/simulationPlant.test.js` (4 tests). `npm test` on 2026-12-02, Node v22.22.3: 558 tests, 551 pass, 7 fail, `duration_ms` 42934.8286. The 7 failures are the existing Godot `ENOENT` spawns and the non-hermetic `ollamaFreeKey` test. The Last 100 host was not changed.
- [ ] SIM-08B: Implement faction economy, recruitment, risky trade, hidden NPC intentions, admission and trust; test honest/dishonest deals and arrivals.
- [ ] SIM-08C: Implement fictional defense waves, alert levels, escalating threat director, room/utility damage, sabotage, repair and resource costs; integrate playable bunker loop.
- [ ] SIM-09: Build headless simulation harness and balance reports; run acceptance scenarios and second data pack.
- [ ] SIM-10: Connect Godot 4 to authoritative simulation; implement playable UI and end-to-end smoke tests.
- [ ] SIM-11: Verify mobile layout and performance; build and test Android on available device/emulator; document iOS export prerequisites and verify on macOS/Xcode when available.
- [ ] SIM-12: Playtest, fix defects, document setup, controls, architecture, limitations and release readiness.

## First acceptance gate (headless)
Run the actual code, not mocked output. Provide reproducible commands, seed, environment, timings and test results.
1. Initialize a valid player-selected crew within the point budget and capacity 100; test both generalist-heavy and expert-heavy starts. Separately stress-test 100 distinct residents for at least 365 daily ticks without invalid state or crash; extinction is a valid outcome, not a crash.
2. Same seed and command sequence produces identical canonical state; save/load mid-run preserves future results.
3. Controlled scenario: death of sole knowledge holder removes dependent capability; prior successful teaching or accessible record preserves a defined recovery path.
4. Controlled scenario: player priority changes produce measurable different outcomes; NPC decisions are explainable.
5. Run at least 20 seeds for 365 ticks and report population, resource shortages, knowledge losses and runtime; report failures rather than hiding them. Include a second small scenario using the same core.
6. Demonstrate a playable Godot vertical slice separately: create crew, observe, assign jobs, train, build, trade, handle arrivals and defend, advance, inspect consequences, save/reload. Android/iOS builds are separate gates, not implied by headless success.

7. Verify no recurring salary debits, independent creation points and Gold, shared gold inventory for currency and industrial consumption, valid construction and utility accounting, deterministic hidden intentions, honest and dishonest trade, and attack/repair consequences.

## Post-vertical-slice product gates
- [ ] SIM-13: Implement free 1x and paid 2x/5x speed entitlements (EUR 0.99/3.99 target prices), platform purchase/restore and deterministic speed-equivalence tests; no artificial delays.
- [ ] SIM-14: Implement local survival records and optional verified global leaderboard ranked by simulated survival duration; backend validation, replay/anti-cheat, privacy and versioned rules. Offline gameplay remains independent. No fake rankings.
- [ ] SIM-15: Verify long-run difficulty escalation based on time and bunker strength, fair warning/recovery, meaningful defense and comparable leaderboard scores across speed settings.

These are follow-on product gates, not prerequisites for the first offline engine test. The active game specification governs room simplicity, manually routed paid utility networks, flexible room assignment, talent-based learning, simple research, quality of life and Survival-only launch scope.

## Agent workflow
Follow existing CONSISTENT_GOAL verification discipline. One SIM item per run; inspect current code and tests, implement, run static checks and relevant unit/integration tests, verify real behavior, update checkbox only with evidence, commit with SIM-xx prefix. Record blockers and dependencies; do not mark skipped work complete. If Godot/SDK/Xcode unavailable, continue independent headless work and explicitly leave platform gate open. Do not delete existing platform code or change its goals silently. No fake UI, test counts or release claims. At the first offline acceptance gate, summarize results and blockers before proceeding to follow-on product gates in order; stop after all applicable gates and summarize remaining risks.
