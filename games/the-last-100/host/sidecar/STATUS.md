# Desktop sidecar host

Status: **desktop-only playable demo**. Incomplete. Not a finished bunker.

`node scripts/last100-sidecar.js` binds **127.0.0.1** and keeps a live Slice A kernel session. Godot on the same machine can GET `/snapshot` and POST `/command`. **Android cannot run this process.** Phone APKs stay on the file/stub bridge (`playable` false).

Launch with `node scripts/last100-sidecar.js --checkpoint-file path/to/run.json` to persist the authoritative desktop state after each successful command. Restart with the same path to restore that run and display it through the existing Godot snapshots. The file includes the kernel, founding crew, pause state, and incident journal with pending choices and delayed consequences. Use a separate path per sidecar process. This checkpoint covers host state. Godot-only state stays in its own save.

## What works

- Snapshot: Slice A HUD chips, alerts, network overlay, tick, stateHash, `materials` (full kernel inventory bag for Godot Inventory sync), `pendingEvent`, `eventJournal`, `builtRoomIds`, `lastExpand`
- `advance` / `advance-tick`: kernel clock step while unpaused; day-cycle consume/age/strike on day boundaries; when days apply, event `advanceDay` fires delayed consequences; optional low-rate chance draw (`drawEvent: true` forces); `chipDeltas` + `feedback` for the Godot bridge label
- `pause` / `resume`
- `accept-crew`: sealed `residents` / `members` when Godot posts a roster, else founding-crew `templateId`; rebuilds Slice A and refreshes HUD chips (resets event journal)
- `minigame-reward`: `applyMinigameResult` then **produces granted stocks into the live kernel bag** (`appliedToKernel: true`, `chipDeltas`). Godot posts `minigame.scavenge`, `minigame.pipe-patch`, `minigame.power-balance`, `minigame.ruin-crawl`, `minigame.cache-crack`, and `minigame.raid`.
- `expand-spend`: checks the live inventory, then commits the bay material debits and the built-room list in one kernel batch (`appliedToKernel: true`). An underfunded or already-built request leaves the state unchanged. Desktop Godot shows the host's materials and built rooms and only celebrates the build after the host confirms it. Android uses the offline demo inventory.
- `event-draw` / `event-choose` / `event-advance-day`: consequential incidents via `rules/events` (flags, attraction, morale, pendingConsequences). **`event-choose` also applies stock tags into the live kernel** (`appliedToKernel: true`). Draw / advance-day stay journal-only (`appliedToKernel` false).
- GET `/event`: pending incident payload for Godot (also written to `godot/data/live/pending_event.json` when drawn)
- Readable command errors: `{ ok:false, error:{ code, message } }` → Godot `[code] message`

## Honest limits

- No 2x/5x, trade, refugees, tower defense, or leaderboard
- Economy drain is not re-simulated each tick beyond what Slice A already baked in
- Godot Loot inventory syncs bag stocks from snapshot `materials` (conditioned item cards stay presentation-only)
- Host minigame tables wired for kernel grants: `minigame.scavenge`, `minigame.pipe-patch`, `minigame.power-balance`, `minigame.ruin-crawl`, `minigame.cache-crack`, `minigame.raid`
- Godot never embeds `simulation/kernel`; Node stays authoritative
- File export (`scripts/export-last100-host.js`) remains a static snapshot path
