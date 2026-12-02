# The Last 100 headless soak

Status: clock-stability check. Not a Godot session, not a playable bunker, and not the 365-day acceptance gate.

`soak({ extraTicks, seeds, templateId, difficultyId, saveLoad })` replays `runSliceAScenario`, then applies kernel `advance` in chunks of `ticksPerDay` (24). Each seed runs twice: once with a mid-run `save` / `loadKernel` (object and `saveJson`), and once as a continuous clock. The two `stateHash` values must match. Different seeds must not share a hash. A throw fails the run.

## How to run

From the repo root:

```
node --test tests/theLast100Soak.test.js
node scripts/soak-last100.js
node scripts/soak-last100.js --ticks 168 --seeds 1
node scripts/soak-last100.js --help
```

The CLI prints one JSON object on stdout. `env` is Node's `process.version`, `platform`, and `arch`, so a redirected log keeps the machine next to the hashes. Exit 0 means every seed matched. Exit 1 means a throw or a hash drift. Exit 2 means a bad argument.

Default is seeds `1`, `2`, and `7`, 72 extra hour-ticks, save/load on. `npm test` loads `tests/theLast100Soak.test.js` with the rest of the suite. That file stays inside 72–168 extra ticks and a few seeds.

## Measured

Environment: Windows 10, Node v22.22.3, win32 x64, PowerShell. Command: `node --test tests/theLast100Soak.test.js` on 2026-12-02. Result: 4 tests, 4 pass, 0 fail. Two runs: `duration_ms` 1575.1019 and 4053.7367. The slower run spent 2874 ms inside the CLI child process. The in-process profile (seeds 1, 2, 7, 72 extra ticks, two repeats, mid-run save/load) took 252 ms. Seed 1 for 168 extra ticks took 43 ms.

`crew.shape.mixed` on `standard` ends Slice A at tick 41 with 8 resident lives. Gold stays 60. The host debits supplies once during that scenario, so `supplyStocksSimulated` is true: food 16, water 16, oxygen 0, power 72. The extra clock does not change those stocks.

| Seeds | Extra hour-ticks | Save tick | End tick | `stateHash` on this run |
| --- | --- | --- | --- | --- |
| 1 | 72 | 65 | 113 | `7d1dcc597c1401c3a9370d431178ae1c50eb1aa3e86ef2c13554036f5499db18` |
| 2 | 72 | 65 | 113 | `e4f7d46893be8e8d5155eb9bcc1a088ce123c659f6bbeab337cb9a005c888438` |
| 7 | 72 | 65 | 113 | `dd72ca46d02cc15d2e4d59ceef7a175d1c89ec6b959bb061174a5904158de35c` |
| 1 | 168 | 113 | 209 | `206ff272a080c046878323531ed73dab9104e98ee8858a091a4cdf74a340cd78` |

The same seed matched across the save/load run and the continuous run. Nothing threw.

Those digests are a log of this working tree, not a frozen contract. The tree also had uncommitted kernel edits (a schema 7 `exchange` object). A later kernel schema changes `stateHash` even when the soak commands stay the same. Re-run the CLI to print the hashes for the tree you have. Tick, crew size, Gold, and the supply numbers above come from the Slice A host plus `advance`, which does not rewrite those stocks.

## Limits

- Extra ticks are only `advance`. Each batch appends one `tick-advanced` event. If that changes stock, lives, needs, health, skills, entities, or the RNG, the soak throws `clock-mutated-world` instead of reporting success.
- Slice A may debit food, water, oxygen, or power once. The ticks after that do not keep consuming.
- The crew is the mixed template: 8 people, not capacity 100.
- This is not 20 seeds and not 365 daily survival ticks. `meetsAcceptanceGate` stays false. Raising the CLI does not flip that flag.
- The CLI refuses more than 8760 extra hour-ticks (365 content-days of empty `advance`) or more than 32 seeds. That cap was not run. It would still be an empty clock.
- `crew.shape.expert-heavy` and `crew.shape.generalist-heavy` do not complete the Slice A teaching path. This soak does not force them through it.
- Trade, refugees, tower defense, and Godot are not started.
