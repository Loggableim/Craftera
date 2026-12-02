# Maintenance / wear stubs

After Slice A. **Not in Slice A.** Not the kernel.

`createMaintenanceRules(table?)` tracks equipment and room wear. `advanceWear` adds wear from ticks; `recordUse` adds wear from use tags. `damage` / `repair` move a 0..failed meter across worn / damaged / failing / failed bands and emit **data tags** (`wear.damaged`, `wear.failed`, `infrastructure-fault`, optional `edge-broken`). Those tags are not applied to the kernel.

An optional `edgeId` on an asset is a call-site hook: when the asset fails, the `edge-broken` tag can be passed to infrastructure `breakEdge`. This folder does not import `infrastructure/`.

Flags: `notInSliceA`, `optionalSlice: true`, `appliedToKernel: false`.

Tests: `tests/theLast100Maintenance.test.js`.
