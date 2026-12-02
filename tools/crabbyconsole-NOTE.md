# CrabbyConsole — evaluation note (do not vendor)

**Verdict:** skip · **License:** MIT or Apache-2.0 · **Vendored:** no

## What it is

[CrabbyConsole](https://store.godotengine.org/asset/bauxitedev/crabbyconsole/) (bauxitedev) is an in-game **dev console** addon (Rust + GDScript): arbitrary GDScript at runtime, custom `:commands`, watches, perf metrics, 2D/3D debug draw, plots, autocomplete, remote console. Open with `~`. Plugin path after install: project `addons/` + enable in Project Settings.

## License / ship rule

Not CC0. **MIT or Apache-2.0** (dual). Allowed only as clearly **dev-only** under `tools/` or `addons/` — never in `runtime/assets/`, never enabled on Android release export.

## Compatibility

| Check | Result |
| --- | --- |
| Godot 4.7 | ✅ (store: 4.6.x / 4.7.x / 4.8.x) |
| Windows / Linux | ✅ |
| Android / iOS / Web / macOS | ❌ |

Beta as of v0.5.1 (2026-09). Requires ≥ Godot 4.6.

## Why skip now

No current console workflow in The Last 100 / Craftera Slice A; prefer not to vendor unused toolchains. Revisit later as **adopt-dev-only** for PC debug only if interactive runtime commands become a real need.

## Pairing with FrameGauge

[FrameGauge](https://store.godotengine.org/asset/pft-studio/framegauge/) (`tools/framegauge-NOTE.md`, verdict **adopt-dev-only**, not vendored) is the better optional FPS / frame-time HUD. Together they would cover overlay + console on **desktop** debug builds only; neither ships in APK. Skip wiring both until there is an actual PC profiling loop.
