# FrameGauge — evaluation note (do not vendor into ship tree)

**Verdict:** adopt-dev-only · **License:** MIT · **Vendored:** no

## What it is

[FrameGauge](https://store.godotengine.org/asset/pft-studio/framegauge/) (PFT Studio) is a Godot **performance monitoring & benchmarking** addon: real-time FPS / frame-time HUD, 1% lows, history graph, memory/draw-call metrics, session recording/compare, CSV/JSON/HTML reports. Install path: `res://addons/pft_benchmark/`.

## Why not in `runtime/assets/` or release APK

Hard rule for Craftera / The Last 100 shared library and shipped binaries: **CC0 only**. FrameGauge is **MIT** (retain copyright notice). Do **not** copy it into `runtime/assets/`, do **not** enable it in release Android exports by default.

## When / how to use locally

- Optional **dev-only** install into a game project’s `addons/` (e.g. `games/the-last-100/godot/addons/`) for Slice A presentation profiling or PC debug runs.
- Enable plugin in Project Settings only while debugging; leave off for shipping exports.
- Upstream: tested with **Godot 4.7.2** (matches our 4.7 target); public beta as of 2026-12.
- Source: https://github.com/FN1p/FrameGauge

## Alternative

For a one-line FPS overlay, prefer a tiny in-house `Label` + `Engine.get_frames_per_second()` / `Performance` monitors — no third-party license.
