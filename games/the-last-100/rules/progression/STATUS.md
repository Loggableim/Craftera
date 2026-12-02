# Progression rules

Game-specific Slice A rules. Not the kernel and not a world step.

`createProgressionRules({ tutorial, difficulty })` completes tutorial gates in order (no skipping). After `teach-novice`, `setDifficulty('calm'|'standard'|'harsh')` copies pack starting-pressure multipliers, including 1.0 stubs. Pressure helpers refuse to run during the tutorial phase.

Hosts pass `content/tutorial.json` and `content/difficulty.json` (already parsed). This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Progression.test.js`.
