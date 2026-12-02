# Desktop sidecar host

Status: **desktop-only playable demo**. Incomplete. Not a finished bunker.

`node scripts/last100-sidecar.js` binds **127.0.0.1** and keeps a live Slice A kernel session. Godot on the same machine can GET `/snapshot` and POST `/command`. **Android cannot run this process.** Phone APKs stay on the file/stub bridge (`playable` false).

## What works

- Snapshot: Slice A HUD chips, alerts, network overlay, tick, stateHash, `pendingEvent`, `eventJournal`, `builtRoomIds`, `lastExpand`
- `advance` / `advance-tick`: kernel clock step while unpaused; day-cycle consume/age/strike on day boundaries; when days apply, event `advanceDay` fires delayed consequences; optional low-rate chance draw (`drawEvent: true` forces); `chipDeltas` + `feedback` for the Godot bridge label
- `pause` / `resume`
- `accept-crew`: founding-crew template via existing host APIs, then rebuilds Slice A and refreshes HUD chips (resets event journal)
- `minigame-reward`: `applyMinigameResult` then **produces granted stocks into the live kernel bag** (`appliedToKernel: true`, `chipDeltas` for food/gold). Godot Scavenge Sweep posts this on desktop finish.
- `expand-spend`: consumes bay `build.materials` into the live kernel and appends `builtRooms` (`appliedToKernel: true`). Godot Expand posts after a local bag spend; missing construction stocks are seeded so the host consume is authoritative.
- `event-draw` / `event-choose` / `event-advance-day`: consequential incidents via `rules/events` (flags, attraction, morale, pendingConsequences). **`event-choose` also applies stock tags into the live kernel** (`appliedToKernel: true`). Draw / advance-day stay journal-only (`appliedToKernel` false).
- GET `/event`: pending incident payload for Godot (also written to `godot/data/live/pending_event.json` when drawn)
- Readable command errors: `{ ok:false, error:{ code, message } }` → Godot `[code] message`

## Honest limits

- No 2x/5x, trade, refugees, tower defense, or leaderboard
- Economy drain is not re-simulated each tick beyond what Slice A already baked in
- Raid / Pipe / Power / Ruin / Cache minigames and the loot inventory panel stay presentation-only in Godot
- Only host table `minigame.scavenge` is wired for minigame kernel grants today
- Godot never embeds `simulation/kernel`; Node stays authoritative
- File export (`scripts/export-last100-host.js`) remains a static snapshot path
