# Button-driven desktop flow

Generated 2026-12-05 with Godot 4.7.1 (Vulkan / Radeon Pro 575) and a fresh
`node scripts/last100-sidecar.js`. Each image is the destination **after a real
button `pressed` signal**, not a direct scene load.

| File | Button pressed | What the image shows |
| --- | --- | --- |
| `01-menu-next.png` | Main menu `Next — Crew builder` | Founding crew screen |
| `02-crew-next.png` | Crew builder `Next — Bunker cutaway` | Bunker cutaway |
| `03-bunker-council.png` | Bunker `Council` | Council panel |
| `04-council-trade.png` | Council `Request offer` | Live clan trade offer |

Reproduce:

```powershell
node scripts/last100-sidecar.js
& "$env:USERPROFILE\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe" `
  --path games/the-last-100/godot --position 100,100 --resolution 1280x720 `
  --script res://tools/capture_button_flow.gd
# -> BUTTON_FLOW_OK
```

This proves the real navigation buttons and the dynamic council buttons are
wired. It is still a headless-ish scripted flow, not a recorded human
playthrough; the full video remains a quality-gate item.
