# Simulation speed entitlements

Monetization **flags only**. No store IAP. Not a world step and not the kernel.

`createSpeedRules(table?)` keeps 1x always free. `unlock2x` / `unlock5x` are offline entitlement flags (EUR 0.99 / 3.99 as data constants for later store wiring). 5x includes 2x. `selectSpeed(1|2|5)` rejects locked speeds. `wallClockFactor` is the only pacing number.

`selectSpeed` takes entitlements + a speed and returns entitlements. It does not take or return simulation state, hashes, or ticks. Speed does not mutate outcomes. Free 1x is not artificially delayed.

Hosts may pass `content/time.json`. This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Speed.test.js`.
