# Family / household stubs

After Slice A. **Not in Slice A.** Not the kernel.

`createFamilyRules(table?)` records consensual adult households (`formHousehold`), child-link tags (`addChild`), and succession preference tags (`setSuccessionPreference`). Tags include `lifecycle.give-birth` and `lifecycle.succeed` as **data** so a host can later compose with generic kernel lifecycle at the call site. Those tags are not applied here.

No explicit content. Children are not adult workers. This folder does not import `simulation/kernel`.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`, `explicitContent: false`, `childLabor: false`.

Tests: `tests/theLast100Families.test.js`.
