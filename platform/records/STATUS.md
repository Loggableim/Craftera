# Local survival records

Local-only storage for The Last 100. No network, no global leaderboard, no
client-trusted score submission.

`createLocalSurvivalRecords({ dir, rulesVersion })` stores
`survival-records.json` with one row per run:

- `seed`, `difficultyId`, `rulesVersion`
- `survivalTicks` / `survivalDays`
- `population`
- `stateHash` (64-char SHA-256 from the kernel)
- `createdAt`

Rows are sorted by survival ticks. `best()` returns the top row. The document
is versioned and atomic (`.tmp` + rename). A missing file starts empty; an
invalid file is rejected instead of silently replaced.

Each record can carry a replay file `replays/<recordId>.json` with the run seed
and ordered command batches. `readReplay(recordId)` returns it. This lets the
host replay the record and compare the canonical `stateHash` without trusting
the stored number.

Sidecar integration (2026-12-05): `record-run` records the current kernel tick,
hash, and replay log without mutating the kernel; `records` lists local rows;
`verify-record` replays the saved batches and returns `verified: true/false`.
The replay log is part of the host save, so a save/load roundtrip still
verifies. Snapshots carry
`records: { count, best, rulesVersion, globalLeaderboard: false }`.

Tests: `tests/theLast100Records.test.js`. Global leaderboard / replay
verification backend remains a separate, unbuilt gate (SIM-14).
