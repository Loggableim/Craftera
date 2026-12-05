# Desktop sidecar host

Status: **desktop-only playable demo**. Incomplete. Not a finished bunker.

`node scripts/last100-sidecar.js` binds **127.0.0.1** and keeps a live Slice A kernel session. Godot on the same machine can GET `/snapshot` and POST `/command`. **Android cannot run this process.** Phone APKs stay on the file/stub bridge (`playable` false).

## What works

- Snapshot: Slice A HUD chips, alerts, network overlay, tick, stateHash, `materials` (full kernel inventory bag for Godot Inventory sync), `pendingEvent`, `eventJournal`, `builtRoomIds`, `lastExpand`
- `advance` / `advance-tick`: kernel clock step while unpaused; day-cycle consume/age/strike on day boundaries; when days apply, event `advanceDay` fires delayed consequences; optional low-rate chance draw (`drawEvent: true` forces); `chipDeltas` + `feedback` for the Godot bridge label
- `pause` / `resume`
- `accept-crew`: sealed `residents` / `members` when Godot posts a roster, else founding-crew `templateId`; rebuilds Slice A and refreshes HUD chips (resets event journal)
- `minigame-reward`: `applyMinigameResult` then **produces granted stocks into the live kernel bag** (`appliedToKernel: true`, `chipDeltas`). Godot posts `minigame.scavenge`, `minigame.pipe-patch`, `minigame.power-balance`, `minigame.ruin-crawl`, `minigame.cache-crack`, and `minigame.raid`.
- `expand-spend`: consumes bay `build.materials` into the live kernel and appends `builtRooms` (`appliedToKernel: true`). Godot Expand posts after a local bag spend; missing construction stocks are seeded so the host consume is authoritative.
- `event-draw` / `event-choose` / `event-advance-day`: consequential incidents via `rules/events` (flags, attraction, morale, pendingConsequences). **`event-choose` also applies stock tags into the live kernel** (`appliedToKernel: true`). Draw / advance-day stay journal-only (`appliedToKernel` false).
- GET `/event`: pending incident payload for Godot (also written to `godot/data/live/pending_event.json` when drawn)
- `trade-offer` / `trade-accept` / `trade-reject`: host-side honesty roll before accept; accept records one atomic kernel deal (`propose-deal` + `settle-deal` + `reveal-deal`). Gold comes from the shared kernel stock, delivered goods come from a clan inventory, trust moves in the kernel. Public preview omits honesty.
- `refugee-arrive` / `refugee-admit` / `refugee-deny` / `refugee-decide`: hidden intent rolled before the decision; preview is interview + health only. Admission records a kernel arrival and life; a saboteur schedules a delayed kernel sabotage.
- `defense-status` / `defense-alert` / `defense-raid` / `defense-repair`: kernel alert, threat director, wave, integrity, sabotage, and repair. Repair consumes `spare-parts` from the live stock.
- `crew-status` / `job-assign` / `job-lock` / `job-unassign`: live founder job components. `teach-run` raises the learner one skill level through the kernel `teach` command and moves the tick.
- `speed-status` / `speed-select`: 1x/2x/5x flags from `rules/speed`; wall-clock only, never kernel state. `record-run` / `records`: local survival records with the kernel hash, no global ranking.
- `save` / `load`: full host + kernel save under `godot/data/live/sidecar_save[_slot].json`; load verifies `stateHash` and restores tick, council desks, event journal, builtRooms, and pending sabotage.
- Snapshot carries a `council` block (trade/refugee/defense public state) and a `save` block.
- Readable command errors: `{ ok:false, error:{ code, message } }` → Godot `[code] message`

## Honest limits

- No 2x/5x, leaderboard, or finished playable tower-defense UI
- Trade, refugee, defense, and save/load are live **API** commands and are wired to `scenes/council_panel.tscn` (Council button in the bunker). The panel is a functional desktop UI, not a finished commercial game screen.
- Android cannot run the sidecar and therefore none of these council commands. The panel shows an offline-demo message there.
- Economy drain is not re-simulated each tick beyond what Slice A already baked in
- Godot Loot inventory syncs bag stocks from snapshot `materials` (conditioned item cards stay presentation-only)
- Host minigame tables wired for kernel grants: `minigame.scavenge`, `minigame.pipe-patch`, `minigame.power-balance`, `minigame.ruin-crawl`, `minigame.cache-crack`, `minigame.raid`
- Godot never embeds `simulation/kernel`; Node stays authoritative
- File export (`scripts/export-last100-host.js`) remains a static snapshot path
