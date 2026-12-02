# Playtest gaps — Nothing Phone 2026-12-02

Captures under this folder (`01`…`07`). App: `com.craftera.thelast100`.

## What works

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold nav OK |
| Intro | Replaced: hand-animated **The Sealing** (no AI `.ogv`) |
| Crew builder | Live/file crew JSON loads: points 2, size 8, experts 2 / generalists 6 |
| Attack / Victory / Game over | Presentation stills reachable from bunker chrome |
| Scavenge entry | Button present on bunker (label glitch `__Scavenge`) |

## Broken / gaps

1. **Bunker HUD empty** — chips `—`, alert empty, label `No host report JSON` while crew JSON *does* load. Loose `assets/data/*.json` in APK not reliably read for host report; embedded stub fallback shipping next.
2. **Presentation clock** — Pause/1x/Advance now work without the sidecar (file/embedded reload + display tick). Accept crew still needs the desktop sidecar. No kernel on device.
3. **Scavenge** — label forced literal (`auto_translate` off); opens `scavenge_sweep.tscn`.
4. **Camera** — no touch pan/pinch; placeholders tear/overlap on landscape phone.
5. **Attack vs Game over** — easy mis-tap; interstitial vs stub confusion.
6. **Skip** on intro partially clipped on landscape safe area.
7. **Placeholder rooms** — CSG boxes + overlapping 3D labels; not a readable cutaway.

## Swarm fixing

- Embed host/crew stubs (this session)
- Scavenge playable loop agent
- Desktop Node sidecar for real Advance
- Touch camera agent
