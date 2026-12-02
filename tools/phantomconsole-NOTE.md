# Phantom Console — evaluation note (do not vendor)

**Verdict:** skip · **License:** unclear / non-CC0 (treat as adopt-dev-only at best) · **Vendored:** no

## What it is

Informal name used in The Last 100 / Craftera loot notes for third-party Godot **in-game console / debug** addons in the same class as CrabbyConsole (runtime command shell, watches, debug draw). No Phantom Console tree is vendored in this repo.

## License / ship rule

Not CC0. **Do not** copy into `runtime/assets/`, `games/*/godot/assets/`, or enable on Android release exports. Commercial ship art/code policy for this title: CC0-only in the ship binary; MIT/CC-BY debug tools stay adopt-dev-only under `tools/` or a local `addons/` install that is export-excluded.

## Why skip

- CrabbyConsole already covers the console niche if needed later (`tools/crabbyconsole-NOTE.md`, verdict **skip**).
- FrameGauge covers FPS / frame-time HUD if needed (`tools/framegauge-NOTE.md`, verdict **adopt-dev-only**).
- No current Slice A workflow requires a second console addon.

Revisit only if a specific Phantom Console upstream is chosen, license is read as MIT/Apache (or better), and install is clearly desktop-debug-only.
