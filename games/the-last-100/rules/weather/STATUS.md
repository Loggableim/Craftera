# Weather / season stubs

After Slice A. **Not in Slice A.** Not the kernel.

`createWeatherRules(table?)` cycles seasons from simulated ticks (1 hour, 24 ticks/day from the time pack; 30 days/season). `advanceWeather` / `currentSeason` / `currentWeather` expose weather ids and **data tags** for production and needs (`cooling-demand`, `filter-load`, `water-drain`, …). Those tags are not applied to kernel resources or needs.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`.

Tests: `tests/theLast100Weather.test.js`.
