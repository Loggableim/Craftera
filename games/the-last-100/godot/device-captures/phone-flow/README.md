# Phone-layout visual flow captures

Generated 2026-12-05 with Godot 4.7.1 (Vulkan / Radeon Pro 575), a live
`node scripts/last100-sidecar.js`, and a temporary 960×540 project viewport to
exercise the phone-landscape layout. Downscaled from 5120×2880 to 1920×1080.

| File | Screen |
| --- | --- |
| `01-menu.png` | Main menu, phone layout |
| `02-crew.png` | Founding crew, phone layout |
| `03-bunker.png` | Bunker cutaway, two-column action grid with Council |
| `04-council.png` | Council panel fitted to 540 px height with scroll |
| `05-council-trade.png` | Council panel after a live trade offer |
| `06-council-trade-result.png` | Council panel after accepting the trade |
| `07-council-defense.png` | Scrolled panel: defense, speed, local top-record list |

Reproduce: temporarily set `window/size/viewport_width=960` and
`window/size/viewport_height=540` in `project.godot`, then run
`tools/capture_flow.gd` with `LAST100_CAPTURE_DIR=res://device-captures/phone-flow`.
Revert the viewport size afterwards.

## Fixes proven by these captures

- The 9th action (`Council`) stays inside the two-column phone grid; the layout
  uses five rows instead of creating a clipped third column.
- The council panel shrinks to the viewport height and scrolls instead of
  clipping its title and content at 540 px.
- Goals/Gear moved right of the Power/Water/Air toggles, below the alert strip,
  on a translucent status strip.
- The crew strip moved to the right side, clear of the bottom scene-flow
  buttons and the Power/Water/Air toggles.

## Remaining phone gaps

- Performance and real touch behavior remain a device gate (`DEVICE_TEST.md`).
