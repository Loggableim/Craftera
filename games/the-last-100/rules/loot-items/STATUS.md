# Loot items

Data-driven loot catalog (8 categories × 10 items) with condition tiers **poor / good / top / ultrarare**. Condition scales stats and trade value. Sprites live under `godot/assets/loot/items/` (mirrored to `runtime/assets/sprites/loot-items/`).

`createLootItemRules(table)` exposes `instantiate`, `rollDrop`, and `rollCache`. Rolls are deterministic from a seed. Hosts may map `grantsResource` onto stocks; this module does **not** import the kernel (`appliedToKernel: false`).

Ultrarare tags include `attraction-beacon` so larger/rarer finds can feed threat attraction elsewhere.

Tests: `tests/theLast100LootItems.test.js`.
