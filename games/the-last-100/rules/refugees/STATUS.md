# Refugee admit-preview rules

Slice **B** game-specific rules. **Not in Slice A.** Not the kernel and not a world step.

`createRefugeeRules(table)` rolls hidden intent **before** the player admits or denies. The public preview is at most two interview sentences (which may be lies) plus a **health-only** medical report. Raw intent, hostility, and a suspicion meter never appear on that preview. A saboteur can pass the preview and still be admitted. After sabotage, `recordSabotage` journals a quote of a false interview sentence.

Hosts pass `content/refugees.json` (already parsed). Optional `intents` / `sentences` catalogs override the module defaults. This folder does not import `simulation/kernel`.

Flags: `sliceBOnly: true`, `includedInSliceA: false`.

**Out of scope here:** probation, access permissions, loyalty evolution, Slice A harness wiring.

Tests: `tests/theLast100Refugees.test.js`.
