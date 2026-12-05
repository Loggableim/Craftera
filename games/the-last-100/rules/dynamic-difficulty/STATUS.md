# Dynamic difficulty / escalating pressure stubs

After Slice A. **Not in Slice A.** Post-tutorial. Not the kernel.

`createDynamicDifficultyRules(table?)` seeds calm / standard / harsh curves (`base`, `slopePerDay`, `ceiling`). Pressure is `min(ceiling, timePressure + attraction)`. Time pressure rises from elapsed ticks (1 hour, 24 ticks/day). Optional bunker **attraction** (population / capacity, built rooms / 16, gold softcap) raises hostile attention so a bigger bunker draws more pressure. Omit attraction / bunker stats for the prior time-only path. `attractionOf` is a pure helper. `currentPressure` / `currentModifiers` / `advancePressure` expose **data tags** for raid frequency, resource drain, fault rate, sabotage risk, and disease pressure. Those tags are not applied to the kernel. Recovery windows are not modeled.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`, `postTutorial: true`, `bunkerStrength: true`, `recoveryWindows: false`.

Design: `design/PROGRESSION_ARC.md`. Tests: `tests/theLast100DynamicDifficulty.test.js`.

Long-run evidence 2026-12-05: `node scripts/sim-difficulty-report.js` runs 365 days for calm/standard/harsh over **20 deterministic bunker-growth seeds**, checks time escalation, profile ordering, smooth band transitions (max daily jump <= 0.03), damage recovery (lower attraction → lower pressure after a raid), and speed independence (1x/2x/5x fingerprints identical). It reports per-profile min/median/max day-365 pressure and recovery. This is a report over the existing rules, not a new recovery state machine. `tests/theLast100DifficultyReport.test.js` locks the checks.
