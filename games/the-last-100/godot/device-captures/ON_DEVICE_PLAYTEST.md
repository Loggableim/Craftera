# On-device playtest — Slice A flow

Date: 2026-12-02 ~20:45–20:51 CET (flow). Logo redeploy ~20:53–20:56 CET. Device: Nothing Phone A059P (`00166157Q000249`).
Package: `com.craftera.thelast100`. Orientation: `user_rotation=1` locked → logical `2392×1080` (`ROTATION_90`).

## Follow-up — Expand / Inventory / props (2026-12-02 evening)

Local gap pass after Slice A PASS stamps. **No KEYCODE_BACK** (leaves to launcher). Prefer in-UI Close / Continue.

| Gap | Fix |
| --- | --- |
| Inventory / Expand hard to find or tap under alert strip | Phone 2-col rail: `PHONE_TOP` 152, taller touch buttons (40–48), Goals moved right of rail; `_ensure_action_buttons_live` keeps Inventory/Expand visible + tappable |
| Expand Continue / Inventory Close mid-bottom misses | Expand panel grows on phone; Continue + Close min height **64**; Build buttons 112×52 |
| Looted props invisible / unbuilt bay drift after deferred mesh place | `bunker_props` always places stand-ins with meshes; `presentation_root` re-applies bay progress after deferred loot props |
| Crew **Next — Bunker** clipped under Bewohner panel on phone | `crew_builder.tscn` BodyScroll + pinned Nav; phone panel fits viewport (`scene_flow._apply_crew_builder_layout`) |

Retest smoke target: menu → crew (Next visible) → bunker → Inventory → Close → Expand → Continue. Never system BACK. Calibrated bunker taps still Inventory `413,374` / Expand `413,449` / Close Continue `~1196,926`.

### Retest log (gap-fix APK)

| Build | Device | Result |
| --- | --- | --- |
| Expand/Inventory/props APK (~77 MB) via `android-deploy.ps1` @ ~21:18 | Nothing `00166157Q000249` | **Install PASS**; launch OK. Menu→crew OK. **Crew Next clipped** (Bewohner panel) — bunker Inventory/Expand taps not reached this pass |
| Crew Nav pin + prior fixes APK (~68 MB) | Nothing offline; Redmi `1b456e9b` | **APK built**; first `pm install` `INSTALL_FAILED_USER_RESTRICTED`; Files-tap install **PASS** @ 22:07 (`0.1.0-slice-a`) |
| Same APK (~67.9 MB) Redmi re-smoke @ ~22:10–22:30 CET | Redmi `1b456e9b` `2201117TY` | **Slice A smoke PASS** — menu → crew (Nav pin) → bunker → Inventory open/close → Expand open/close. Captures `playtest/redmi_final_*.png`. Never KEYCODE_BACK |
| Morning confirm 2026-12-03 ~07:25–07:30 CET | Redmi `1b456e9b` | **PASS** reconfirmed Inventory/Expand open/close after overnight gap; taps below |
| Feel-swarm fresh APK @ ~08:37–09:25 CET | Redmi `1b456e9b` | Export **PASS** (68 064 898 B). `pm` **USER_RESTRICTED**; Files `AAA-tl100feel` → Paketinstallation **INSTALL PASS** @ **09:19:36**. Feel smoke: portraits **PASS**; Advance deltas **PASS** (Food/Water 16→0, Power 72→68 @ `2020,183`); Inventory Use Food **PASS** (`Used Ration brick`); audio unmute **PARTIAL** then (**09:34 reverify**) **PASS** — root cause OS `STREAM_MUSIC=0`, not missing `e993d64`. See `playtest/GAPS.md` / `feel_logcat_unmute_verify.txt` |

### Redmi smoke (2026-12-02 ~22:10 + 2026-12-03 ~07:25 CET) — PASS

Device landscape **2400×1080** (`ROTATION_90`, app bounds inset left ~93). Package `com.craftera.thelast100` `versionName=0.1.0-slice-a` install time 22:07. adb: `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`.

| # | Step | Result | Capture / notes |
| --- | --- | --- | --- |
| 0 | Launch (monkey) | **PASS** | No KEYCODE_BACK |
| 1 | Main menu | **PASS** | `redmi_final_01_menu.png` — brand seal + Next — Crew builder |
| 2 | Founding crew | **PASS** | `redmi_final_02_crew.png` — Nav pin **Next — Bunker cutaway** visible; ColorRect crew stand-ins (Ash/Rook…) |
| 2b | Soft fade | **PASS** | Black intermediate frames (~12 KB) on menu→crew and crew→bunker |
| 3 | Bunker | **PASS** | `redmi_final_03_bunker.png` — HUD + 2-col rail; **Crew — 8 sealed** stand-in strip |
| 4 | Inventory open/close | **PASS** | `redmi_final_05_inventory.png` → `redmi_final_05b_inv_closed.png` — Loot inventory 6 items; Close — Bunker |
| 5 | Expand open/close | **PASS** | `redmi_final_06_expand.png` → `redmi_final_07_expand_closed.png` — Expand bay + Continue — Bunker |
| Audio | **PARTIAL** | `AudioTrack` active for package but log shows `[mute]`; no `Last100Audio` name lines. Expand Continue wired `_on_continue_pressed` in logcat |

**Redmi recalibrated taps** (Nothing coords need Y shift on this panel):

| Control | Redmi tap | Notes |
| --- | --- | --- |
| Menu Next | `1650,960` | |
| Crew Next | `1476,992` | Mid-face of Nav pin |
| Inventory | `420,430` | Nothing `413,374` opens **Incident** here |
| Inventory Close | `1200,985` | Upper face of Close bar |
| Expand | `420,510` | One row below Inventory |
| Expand Continue | `1200,888` | Continue label mid-face |
| Advance (feel) | `2080–2110,95` | Top-right Advance on alert/goals row (chip drain verified) |
| Inventory Use — stock Food | `400,630` | Mid-face of Use on Ration brick (left col, row 2). Reconfirm 09:38 on `a6d6245` |

Never KEYCODE_BACK.

**RELEASE_READY: no** — this doc records **on-device presentation PASS** only (Slice A loop + logo). Not commercial ship-ready: kernel authority, Android sidecar, release signing, and full CC0 ship audit remain open. See `../PRESENTATION_STATUS.md` § RELEASE_READY. Stamp commit: `23743b6` (logo PASS); logo content: `687d3cd`.

## Deploy

| Step | Result | Notes |
| --- | --- | --- |
| Device online | **PASS** | `adb devices` → `00166157Q000249 device` |
| Full export+install | **PASS** | `tools/android-deploy.ps1` (no `-SkipExport`) @ ~20:43–20:47 — Godot 4.7.1 console; includes phone 2-col HUD |
| APK | **PASS** (installed) | Built at `godot/build/android/the-last-100-debug.apk` · **~92.5 MB** (deploy log **92 531 343**; swarm checksum pass **92 539 535** / SHA256 `FCCD48B4…`). `adb install -r` Success. **Post-run:** APK file gone from disk (only `.apk.idsig` @ 20:47); phone still has the installed build. Older leftover: `godot/builds/the-last-100-debug.apk` (~34 MB, stale). |
| Launch + landscape | **PASS** | monkey launcher; `wm user-rotation lock 1` |
| Logo APK redeploy | **PASS** | Fresh full export+install @ 20:56 includes logo commit `687d3cd`. APK **92 576 624** bytes · SHA256 `9525C0256CF925EA03E0199BFA7737B2C13D8132CC11A86C6618EF1ADD710F8D`. Main menu brand crest + gold wordmark (not plain title text): `playtest/logo_pass_main_menu_20261202-205624.png` |

## Logo redeploy (commit `687d3cd`)

Shell **596041** — Full Android export and install (`android-deploy.ps1` → device `00166157Q000249`). Godot reimported `logo_the_last_100.png`, exported debug APK (**92 576 624** bytes), `adb install -r` **Success**, launched, exit **0**.

| Check | Result | Notes |
| --- | --- | --- |
| Install | **PASS** | Incremental/streamed install Success; package `com.craftera.thelast100` |
| Main menu brand logo | **PASS** | Circular gold seal + **THE LAST 100** / **HOLD THE SEAL** wordmark — not plain title text |
| Contrast (pre-logo) | plain text | Earlier flow capture `playtest/flow_01_main_menu.png` still shows text-only title |

Proof screencap: `the-last-100-20261202-205602.png` (deploy auto-capture after launch).

## Flow results

| # | Step | Result | Capture |
| --- | --- | --- | --- |
| 1 | Main menu | **PASS** | `playtest/flow_01_main_menu.png` (+ stamped `*_20261202-204740.png`) |
| 2 | Next → crew | **PASS** | `playtest/flow_03_crew.png` — Accept disabled on Android |
| 2b | Intro | **SKIP** | Menu Next → Crew |
| 3 | Next → bunker | **PASS** | `playtest/flow_04_bunker.png` / `pass_bunker_hud.png` — HUD Food/Water/Air/Power/Gold; alert `e2 power dark` |
| 3b | Expand / Inventory / Incident **visible** | **PASS** | Phone landscape **2-column** left rail: Scavenge / Pipe / Power / Ruin \| Cache / **Incident** / **Inventory** / **Expand**. On device in this APK — no rebuild needed for visibility. |
| 4 | Scavenge | **PASS** | `playtest/flow_05_scavenge.png` (`*_204740`) — Scavenge Sweep step 1/8 |
| 5 | Inventory | **PASS** | `playtest/pass_inventory.png` / `flow_08_inventory_try.png` — Loot inventory, 5 conditioned items |
| 6 | Expand | **PASS** | `playtest/pass_expand.png` / `flow_07_expand_try.png` — Expand bay + Build rows |
| 7 | Incident | **PASS** | `playtest/flow_09_incident_try.png` — Strangers at the hatch (opened from HUD) |
| 8 | Attack | **PASS** | `playtest/pass_attack.png` / `flow_06_attack.png` — RAID APPROACH interstitial |

## Logcat / crashes

Filter: `playtest/flow_logcat_errors.txt`.

| Check | Result |
| --- | --- |
| `FATAL EXCEPTION` / `Fatal signal` | **None** for `com.craftera.thelast100` |
| Process stay-alive | **PASS** — stayed on Attack / panels when using in-UI Close/Continue |
| Godot noise | UID fallback warnings (`hud.tscn`); non-fatal `get_meta('last100_suggest_tween')` on Scavenge Sweep highlight |
| System BACK | **Avoid** — leaves app (launcher / YT Music). Prefer Close / Continue / Back chrome |

## Tap coords (landscape 2392×1080)

Godot stretch `canvas_items` + `expand` → logical ≈ **1595×720**, scale **~1.5** to screen.

| Control | Screen tap (calibrated) | Also worked |
| --- | --- | --- |
| Menu Next | `1800,900` | `1423,934` |
| Crew Next | `1388,936` | `1398,940` |
| Scavenge (L0) | `149,224` | `100,235` |
| Inventory (R2) | **`413,374`** | |
| Expand (R3) | **`413,449`** | |
| Inventory Close | `1200,1000` | `1195,1002` |
| Expand Continue | `1196,926` | (bottom mid often misses) |
| Attack | `400,960` | `376,1000` |

Godot `SurfaceView` — uiautomator has no button bounds.
