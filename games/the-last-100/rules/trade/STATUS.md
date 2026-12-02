# Clan trade offer rules

Slice **B** game-specific rules. **Not in Slice A.** Not the kernel and not a world step.

`createTradeRules(table?)` rolls offer **honesty before accept**. The public preview is clan, asking Gold, goods, and terms — never the honesty flag. `inspect` is an optional stub: it does not reveal honesty and does not eliminate betrayal risk. After a dishonest accept, `recordBetrayal` flags the lie. There is no network call.

Gold is a **plain integer** (or a `debitGold` callback) at the call site. This folder does not import `rules/gold` or `simulation/kernel`. Hosts may compose with `createGoldRules` themselves.

Flags: `sliceBOnly: true`, `includedInSliceA: false`.

**Out of scope here:** evolving clan inventories, negotiation minigame, expeditions, Slice A harness wiring.

Tests: `tests/theLast100Trade.test.js`.
