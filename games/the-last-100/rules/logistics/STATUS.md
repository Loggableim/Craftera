# Logistics / hauling stubs

After Slice A. **Not in Slice A.** Not the kernel.

`createLogisticsRules(table?)` keeps a job board. `enqueueHaul({ from, to, resource, amount })` queues a haul, `assignHauler` seats a hauler, and `completeHaul` emits **data tags** (`haul.complete`, `stock-moved`). Those tags are not applied to kernel stocks.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`, `stocksMovedHere: false`.

Tests: `tests/theLast100Logistics.test.js`.
