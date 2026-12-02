# Craftera Simulation Engine — The Last 100

Status: proposed implementation goal, not implemented. First priority for the next development cycle. Preserve the existing UGC platform vision and code.

## Product goal
Build a reusable, deterministic, offline-first simulation core and prove it with a genuinely playable standalone mobile-first game, The Last 100 (working title). Godot 4 is the intended presentation/export layer. Audit the existing JavaScript engine/runtime before choosing the integration boundary; document an ADR comparing reuse of JS, a portable core, and GDScript. Do not maintain two competing authoritative simulations. Avoid rewriting working components without evidence.

## Game design
Humanity's last 100 survivors form a settlement. Each is a persistent individual with age, health, needs, personality, skills, knowledge, relationships and autonomous decisions. Knowledge is mortal: when its last holder dies, a capability can be lost unless taught or preserved in records. The player sets priorities, assigns scarce resources and encourages teaching, rather than micromanaging every action. Decisions trade immediate survival against long-term resilience. The core loop is observe risks → set priorities → advance time → inspect consequences → adapt. Start with food, water, medicine, shelter and energy; professions include farmer, medic, engineer and teacher. Model births, deaths and succession; do not model sensitive real-world demographic claims. Use fictional scenarios and configurable rules.

## Architecture and invariants
- Separate simulation state, commands, rules, presentation and content. No game-specific rules in generic core.
- Stable entity IDs, seeded PRNG, fixed logical ticks, deterministic ordering, versioned data schemas, explicit units and validation.
- Generic modules: clock/scheduler, entity registry, command validation, event journal, resources, needs/health, skills/knowledge, relationships, utility-based NPC decisions, lifecycle, persistence and replay.
- Knowledge: distinguish proficiency, prerequisites, holders and records; teaching consumes time and requires a learner and teacher; records require creation and access. Lost knowledge disables dependent actions until recovered through a defined rule. Never silently recreate knowledge.
- Resource accounting: nonnegative inventories, explicit production/consumption, bounded stats, valid references and atomic actions. Explain NPC decisions and causal chains through event logs.
- Save includes tick, RNG state, schema version and world state. Replay from seed and commands must reproduce canonical state. No network or paid LLM required at runtime.
- Game-specific content lives in versioned data packs. Provide a second tiny synthetic scenario to prove reuse without copying the core.
- Godot UI: mobile portrait-first, readable overview, survivor list/detail, knowledge-at-risk view, resource dashboard, priorities, event timeline, pause and advance controls. Use placeholder visuals initially. No mandatory monetization, cloud, multiplayer or marketplace in MVP.

## Ordered work items (one per autonomous run)
- [ ] SIM-01: Audit repository, existing tests and runtime; run baseline; record blockers and architecture ADR, paths and integration contracts.
- [ ] SIM-02: Implement deterministic clock, RNG, entities, commands and event journal with tests.
- [ ] SIM-03: Implement resources, needs, health and invariant tests.
- [ ] SIM-04: Implement skills, knowledge, teaching, records, prerequisites and knowledge-loss tests.
- [ ] SIM-05: Implement relationships and explainable autonomous NPC decisions.
- [ ] SIM-06: Implement aging, death, births and generational succession with tests.
- [ ] SIM-07: Implement versioned save/load and deterministic replay.
- [ ] SIM-08: Build The Last 100 scenario with exactly 100 initial survivors, configurable balance and player priorities; playable headless loop.
- [ ] SIM-09: Build headless simulation harness and balance reports; run acceptance scenarios and second data pack.
- [ ] SIM-10: Connect Godot 4 to authoritative simulation; implement playable UI and end-to-end smoke tests.
- [ ] SIM-11: Verify mobile layout and performance; build and test Android on available device/emulator; document iOS export prerequisites and verify on macOS/Xcode when available.
- [ ] SIM-12: Playtest, fix defects, document setup, controls, architecture, limitations and release readiness.

## First acceptance gate (headless)
Run the actual code, not mocked output. Provide reproducible commands, seed, environment, timings and test results.
1. Initialize exactly 100 distinct valid survivors and run at least 365 daily ticks without invalid state or crash; extinction is a valid outcome, not a crash.
2. Same seed and command sequence produces identical canonical state; save/load mid-run preserves future results.
3. Controlled scenario: death of sole knowledge holder removes dependent capability; prior successful teaching or accessible record preserves a defined recovery path.
4. Controlled scenario: player priority changes produce measurable different outcomes; NPC decisions are explainable.
5. Run at least 20 seeds for 365 ticks and report population, resource shortages, knowledge losses and runtime; report failures rather than hiding them. Include a second small scenario using the same core.
6. Demonstrate a playable Godot vertical slice separately: observe, change priorities, advance, inspect consequences, save/reload. Android/iOS builds are separate gates, not implied by headless success.

## Agent workflow
Follow existing CONSISTENT_GOAL verification discipline. One SIM item per run; inspect current code and tests, implement, run static checks and relevant unit/integration tests, verify real behavior, update checkbox only with evidence, commit with SIM-xx prefix. Record blockers and dependencies; do not mark skipped work complete. If Godot/SDK/Xcode unavailable, continue independent headless work and explicitly leave platform gate open. Do not delete existing platform code or change its goals silently. No fake UI, test counts or release claims. Stop after acceptance gates and summarize remaining risks.
