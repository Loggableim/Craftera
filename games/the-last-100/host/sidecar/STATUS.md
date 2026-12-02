# Desktop sidecar host

Status: **desktop-only playable demo**. Incomplete. Not a finished bunker.

`node scripts/last100-sidecar.js` binds **127.0.0.1** and keeps a live Slice A kernel session. Godot on the same machine can GET `/snapshot` and POST `/command`. **Android cannot run this process.** Phone APKs stay on the file/stub bridge (`playable` false).

## What works

- Snapshot: Slice A HUD chips, alerts, network overlay, tick, stateHash
- `advance` / `advance-tick`: kernel clock step while unpaused
- `pause` / `resume`
- `accept-crew`: founding-crew template via existing host APIs, then rebuilds Slice A
- `minigame-reward`: `applyMinigameResult` then produces granted stocks into the kernel bag

## Honest limits

- No 2x/5x, trade, refugees, tower defense, or leaderboard
- Economy drain is not re-simulated each tick beyond what Slice A already baked in
- Godot never embeds `simulation/kernel`; Node stays authoritative
- File export (`scripts/export-last100-host.js`) remains a static snapshot path
