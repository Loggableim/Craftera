# Simulation speed entitlements

Monetization **flags only**. No store IAP. Not a world step and not the kernel.

`createSpeedRules(table?)` keeps 1x always free. `unlock2x` / `unlock5x` are offline entitlement flags (EUR 0.99 / 3.99 as data constants for later store wiring). 5x includes 2x. `selectSpeed(1|2|5)` rejects locked speeds. `wallClockFactor` is the only pacing number.

`selectSpeed` takes entitlements + a speed and returns entitlements. It does not take or return simulation state, hashes, or ticks. Speed does not mutate outcomes. Free 1x is not artificially delayed.

Hosts may pass `content/time.json`. This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Speed.test.js`.

Sidecar integration (2026-12-05): `createSidecarSession({ entitlements })` carries the flags; snapshot `speed` exposes selected/unlocked/wallClockFactor/persisted; commands `speed-status`, `speed-select`, and `speed-restore`. With `persistEntitlements: true` (the CLI) the selected speed and unlocks live in `platform/entitlements/localEntitlements.js` (`entitlements.json`) and survive sessions/save-load. `tests/theLast100SpeedSidecar.test.js` proves 1x vs. 5x produce the same kernel `stateHash`; `tests/theLast100LocalEntitlements.test.js` proves local restore. No store purchase is wired; CLI `--unlock-2x/--unlock-5x` is internal demo QA only.
