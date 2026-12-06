# Desktop sidecar host

Status: **desktop-only playable demo**. Incomplete. Not a finished bunker.

`node scripts/last100-sidecar.js` binds **127.0.0.1** and keeps a live Slice A kernel session. Godot on the same machine can GET `/snapshot` and POST `/command`. **Android cannot run this process.** Phone APKs stay on the file/stub bridge (`playable` false).

Launch with `node scripts/last100-sidecar.js --checkpoint-file path/to/run.json` to persist the authoritative desktop state after each successful command. Restart with the same path to restore that run and display it through the existing Godot snapshots. The file includes the kernel, founding crew, pause state, and incident journal with pending choices and delayed consequences. Use a separate path per sidecar process. This checkpoint covers host state. Godot-only state stays in its own save.

## What works

- Snapshot: Slice A HUD chips, alerts, network overlay, tick, stateHash, `materials` (full kernel inventory bag for Godot Inventory sync), `pendingEvent`, `eventJournal`, `builtRoomIds`, `lastExpand`, `work`, `training`, `generator`, `defense`, `supplies`, `recruitment`, `trade`, `council`, `save`, `speed`, `labor`, `records`
- `advance` / `advance-tick`: kernel clock step while unpaused; day-cycle consume/age/strike on day boundaries; daily power dispatch, supply shifts, and salvage shifts; when days apply, event `advanceDay` fires delayed consequences; optional low-rate chance draw (`drawEvent: true` forces); `chipDeltas` + `feedback` for the Godot bridge label
- `pause` / `resume`
- `accept-crew`: sealed `residents` / `members` when Godot posts a roster, else founding-crew `templateId`; rebuilds Slice A and refreshes HUD chips (resets event journal)
- `minigame-reward`: `applyMinigameResult` then **produces granted stocks into the live kernel bag** (`appliedToKernel: true`, `chipDeltas`). Godot posts `minigame.scavenge`, `minigame.pipe-patch`, `minigame.power-balance`, `minigame.ruin-crawl`, and `minigame.cache-crack`. Raid defense uses the authoritative `start-defense` / `finish-defense` commands.
- `expand-spend`: checks the live inventory, then commits the bay material debits and the built-room list in one kernel batch (`appliedToKernel: true`). An underfunded or already-built request leaves the state unchanged. Desktop Godot shows the host's materials and built rooms and only celebrates the build after the host confirms it. Android uses the offline demo inventory.
- `upgrade-room` & `upgrade-supply`: upgrades all **11 bunker rooms** (3 tiers each: supply stations `water-treatment`/`hydroponics` delegated to `upgrade-supply`, `ventilation`, `generator`, `dormitory`, and 6 support rooms `storage`/`workshop`/`canteen`/`clinic`/`security`/`classroom`) atomically in the live kernel and projects `snapshot.roomUpgrades`. Desktop Godot `Expand` (`BayMap`) + 3D `SupportUpgradeVisuals` overlays mirror live host levels.
- `event-draw` / `event-choose` / `event-advance-day`: consequential incidents via `rules/events` (flags, attraction, morale, pendingConsequences). **`event-choose` also applies stock tags into the live kernel** (`appliedToKernel: true`). Draw / advance-day stay journal-only (`appliedToKernel` false).
- GET `/event`: pending incident payload for Godot (also written to `godot/data/live/pending_event.json` when drawn)
- `trade-offer` / `trade-accept` / `trade-reject` & `trade-rival`: council trade desk with host-side honesty roll and atomic kernel deal, plus first-contact rival trade offers with receipts (`GET /trade-receipt`).
- `refugee-arrive` / `refugee-admit` / `refugee-deny` / `refugee-decide` & `invite-travelers`: council refugee gate with hidden intent + delayed sabotage, plus recruitment planner and quarantine arrivals.
- `defense-status` / `defense-alert` / `defense-raid` / `defense-repair` & `start-defense` / `finish-defense`: kernel alert, threat director, wave, integrity, sabotage, repair, and authoritative raid-hold defense with receipts (`GET /defense-receipt`).
- `crew-status` / `job-assign` / `job-lock` / `job-unassign` / `assign-job` / `teach-run` / `teach-skill`: live crew job assignment and kernel teaching.
- `speed-status` / `speed-select` / `speed-restore`: 1x/2x/5x flags from `rules/speed`; wall-clock only, never kernel state. `record-run` / `records` / `verify-record`: local survival records with kernel hash + replay verification, no global ranking.
- `save` / `load` & `save-checkpoint` / `restore-checkpoint`: full host + kernel save under `godot/data/live/sidecar_save[_slot].json`, plus named atomic checkpoints when launched with `--checkpoint-file`.
- Readable command errors: `{ ok:false, error:{ code, message } }` → Godot `[code] message`

## Honest limits

- No paid 2x/5x store integration, global leaderboard, or finished commercial tower-defense UI
- All 11 bunker rooms now support 3-tier kernel-authoritative upgrades on Desktop (`upgrade-room` + `Expand` BayMap + 3D overlays), matching Android/offline tier parity.
- Trade, refugee, defense, and save/load are live **API** commands and are wired to `scenes/council_panel.tscn` (Council button in the bunker) alongside the desktop dialogs.
- Android cannot run the sidecar and therefore none of these live host commands; phone builds stay on the offline demo path.
- Economy drain is not re-simulated each tick beyond what Slice A already baked in
- Godot Loot inventory syncs bag stocks from snapshot `materials` (conditioned item cards stay presentation-only)
- Godot never embeds `simulation/kernel`; Node stays authoritative
- File export (`scripts/export-last100-host.js`) remains a static snapshot path
