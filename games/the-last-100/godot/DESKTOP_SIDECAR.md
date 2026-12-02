# Desktop sidecar demo

Incomplete **desktop-only** playable demo: Godot drives the JS host over localhost HTTP. **Android cannot run this sidecar.**

## Run (2 commands)

From the repo root:

```bash
node scripts/last100-sidecar.js
```

Then open `games/the-last-100/godot` in Godot 4.7 (editor or desktop export) and go **Main menu → Crew → Bunker**.

Optional static JSON (no live commands): `node scripts/export-last100-host.js`. That also writes `data/live/sim_accept_report.json`. `node scripts/sim-accept.js --write` writes the same kernel report. The bunker HUD loads it when the sidecar is down. `meets365DaySurvivalGate` stays false.

## API (127.0.0.1 only)

Default: `http://127.0.0.1:8765`

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/health` | — | ok, tick, paused |
| GET/POST | `/snapshot` | optional `{}` | Slice A HUD + overlay + crew |
| POST | `/command` | see below | command result + fresh snapshot |

### Commands

```json
{ "type": "resume" }
{ "type": "pause" }
{ "type": "advance", "ticks": 1 }
{ "type": "accept-crew", "templateId": "crew.shape.mixed" }
{ "type": "minigame-reward", "result": { "minigameId": "minigame.scavenge", "score": 80 } }
{ "type": "reset" }
```

Override URL in Godot with env `LAST100_SIDECAR_URL`.

## What the player can do

1. Start the sidecar, open Godot, go **Main menu → Crew → Bunker**
2. On **Crew**: press **Accept crew (sidecar)** when enabled (HUD/crew labels refresh)
3. On **Bunker**: press **Advance** (or HUD **Adv**) — bridge label / status show the new **tick**; chips refresh from the host snapshot
4. **Accept crew** on the bunker also works against the same sidecar session

Without the sidecar, desktop falls back to the file bridge; Advance/Accept stay disabled. Phone APKs cannot run the sidecar.

## What they cannot do yet

- Android / phone APK: no live kernel tick
- No 2x/5x, trade, refugees, tower defense, or finished economy loop
