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

Without the sidecar, desktop still loads file/embedded HUD; Advance becomes a local presentation clock (not the kernel). Phone Pause/1x never talk to Node.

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
| GET/POST | `/snapshot` | optional `{}` | Slice A HUD + overlay + crew + `pendingEvent` / `eventJournal` |
| GET | `/event` | — | pending incident payload (`pendingEvent`) for the Incident panel |
| POST | `/command` | see below | command result + fresh snapshot (`feedback`, optional `chipDeltas`) |

### Commands

```json
{ "type": "resume" }
{ "type": "pause" }
{ "type": "advance", "ticks": 1 }
{ "type": "accept-crew", "templateId": "crew.shape.mixed" }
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

`advance` detail includes day-cycle fields (`foodConsumed`, `waterConsumed`, `aged`, …) plus `chipDeltas` when stocks moved. Crossing a day also runs event `advanceDay` (delayed consequences) and may chance-draw an incident at a low rate (`drawEvent: true` forces a draw when nothing is pending). Snapshot also carries a safe `feedback` string for the Godot bridge label.

**Kernel authority (desktop):**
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
