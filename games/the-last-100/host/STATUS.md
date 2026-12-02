# Slice A headless host

Status: headless proof. Not a finished playable bunker. Desktop sidecar demo lives in `sidecar/` (`node scripts/last100-sidecar.js`); Android cannot run it. Node bridge smoke: `node scripts/smoke-last100-bridge.js` (`host/smoke/`).

`runSliceAScenario({ seed, templateId, difficultyId })` loads the Slice A descriptor and the content pack. Game decisions stay in `games/the-last-100/rules/`. The generic kernel records the world: residents, Gold and build materials, the hour ticks for the hydroponics labor plus one teaching tick, and the learner's skill step.

What one mixed-crew run proves:

- A template crew is inside capacity 100 and the creation-point budget. Those points are not Gold.
- Gold is one stock. The electronics craft debits it. No salary command runs.
- Hydroponics spends its material bag and completes after those labor hours.
- Auto-fill seats a resident and job-lock keeps that post.
- Teaching rules raise the learner one band. The kernel records one `teach` step.
- Breaking the generator-to-ventilation power edge makes ventilation dark and requests a pause. The host acknowledges that pause and exports that rules graph for an overlay.
- The crew summary includes founding member lines (`archetype`, `count`). Creation points are not Gold.
- Food and water start at a few days of rations (3 days per resident, scaled by the difficulty stock multiplier) and drop by each full day the scenario already advances. Oxygen is spent entirely when ventilation power is dark. Power stays while the generator is live. `supplyStocksSimulated` is true only after a stock actually changes.
- The same seed and command batches reload and replay to the same `stateHash`. Another seed keeps the same outcomes and a different hash.
- Trade, refugees, and tower defense are not called.

`crew.shape.expert-heavy` and `crew.shape.generalist-heavy` are accepted by the crew rules. The full lesson path needs an expert teacher and a non-expert learner, so those two templates are not forced through teaching.

Tests: `tests/theLast100Scenario.test.js`.

Slice B smoke (not complete, not kernel-bound) lives in `slice-b/`: `runSliceBSmoke()`, `tests/theLast100SliceBSmoke.test.js`.

Minigame rewards (not a playable UI) live in `minigames/`: `applyMinigameResult`, `tests/theLast100Minigames.test.js`.

Tower-defense smoke (descriptor only, not playable combat) lives in `tower-defense/`: `runTdSmoke()`, `tests/theLast100TowerDefenseSmoke.test.js`.

Attack interstitial (not playable combat) lives in `attack/`: `runAttackInterstitial()`, `tests/theLast100AttackInterstitial.test.js`.

Intro flow (not playable) lives in `intro/`: `runIntroFlow()`, `tests/theLast100IntroFlow.test.js`.

Vertical narrative (not Godot-playable) lives in `vertical/`: `runVerticalNarrative()`, `tests/theLast100VerticalNarrative.test.js`.
