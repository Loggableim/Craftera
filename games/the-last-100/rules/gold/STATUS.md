# Gold economy rules

Game-specific Slice A rules. Not the kernel and not a world step.

`createGoldRules({ resources, recipes })` keeps one Gold stock for clan purchases and electronics craft. Debits are atomic: overspend throws `insufficient-gold` and leaves the ledger unchanged. There are no salaries and no second currency. Pack helpers check that one electronics craft costs half a typical clan purchase (20 / 40).

Hosts pass `content/resources.json` and `content/recipes.json` (already parsed). This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Gold.test.js`.
