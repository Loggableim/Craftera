# Last 100 host entry points

Headless hosts under `games/the-last-100/host/`. **None are playable.** Inspected on disk; this catalog does not invent extra hosts.

`host/index.js` is the Slice A scenario, not a barrel. Callers require each subfolder by path. There is no `slice-a/` directory.

Directories: `index.js` (Slice A), `slice-b/`, `tower-defense/`, `attack/`, `intro/`, `minigames/`, `vertical/`, `sidecar/`.

## Catalog

| Function | Module | Playable | Kernel used? | Purpose | Test |
| --- | --- | --- | --- | --- | --- |
| `runSliceAScenario` | `index.js` | false | yes | Load Slice A pack + rules, mirror crew/gold/build/labor/teach/infra into the generic kernel. Returns `playable: false`, `kernelBound: true`. | `tests/theLast100Scenario.test.js` |
| `acceptCrew` | `index.js` | false | no | Founding-crew template or selection only. Does not start a world. | `tests/theLast100Scenario.test.js` |
| `runSliceBSmoke` | `slice-b/index.js` | false | no | Compose trade, refugees, sabotage, and Gold at the call site. This smoke keeps tags off the kernel; the desktop sidecar council applies them to the live kernel. Slice B UI is not complete. | `tests/theLast100SliceBSmoke.test.js` |
| `runTdSmoke` | `tower-defense/index.js` | false | no | Start Dust Gate and record an explicit victory or defeat. Combat is not simulated. | `tests/theLast100TowerDefenseSmoke.test.js` |
| `runAttackInterstitial` | `attack/index.js` | false | no | Sequence cinematic path strings, `runTdSmoke`, then a raid-scare morale tag. Bytes are not loaded. | `tests/theLast100AttackInterstitial.test.js` |
| `runIntroFlow` | `intro/index.js` | false | no | Cinematic path strings, founding-crew accept (mixed or expert-heavy), optional crew snapshot. Does not step a world. | `tests/theLast100IntroFlow.test.js` |
| `applyMinigameResult` | `minigames/index.js` | false | no | Map a scavenge score onto resource and Gold bags. Not a playable UI. | `tests/theLast100Minigames.test.js` |
| `scoreInputsFromRun` | `minigames/index.js` | false | no | Copy survival-ranking fields only so minigame rewards stay off score inputs. | `tests/theLast100Minigames.test.js` |
| `runVerticalNarrative` | `vertical/index.js` | false | yes | Chain intro, Slice A kernel scenario, attack interstitial, then `projectHostReport`. Not Godot-playable. | `tests/theLast100VerticalNarrative.test.js` |
| `createSidecarSession` / `createSidecarServer` | `sidecar/` | desktop demo | yes | Localhost HTTP (127.0.0.1) so desktop Godot can snapshot / advance / accept crew / apply minigame rewards / jobs / teaching / trade / refugees / defense / speed / records / save / load. Android cannot run it. Incomplete bunker. | `tests/theLast100Sidecar.test.js`, `tests/theLast100CouncilSidecar.test.js`, `tests/theLast100CrewSidecar.test.js` |
| `createCouncil` | `sidecar/council.js` | desktop demo | yes | Bind trade honesty/deals, hidden refugee intents, sabotage, alert/wave/integrity/repair, and host save state to the live kernel. Not a second simulation. | `tests/theLast100CouncilSidecar.test.js` |

Counts: 12 exported entry points across 9 modules. Kernel used: `runSliceAScenario`, `runVerticalNarrative` (via Slice A), the desktop sidecar session, and the sidecar council.

## Also exported (not separate flows)

- Slice A `index.js` re-exports kernel `loadKernel` and `replay` for checkpoint reload. Scenario tests import those from `simulation/kernel` as well.
- `minigames/scavenge.json` is the scavenge reward table, not an entry point.

## Other tests that call a host

- `tests/theLast100HostPresentation.test.js` — `runSliceAScenario`
- `tests/dualPackIsolation.test.js` — `runSliceAScenario`

## Honest limits

- No Godot session is started from the headless catalog rows above. The desktop sidecar is a separate Node process Godot can call on localhost.
- Slice B / TD / attack / intro / minigames do not import `simulation/kernel`.
- Attack and intro hosts record cinematic path strings; they do not load video or still bytes.
- `host/STATUS.md` is the Slice A proof write-up; subfolder `STATUS.md` files match the rows above.
- Android APKs cannot run the sidecar. Phone builds stay on the static file/stub bridge.
