# CrossIndie Ads — evaluation note (do not vendor yet)

**Verdict:** adopt-later · **License:** MIT (glue) + proprietary Google Mobile Ads at export · **Vendored:** no plugin tree

**THE LAST 100 Slice A stays ad-free for now.** Do not enable this addon in `games/the-last-100/godot/`, do not wire banners into the bunker HUD, and do not change playtests for ads.

## What it is

[CrossIndie Ads](https://store.godotengine.org/asset/crossindie/crossindie-ads/) (CrossIndie) is a Godot **4.2+** Android AdMob wrapper with Google UMP consent and an optional **CrossIndie cross-promotion fallback** when AdMob has no fill (or on iOS/desktop where AdMob is not shipped yet).

| Field | Store / upstream |
| --- | --- |
| Type | Addon (`addons/crossindie_ads/` + `addons/cross_indie/`) |
| Version | v0.2.2 · updated 2026-11-26 |
| Godot | **4.2 – 4.7** (tested 4.2.2 and 4.7.2) |
| License | **MIT** on the Godot/Java bridge (`Copyright (c) 2026 CrossIndie`) |
| Source (no login) | https://github.com/Cross-Indie/godot-admob |
| Download (prefer) | GitHub Releases zip — no Asset Store login |
| Store | https://store.godotengine.org/asset/crossindie/crossindie-ads/ |
| Dependencies | Google **play-services-ads** (Maven at Android export); Google **UMP** consent; optional `https://api.crossindie.com` for fallback/share |
| Platforms | Android: AdMob → CrossIndie. iOS / desktop / editor: CrossIndie fallback only (iOS AdMob still roadmap) |

Prefer the GitHub release over the Asset Store CDN when vendoring later so installs stay login-free.

## License / ship rule

- The **addon GDScript + thin AAR bridge** are MIT — retain copyright notice if/when vendored.
- **Google Mobile Ads / UMP** are **not** MIT. They are pulled from Maven at export time (versions pinned per Godot AGP template: e.g. 22.6.0 / 23.6.0 / 25.5.0). Shipping ads implies Google’s SDK terms, Play Console ad policy, and a real privacy policy.
- CrossIndie network calls use a public `app_id` against `api.crossindie.com` (fetch + track). No secrets in the client, but it is still **third-party network + tracking**.
- Store page notes AI-assisted code/docs; author claims device verification. Not a license blocker under MIT, but treat as **young** (v0.2.x, few/no reviews).

Hard rule for shared ship trees (`runtime/assets/`, Last 100 presentation assets): **CC0 art / no surprise network SDKs**. Ads stay out of those paths.

## Privacy / network implications

- Requires Android **custom build template**, **Gradle build**, and **Internet** permission.
- UMP consent flow before AdMob init when enabled.
- Live ads need AdMob app/unit ids; default is Google **test** units (`test_mode` on).
- Fallback/share can show other indie games’ creatives and POST impression/click track events.
- Empty CrossIndie `app_id` → plain AdMob plugin only (still network + Google SDK).

## Architecture fit (engine vs game)

| Layer | Fit |
| --- | --- |
| JS `engine/` kernel | **Poor** — ads are not simulation/commands; keep out of Node kernel |
| Shared Godot presentation for Last 100 | **Wrong** — GOAL forbids forced ads; monetization is **paid 2x/5x speed IAP**, not ads |
| Per-game Godot export (future titles that want AdMob) | **Right** — optional `res://addons/` + Project Settings; disabled by default |

Placeholder for a future shared opt-in story: [`engine/ads/README.md`](../engine/ads/README.md) (docs only; **no plugin code**).

## Decision

**adopt-later** — keep evaluation + opt-in path documented; **do not** copy `addons/crossindie_ads` / `addons/cross_indie` into this repo until a non–Last-100 (or post–Slice A) title explicitly chooses ad monetization.

Revisit when:

1. A game other than THE LAST 100 (or a later Last 100 mode that opts into optional rewarded only) needs Android ads, **and**
2. Store signing + privacy policy + AdMob account exist, **and**
3. Upstream has settled past early 0.2.x / iOS AdMob story is clearer if that platform matters.

Then prefer **per-game** install from GitHub release zip (no login), not a global engine autoload. Last 100 remains ad-free unless product direction explicitly changes.
