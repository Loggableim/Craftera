# Playtest gaps — Nothing Phone 2026-12-02

Captures under this folder (`01`…`07`). App: `com.craftera.thelast100`.

## What works

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold nav OK |
| Intro | **Theora `.ogv` plays** (full bunker cinematic) |
| Crew builder | Live/file crew JSON loads: points 2, size 8, experts 2 / generalists 6 |
| Attack / Victory / Game over | Presentation stills reachable from bunker chrome |
| Scavenge entry | Button present on bunker (label glitch `__Scavenge`) |

## Broken / gaps

1. **Bunker HUD empty** — chips `—`, alert empty, label `No host report JSON` while crew JSON *does* load. Loose `assets/data/*.json` in APK not reliably read for host report; embedded stub fallback shipping next.
2. **Not playable** — Pause/1x/Add crew disabled; no tick; no kernel on device.
3. **Scavenge** — tap did not open playable loop; label mangled (`__Scavenge`).
4. **Camera** — no touch pan/pinch; placeholders tear/overlap on landscape phone.
5. **Attack vs Game over** — easy mis-tap; interstitial vs stub confusion.
6. **Skip** on intro partially clipped on landscape safe area.
7. **Placeholder rooms** — CSG boxes + overlapping 3D labels; not a readable cutaway.

## Swarm fixing

- Embed host/crew stubs (this session)
- Scavenge playable loop agent
- Desktop Node sidecar for real Advance
- Touch camera agent
