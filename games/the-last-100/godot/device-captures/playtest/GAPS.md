# Playtest gaps — Nothing Phone 2026-12-02

App: `com.craftera.thelast100`. Device `00166157Q000249`. HEAD redeploy after `b0a0cc4`.

## What works

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold nav OK (`28_main_menu.png` / `29_menu.png`) |
| Intro (The Sealing) | Hand-animated Compact runners + Ashfall captions — **no** `VideoStreamPlayer` / ogv (`28_intro_mid.png`). Skip returns to menu (`28_after_intro.png`) |
| Crew builder | Crew JSON/embed loads (`29_crew.png`) |
| Bunker HUD | **Food 16 / Water 16 / Air 0 / Power 72 / Gold 60** (`29_bunker.png`, `hud_probe.json`) — not `—` |
| Desktop sidecar | Live Advance / Accept on PC — `DESKTOP_SIDECAR.md` |

## Still gaps

1. **No live kernel on phone** — sidecar cannot run on Android; Pause/1x is presentation clock or unbound.
2. Mini-games / art rooms continue under other agents.
3. Theme UID import warnings at runtime (text path fallback works).
4. Repo-root `scripts/deploy-last100-android.ps1` RemainingArguments splat treats `-DeviceSerial` as a positional string; call `tools/android-deploy.ps1` directly or omit the flag (default serial is already the Nothing Phone).
