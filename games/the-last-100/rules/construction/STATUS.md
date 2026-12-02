# Construction rules

Game-specific Slice A rules. Not the kernel and not a world step.

`createConstructionRules({ rooms, resources })` starts, advances, and completes a room build using pack `laborHours` and material costs. The host passes a plain materials bag; overspend is rejected atomically. Tutorial unlock ids are a string list the host copies from progression (this module does not import progression).

**Slice A path:** one `room.hydroponics` build (40 labor hours; metal 8, sand 6, construction-material 10) after `stabilize-food` unlocks that room.

**Out of scope:** production chains (hydroponics does not grow food here), furniture placement, cable auto-route, repair, upgrades.

Hosts pass `content/rooms.json` and `content/resources.json` (already parsed). This folder does not import `simulation/kernel`.

Tests: `tests/theLast100Construction.test.js`.
