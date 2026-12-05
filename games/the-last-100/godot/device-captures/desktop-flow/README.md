# Desktop visual flow captures

Generated 2026-12-05 on Windows with Godot 4.7.1 (Vulkan / Radeon Pro 575)
and a live `node scripts/last100-sidecar.js`. Images were downscaled from the
5120×2880 viewport to 1920×1080 for review.

| File | Screen |
| --- | --- |
| `01-menu.png` | Main menu |
| `02-crew.png` | Founding crew builder (sidecar connected) |
| `03-bunker.png` | Bunker cutaway after layout cleanup |
| `04-council.png` | Council panel live from the sidecar |
| `05-council-trade.png` | Council panel after a clan trade offer |
| `06-council-trade-result.png` | Council panel after accepting the trade (trust changed) |
| `07-council-defense.png` | Scrolled panel: refugee gate, defense integrity 80/100, speed locks, local top-record list |

Reproduce:

```powershell
node scripts/last100-sidecar.js
& "$env:USERPROFILE\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe" `
  --path games/the-last-100/godot --position 100,100 --resolution 1280x720 `
  --script res://tools/capture_flow.gd
```

The capture script renders the real scenes and saves the viewport texture, so
it works even when OS-level screenshots cannot access the desktop. It also
resizes captures to 1920×1080 before saving.

## Layout fixes proven by these captures

- The ninth action (`Council`) no longer collides with the Power/Water/Air
  toggles; the desktop rail is fitted above them.
- Goals/Gear and the sidecar bridge strip moved below the HUD alert strip.
- Both status areas now sit on translucent strips; the bridge/Advance row is
  readable over the 3D cutaway.
- Network toggles moved right of the action rail; the crew strip moved to the
  bottom-right, clear of the bottom scene-flow buttons.

## Remaining visual gaps

- Bunker bridge/status text still sits over the 3D cutaway; a dedicated strip
  with a translucent panel would read better.
- Phone-size capture and performance are still blocked (see `DEVICE_TEST.md`).
- Art, lighting, animation, music, accessibility, and final typography remain
  part of `design/QUALITY_GATE.md`.
