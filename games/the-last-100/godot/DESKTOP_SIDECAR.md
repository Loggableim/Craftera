# Desktop sidecar demo (playable tick)

Incomplete **desktop-only** playable demo: Godot drives the JS host over localhost HTTP. **Android cannot run this sidecar.** Phone APKs show embedded/file Slice A HUD numbers only (Food 16 / Water 16 / …).

## Run (playable desktop)

From the **repo root** (two terminals):

```powershell
node scripts/last100-sidecar.js
```

```powershell
& "$env:USERPROFILE\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe" --path games/the-last-100/godot
```

Then: **Main menu → Crew → Bunker**.

1. On **Crew**, press **Accept crew (sidecar)** when enabled (needs sidecar).
2. On **Bunker**, press **Advance** (or HUD **1x**) — bridge/status show the new **tick**; when a content day completes, consume/age feedback and **chip deltas** appear in the bridge label; chips refresh from Node.
3. **Accept crew** on the bunker hits the same session and **refreshes the HUD** from the rebuilt Slice A snapshot.
4. Failed commands keep a readable `[code] message` on the bridge label (for example `[paused] …`).
5. **Assign work** opens the live roster and the jobs in available rooms. Choose a resident and a job, then press **Assign**. The roster displays the confirmed job. A rejected request leaves the previous assignment in place and shows the host's reason.
6. Build the **Classroom** through **Expand**. Then choose **Teach Electrical** in the work dialog, select an expert and a learner, and confirm the eight-hour lesson. Daily upkeep still applies during lessons.

Without the sidecar, desktop still loads file/embedded HUD; Advance becomes a local presentation clock (not the kernel). Phone Pause/1x never talk to Node.

For persistent desktop checkpoints, launch the sidecar with `node scripts/last100-sidecar.js --checkpoint-file path/to/run.json`. In the bunker, enter a checkpoint name and choose **Save** or **Restore**. Names can use up to 32 ASCII letters, numbers, hyphens and underscores, beginning with a letter or number. Saving keeps existing named checkpoints, and confirmed restore updates the active host session and autosave. Names are case-insensitive. These controls cover the authoritative sidecar state.

### Confirmed daily supplies receipt

The desktop snapshot exposes `supplies.lastDay`: either `null` when no saved receipt is known, or `{day, tick, shifts, powerDispatch}` for the last completed day. `shifts` contains only actual water/food production as `{resource, produced, powerSpent}`; an empty array means no supply shift ran. `powerDispatch` is `null` when the generator did not run for that day, or `{potentialPower, fuelCost, wear}` when the host actually dispatched it. The amounts are a confirmed past result, not the current stock or next-day estimate. Ordinary ticks retain the last receipt; a later completed day replaces it, including a day with no production. Advance, generator and teaching time paths record the day only after their corresponding operation succeeds.

A persistent desktop checkpoint stores this optional receipt as host-state `lastSupplyDay`, outside the canonical kernel. The same saved value returns after sidecar reopen and follows named save/restore; failed autosave rolls it back with the associated state. Reset discards it. A checkpoint created before this field existed has no known receipt: the snapshot reports `null`, and the UI does not reconstruct historical amounts from current inventory. Older sidecars without `supplies.lastDay` may display a confirmed result only within the current Godot session; the current sidecar supports persisted receipt projection.

Adding the optional host field changes checkpoint bytes and the host-state digest, but does not add kernel commands or change the canonical kernel state hash. In the tested earlier local sidecar build (`session.js` SHA-256 `c3c36c7dc4ac9bb21f22069aa5559e6240b2dd185d1a72bcf872ce129c4080e4`), a checkpoint containing this field loaded with the same kernel hash and inventory; after an old-host `pause` and autosave, that writer dropped `lastSupplyDay`. The current host then reported `null`, without inventing history. This is evidence for that specific old writer and path, not a general downgrade guarantee.

Regression coverage: [host receipt and rollback tests](../../../tests/theLast100SupplyDayReceipt.test.js), [live Godot/HTTP day path](tools/test_desktop_supplies_live.gd), and [fresh Godot dialog after host reopen](tools/test_desktop_supplies_receipt_reopen.gd). The [installed-core consumer guide](../host/smoke/INSTALLED_CORE.md) documents the isolated `@craftera/simulation@0.2.3` source-import rewrite; a separate local Seed-975 HTTP check of this receipt used that installed kernel and produced the same tick-49 kernel hash after restore and replay. The consumer check does not imply a separately published game package.

Optional static JSON only (no live commands): `node scripts/export-last100-host.js`.

## Node bridge smoke (no Godot required)

From the **repo root**:

```powershell
node scripts/smoke-last100-bridge.js
# or
npm run last100:smoke-bridge
```

This starts an ephemeral sidecar, writes the file-bridge export, asserts HUD chips are positive, posts resume / advance / accept-crew, and checks the tick moved. Optional headless Godot load runs when a binary is present; use `--skip-godot` to skip it. This is **not** a playable UI proof. See `games/the-last-100/host/smoke/STATUS.md`.

## API (127.0.0.1 only)

Default: `http://127.0.0.1:8765`  
Override in Godot with env `LAST100_SIDECAR_URL`.

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/health` | — | ok, tick, paused |
| GET/POST | `/snapshot` | optional `{}` | Live HUD + overlay + crew + `pendingEvent` / `eventJournal` |
| GET | `/event` | — | pending incident payload (`pendingEvent`) for the Incident panel |
| POST | `/command` | see below | command result + fresh snapshot (`feedback`, optional `chipDeltas`) |

### Benchmark submission identity

The benchmark dialog sends `expectedBunkerId`, `expectedSessionEpoch`, and `expectedCheckpointHash` with `submit-benchmark`. A first submission uses the state hash shown by its latest host snapshot. A retry uses the saved benchmark checkpoint hash even if the live bunker has advanced. The sidecar rejects an old epoch or a changed hash before reserving or retrying the frozen job. An identical request can retrieve the existing result. Older clients may still submit with the bunker ID alone.

While the open dialog shows a pending job, it reads the host snapshot periodically. Completion triggers a separate ranking request. Closing the dialog stops polling, and reopening reads fresh status. Polling issues no simulation commands and submits no benchmark jobs.

### Read-only defense receipts

A persistent desktop sidecar (`--checkpoint-file`) supports `GET /defense-receipt`. The query requires `bunkerId` and at least one of `requestId` or `waveId`; `inputHash` is optional only with `waveId`. Identifiers use 1–80 ASCII letters, digits, underscores or hyphens; `inputHash` is exactly 64 lowercase hexadecimal characters. Unknown, repeated, empty or invalid fields return HTTP 400 `invalid-defense-receipt`; a different bunker returns `defense-bunker-mismatch`. A non-persistent host returns `defense-receipt-unavailable`.

The response is `{ok, bunkerId, sessionEpoch, start, finish, unanswered}`. `start` is present only for the exact saved request-to-wave association; if `waveId` is supplied, both must match. `finish` is present only for that wave and the exact saved input fingerprint. When a request ID is supplied, its start association must also match. The fingerprint is SHA-256 of `JSON.stringify` over the five normalized action objects in `type`, `step`, `wave` key order. `unanswered` reports an attack that struck without a confirmed input finish; it is not a finish receipt. Unmatched fields are `null`.

This GET reads the current checkpoint state without issuing a defense command, changing the kernel or writing the checkpoint. A missing receipt does **not** prove that an action never happened before a restore. The returned `sessionEpoch` identifies the current host session: it changes after a committed public restore, reset or process restart. A client must reject an observed stale response and must not silently retag or retry an old outbox. The desktop dialog checks the current record explicitly; an exact finish receipt can resolve its saved outbox, while a missing or unavailable record remains unconfirmed and may be discarded only by explicit confirmation.

### Commands

```json
{ "type": "resume" }
{ "type": "pause" }
{ "type": "advance", "ticks": 1 }
{ "type": "accept-crew", "templateId": "crew.shape.mixed" }
{ "type": "assign-job", "residentId": "e5", "jobId": "job.circulate-air" }
{ "type": "teach-skill", "teacherId": "e2", "learnerId": "e5", "skillId": "skill.electrical", "expectedTick": 40 }
{ "type": "accept-crew", "templateId": "crew.shape.mixed", "residents": [{ "archetype": "expert" }, { "archetype": "generalist" }, { "archetype": "generalist" }, { "archetype": "generalist" }] }
{ "type": "minigame-reward", "result": { "minigameId": "minigame.scavenge", "score": 80 } }
{ "type": "minigame-reward", "result": { "minigameId": "minigame.pipe-patch", "score": 85 } }
{ "type": "minigame-reward", "result": { "minigameId": "minigame.power-balance", "score": 6 } }
{ "type": "minigame-reward", "result": { "minigameId": "minigame.ruin-crawl", "score": 60 } }
{ "type": "minigame-reward", "result": { "minigameId": "minigame.cache-crack", "score": 80 } }
{ "type": "minigame-reward", "result": { "minigameId": "minigame.raid", "score": 70 } }
{ "type": "expand-spend", "roomId": "room.storage" }
{ "type": "event-draw" }
{ "type": "event-draw", "eventId": "event.refugee-at-door" }
{ "type": "event-choose", "occurrenceId": "event-drawn-0", "choiceId": "admit" }
{ "type": "event-choose", "eventId": "event.refugee-at-door", "choiceId": "admit" }
{ "type": "event-advance-day", "days": 4 }
{ "type": "reset" }
```

The live sidecar reports `overlay: { edges: [], available: false }` while live routing is unavailable. Godot clears the network diagram and disables its switches for that snapshot. File reports can still show the scripted Slice A graph. The HUD uses the live stocks and confirmed alerts.

`advance` detail includes day-cycle fields (`foodConsumed`, `waterConsumed`, `aged`, …) plus `chipDeltas` when stocks moved. Crossing a day also runs event `advanceDay` (delayed consequences) and may chance-draw an incident at a low rate (`drawEvent: true` forces a draw when nothing is pending). Snapshot also carries a safe `feedback` string for the Godot bridge label.

**Kernel authority (desktop):**
- `assign-job` validates the living resident, room availability, job lock and available slot. The `work` snapshot holds job options and each living resident's current assignment. Checkpoints include the assignment in the kernel state.
- `minigame-reward` for host id `minigame.scavenge` produces stocks into the live kernel (`appliedToKernel: true`, chip deltas). Godot Scavenge Sweep posts this on finish when the sidecar is up.
- `minigame-reward` for host id `minigame.pipe-patch` produces spare-parts / metal into the live kernel. Godot Pipe Patch posts this on finish when the sidecar is up.
- `minigame-reward` for host id `minigame.power-balance` produces fuel into the live kernel (score 0–8 green hits). Godot Power Balance posts this on finish when the sidecar is up.
- `minigame-reward` for host id `minigame.ruin-crawl` produces construction / metal / wood / medicine into the live kernel. Godot Ruin Crawl posts this on finish when the sidecar is up.
- `minigame-reward` for host id `minigame.cache-crack` produces spare-parts / electronics / construction-material / Gold into the live kernel. Godot Cache Crack posts this on finish when the sidecar is up.
- `minigame-reward` for host id `minigame.raid` produces spare-parts / ammunition into the live kernel (`appliedToKernel: true`). Godot Raid Hold posts this on finish when the sidecar is up.
- `expand-spend` consumes bay build materials into the live kernel and appends `builtRooms` (`appliedToKernel: true`). Godot Expand posts this after a local bag spend.
- `event-choose` resolves the incident journal and applies stock tags (gold/food/water/scrap/ammo spends) into the live kernel (`appliedToKernel: true`). Godot Incident posts this when connected.
- `event-draw` / `event-advance-day` stay journal-only (`appliedToKernel` false).
- Snapshot includes `materials` (full kernel inventory bag, including minigame loot stocks). Godot Loot inventory syncs `Last100RunState.materials` from that field (`appliedToKernel` true for the bag read). Conditioned `itemInstances` cards stay presentation-only.

## What they cannot do yet

- Android / phone APK: no live kernel tick over the sidecar (all mini-game / expand / incident rewards stay presentation bag only on device). Slice A marketing stance = scoped offline demo — see `docs/ANDROID_AUTHORITY.md`.
- Conditioned loot item cards are not kernel entities (presentation `itemInstances` only)
- No 2x/5x, trade, refugees, tower defense, or finished economy loop
