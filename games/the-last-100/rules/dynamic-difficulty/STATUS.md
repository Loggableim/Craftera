# Dynamic difficulty / escalating pressure stubs

After Slice A. **Not in Slice A.** Post-tutorial. Not the kernel.

`createDynamicDifficultyRules(table?)` seeds calm / standard / harsh curves (`base`, `slopePerDay`, `ceiling`). `advancePressure` raises a 0..ceiling pressure from elapsed ticks (1 hour, 24 ticks/day). `currentPressure` / `currentModifiers` expose **data tags** for raid frequency, resource drain, fault rate, sabotage risk, and disease pressure. Those tags are not applied to the kernel. Time-only: bunker strength and recovery windows are not modeled.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`, `postTutorial: true`.

Tests: `tests/theLast100DynamicDifficulty.test.js`.
