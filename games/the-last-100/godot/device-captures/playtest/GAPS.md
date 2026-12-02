# Playtest gaps — Nothing Phone 2026-12-02

App: `com.craftera.thelast100`. Device `00166157Q000249`.

## What works

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold nav OK |
| Crew builder | Crew JSON/embed loads |
| Bunker HUD | **Food 16 / Water 16 / Air 0 / Power 72 / Gold 60** (`26_bunker.png`, `hud_probe.json`) — not `—` |
| Desktop sidecar | Live Advance / Accept on PC — `DESKTOP_SIDECAR.md` |

## Still gaps

1. **No live kernel on phone** — sidecar cannot run on Android; Pause/1x is presentation clock or unbound.
2. Mini-games / art rooms continue under other agents.
3. Theme UID import warnings at runtime (text path fallback works).
