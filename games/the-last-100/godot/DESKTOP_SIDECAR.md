# Desktop sidecar demo

Incomplete **desktop-only** playable demo: Godot drives the JS host over localhost HTTP. **Android cannot run this sidecar.**

## Run (2 commands)

From the repo root:

```bash
node scripts/last100-sidecar.js
```

Then open `games/the-last-100/godot` in Godot 4.7 (editor or desktop export) and go **Main menu → Crew → Bunker**.

Optional static JSON (no live commands): `node scripts/export-last100-host.js`.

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

- See live HUD chips / alert / overlay from the Node host
- **Pause / Resume** and **Adv** (1x button) to step the kernel tick
- Without the sidecar, desktop falls back to the file bridge / checked-in stub (controls stay disabled)

## What they cannot do yet

- Android / phone APK: no sidecar, Pause/1x stay disabled
- No 2x/5x, trade, refugees, tower defense, full crew builder accept from the shell buttons, or finished economy loop
