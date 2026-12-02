# Engine ads (opt-in, disabled by default)

**Status:** placeholder only · **Verdict:** adopt-later (see [`tools/crossindie-ads-NOTE.md`](../../tools/crossindie-ads-NOTE.md))

No AdMob / CrossIndie plugin code is vendored here. Nothing in this folder is loaded by the JS kernel, Godot projects, or Android exports.

## THE LAST 100 — Slice A

**Ad-free.** Do not add `addons/crossindie_ads`, do not enable the plugin, and do not call ad APIs from bunker HUD / playtest scenes. Last 100 commercial model is free 1x + optional speed IAP (`games/the-last-100/GOAL.md`), not ads.

## How a future game opts in

When a title deliberately chooses AdMob (or CrossIndie fallback):

1. Download from GitHub (no Asset Store login required):  
   https://github.com/Cross-Indie/godot-admob/releases  
   or clone https://github.com/Cross-Indie/godot-admob
2. Copy **only** into that game’s Godot tree:  
   `addons/crossindie_ads/` and `addons/cross_indie/`  
   (MIT; keep LICENSE / copyright notices)
3. Enable plugins in **that** project’s Project Settings (not engine-wide).
4. Android export: install build template, enable Gradle build + Internet permission.
5. Keep `crossindie_ads/general/test_mode` **on** until store-ready AdMob ids + privacy policy exist.
6. CrossIndie `app_id` optional — empty means AdMob-only glue; still pulls proprietary Google Mobile Ads from Maven at export.

Do **not** drop addons into `engine/ads/` or `runtime/` as a silent global. Prefer game-local `addons/` so titles without ads stay clean.

## Why not vendored now

- No shipping game needs ads yet.
- Export-time Google SDK + UMP + optional `api.crossindie.com` are network/privacy obligations.
- Young upstream (v0.2.x); re-evaluate before locking a shared copy.
