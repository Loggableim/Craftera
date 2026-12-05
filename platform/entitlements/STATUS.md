# Local speed entitlements

Local persistence for The Last 100 speed flags. **No store IAP, prices,
receipts, accounts, or purchase flow.**

`createLocalEntitlements({ dir })` stores `entitlements.json`:

```json
{ "format": 1, "selected": 1, "unlocked2x": false, "unlocked5x": false }
```

- `read()` validates the document; a missing file starts at 1x/locked.
- `unlock2x()` / `unlock5x()` set offline flags (5x includes 2x).
- `select(1|2|5)` stores the selected speed; locked speeds are rejected.
- `clear()` resets to 1x/locked.

The sidecar uses it when `persistEntitlements: true` (the CLI does):
`speed-select` persists the choice, a new sidecar session restores it, and
`speed-restore` re-reads the file. A future platform purchase/restore layer
can write the same flags after store validation.

Tests: `tests/theLast100LocalEntitlements.test.js`. Store purchase/restore
remains an external SIM-13 gate.
