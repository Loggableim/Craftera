# Random event table stubs

After Slice A. **Not in Slice A.** Not the kernel. Not a narrative generator.

`createEventRules(table?)` catalogs weighted events (`pipe-burst`, `raid-warning`, `morale-dip`, `scrap-find`, `filter-clog`, `holiday-cheer`) with severity and effect tags. `draw` is deterministic from a seed string or an injected rng (`[0, 1)`). `schedule` / `resolve` / `dismiss` keep a journal; tags are **not** applied to the kernel.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`, `narrativeAi: false`.

Tests: `tests/theLast100Events.test.js`.
