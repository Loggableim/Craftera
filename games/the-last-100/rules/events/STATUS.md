# Random event rules (consequential choices)

After Slice A. **Not in Slice A.** Not the kernel. Not a narrative AI generator.

`createEventRules(table?)` catalogs weighted incidents with **player choices**. Each choice applies immediate tags/flags and may queue **delayed** consequences (`afterDays`). `advanceDay` fires due payloads. Journal tracks `flags`, `attraction`, `morale`, and `pendingConsequences`.

`draw` is deterministic from a seed string or an injected rng (`[0, 1)`). Flag gates (`requiresFlags` / `blocksIfFlags`) filter the pool. Tags stay **off** the kernel (`appliedToKernel: false`).

Legacy `resolve` only works for single-choice (auto) events; multi-choice events require `resolveChoice`.

Design: `design/EVENTS.md`. Optional pack: `content/events.json`.

Tests: `tests/theLast100Events.test.js`.
