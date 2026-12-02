# Founding crew rules

Game-specific Slice A rules. Not the kernel and not a world step.

`createFoundingCrewRules(table)` accounts creation points, enforces minimum crew and capacity 100, and accepts or rejects a player selection. Gold is not spent. Empty, over-budget, and over-cap crews are rejected. Pack templates `crew.shape.generalist-heavy` and `crew.shape.expert-heavy` are both legal under the authored table.

Hosts pass `games/the-last-100/content/founding-crew.json` (already parsed). This folder does not import `simulation/kernel`.

Tests: `tests/theLast100FoundingCrew.test.js`.
