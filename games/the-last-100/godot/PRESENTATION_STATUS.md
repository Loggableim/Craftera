# The Last 100 — presentation status

Status date: 2026-12-02 (Slice A audio + kernel authority / Android offline-demo notes).

## RELEASE_READY: no

**On-device Slice A presentation loop: tested PASS** (bunker → loot → expand → threat + brand logo). **Commercial / store ship: not ready.**

**Android product stance:** Slice A phone APKs are a **scoped offline demo** (presentation clock + embedded HUD) — not live kernel. Decision + phases: [`docs/ANDROID_AUTHORITY.md`](docs/ANDROID_AUTHORITY.md).

### Audio (2026-12-02)

Autoload **`CrafteraAudio`** (`addons/craftera_audio/` ← mirror of `runtime/audio/`) + cue map Autoload **`Last100Audio`** (`scripts/game_audio.gd`). Curated CC0 under `assets/audio/` (Kenney Interface, yd factory, rubberduck loops, StarNinjas hits, bonzille alarm — `SOURCE.md` / `CUE_MAP.md`). Cues play through `play_ui` / `play_sfx` / `play_ambience`; local players are fallback only. Mute via `user://last100_audio_mute.json`. Phone volumes low. Not a music score.

| Gate | Verdict | Evidence |
| --- | --- | --- |
| Slice A playable loop (presentation) | **PASS** on device | `device-captures/ON_DEVICE_PLAYTEST.md` — menu→crew→bunker→scavenge→inventory→expand→incident→attack; logo redeploy `687d3cd` / stamp `23743b6` |
| Branding logo | **PASS** | `playtest/logo_pass_main_menu_20261202-205624.png`; brand `assets/ui/brand/` (original / CC0) |
| Kernel authority in Godot / APK | **PARTIAL** | Desktop Scavenge / Pipe / Power / Ruin / Cache / Expand / Incident / Raid → sidecar (`minigame-reward` / `expand-spend` / `event-choose`) → live kernel (`appliedToKernel: true`). Loot inventory panel still false; APK has no Node host |
| Android live sidecar / host | **FAIL** (accepted for Slice A marketing) | Desktop-only `last100-sidecar.js`; phone = offline demo per `docs/ANDROID_AUTHORITY.md` (`host/sidecar/STATUS.md`) |
| CC0-only commercial ship hygiene | **PARTIAL** | Industrial tiles **CC0 verified**. Attack Theora + mood/intro stills + unclear room albedos **unhooked** from Slice A (solid panels / CC0 textures; still on disk — `assets/SHIP_EXCLUDE.md`). Export filter drops `assets/cinematics/*` + room panel/tex JPGs. Residual: replace with authored CC0 art when polish allows; keep Atomic Realm out; MIT tools = NOTE-only. |
| Store packaging | **FAIL** | Debug APK + debug keystore only (`android/KEYSTORE.md`); no release signing / store listing / IAP |

### Blockers (ordered)

1. **Kernel authority** — Desktop loot mini-games (scavenge / pipe / power / ruin / cache), expand, incident, and raid are kernel-authoritative via sidecar. Loot inventory panel and phone still presentation-only (offline-demo stance).
2. **Android live authority** — deferred by design for Slice A marketing (`docs/ANDROID_AUTHORITY.md`). Phone cannot Accept crew or live-tick; Phase 2 remote spike / Phase 3 bundled host are post-desktop-parity.
3. **Release signing + store checklist** — debug keystore only; no production keystore, Play listing, privacy policy, IAP (SIM-13+).
4. **CC0 ship polish** — Slice A no longer loads AI/unclear cinematics; optional authored CC0 replacements for solid panels; keep `SHIP_EXCLUDE` export filter + restricted/MIT tools out of release.
5. **Scope beyond Slice A demo** — SIM-10 vertical slice, iOS (SIM-11), monetization/leaderboard (SIM-13–15) open per `../RELEASE.md`.

### Recommended next work

1. Wire desktop loot inventory panel reads/writes toward host authority when a path exists; keep presentation bag honest until then.
2. Keep Android marketing builds on the offline-demo stance; follow `docs/ANDROID_AUTHORITY.md` phases before claiming live kernel on phone.
3. Optional CC0 cinematic art pass (solid panels are ship-safe); keep `SHIP_EXCLUDE.md` export filter + LICENSE_INDEX current.

### Kernel-authoritative vs stub (desktop)

| Surface | Kernel-authoritative? | Notes |
| --- | --- | --- |
| Scavenge Sweep rewards | **Yes (desktop sidecar)** | Finish POSTs `minigame-reward` (`minigame.scavenge`); host tiers produce into kernel; HUD chips refresh |
| Pipe Patch rewards | **Yes (desktop sidecar)** | Finish POSTs `minigame-reward` (`minigame.pipe-patch`); host tiers produce spare-parts / metal into kernel |
| Power Balance rewards | **Yes (desktop sidecar)** | Finish POSTs `minigame-reward` (`minigame.power-balance`); host tiers produce fuel into kernel |
| Ruin Crawl rewards | **Yes (desktop sidecar)** | Finish POSTs `minigame-reward` (`minigame.ruin-crawl`); host tiers produce construction / metal / wood / medicine into kernel |
| Cache Crack rewards | **Yes (desktop sidecar)** | Finish POSTs `minigame-reward` (`minigame.cache-crack`); host tiers produce spare-parts / electronics / construction-material / Gold into kernel |
| Raid Hold rewards | **Yes (desktop sidecar)** | Finish POSTs `minigame-reward` (`minigame.raid`); host tiers produce spare-parts / ammunition into kernel |
| Expand bay spend | **Yes (desktop sidecar)** | Build POSTs `expand-spend`; host consumes materials + appends `builtRooms`; local bag still spends for bay lights |
| Incident / event-choose | **Yes (desktop sidecar)** | Choice POSTs `event-choose`; journal resolve + stock tags write the live kernel |
| Accept crew / Advance tick | Yes (desktop) | Existing sidecar commands |
| Android all of the above | No | No Node sidecar on device |

---

This folder is **not a finished playable bunker** (kernel-bound). A **desktop-only sidecar demo** can drive the JS host on localhost; **Android cannot**. The Godot 4 editor/runtime **may be missing** on CI and on a developer machine. `tests/theLast100Presentation.test.js` checks file structure only and does **not** spawn `godot`.

Nothing in this project embeds `simulation/kernel`. Godot does not spawn Node. Desktop can (1) run `node scripts/last100-sidecar.js` and talk HTTP to `127.0.0.1:8765`, or (2) read JSON under `data/live/`. The bunker prefers `sim_accept_report.json` from `node scripts/sim-accept.js --write` (also written by `node scripts/export-last100-host.js`), then `slice_a_host_report.json`. That file is not a 365-day survival pass. If the sidecar is down and that folder is empty, the screens use the checked-in / embedded files and a **presentation clock** (Pause / 1x reload the snapshot and advance a display tick). Android does not run Node, so a phone APK keeps the stub packed at export and uses the same presentation clock. See `DESKTOP_SIDECAR.md`.

## Scene loop

Boot scene is `scenes/main_menu.tscn`. `go_next()` and `go_back()` only change packed scenes: main menu, crew builder, bunker cutaway, attack interstitial. Authority stays in the JavaScript host and kernel. This is not a playable vertical slice.

### Soft scene fade (2026-12-02)

Autoload **`Last100Transition`** (`scripts/scene_transition.gd`) covers menu ↔ crew ↔ bunker (and other `scene_flow._change` targets) with Cashew **Universal Transition Shader** Simple Fade (`assets/shaders/cashew-universal-transition/` ← mirror of `runtime/assets/shaders/cashew-universal-transition/`). Full-screen veil blocks taps only during the ~0.28s cover/reveal; idle `mouse_filter` is IGNORE so phone layout and calibrated taps stay unchanged. Mini-game / Inventory / Expand returns still use direct `change_scene_to_file` (not faded). **Pixel Planet** (`runtime/assets/shaders/fcidade-pixel-planet/`) stays **adopt-later** under `tools/SPACE_SPINOFF.md` — not wired into Slice A.

| Screen | What it does now |
| --- | --- |
| Main menu | Next opens the crew builder (soft fade via `Last100Transition`). Intro opens `scenes/intro.tscn` through `open_intro()`. Back stays disabled. |
| Intro | Hand-animated **The Sealing** (`intro_story.gd`): Fast hook — sparse bunker stakes, Ashfall, Compact (loot/grow → threats), shaft descent, capacity plate, title. Solid ColorRect beat panels (AI intro JPGs **unhooked**, still on disk). Opening calls `play_intro()`. Skip / Continue return to the main menu and inset to the display safe area. Continue stays hidden until the beats finish. `USE_REVIEW_VIDEO := false`. No AI video. Lore in `design/LORE.md`. Not the main scene. `play_attack()` is unused here (attack interstitial owns that). |
| Crew builder | **Founding crew composer** on menu→crew→bunker. Creation-point budget **100** (not gold): hire **generalist 8** / **expert 25**, min **4**, spent/remaining shown; scavenger (32) and mixed (98) presets; Remove last refunds; **Seal roster (local)** writes `Last100RunState.crewRoster`. Roster list has procedural ColorRect portraits; **Bewohner look** edits selected hire (name/role/tones; archetype locked). Prefer live intro-flow when present, else seed scavenger team. **Add generalist** / **Add expert** stay presentation-only counters (honest labels). **Accept crew** (sidecar) posts the **sealed roster** (`residents`) when present, else a founding template. No third-party character art (`tools/character-creator-NOTE.md`). Shell **not** instanced by the cutaway. |
| Bunker cutaway | Orthographic cutaway with modular open-front rooms under `scenes/rooms/` (charcoal concrete shells, steel lips, soft warm room lights). **Sparse starter:** generator, water-treatment, ventilation, and dormitory stay warm/alive; storage / workshop / canteen / hydroponics / clinic / security read as colder dim expandable bays (darker shell overlay, steel rim, cold low OmniLight, props hidden, permanent `BayFixtures` conduit/pipe stubs) until `apply_bay_progress` (or a host snapshot / presentation `builtRoomIds`) lights them. Sealed `crewRoster` paints a bottom-left ColorRect inhabitant strip plus dormitory capsule/Label3D stand-ins (`bunker_inhabitants.gd`). Desktop prefers the localhost sidecar when `last100-sidecar.js` is up (Pause / 1x / Advance). Otherwise a presentation clock enables Pause / 1x / Advance against `data/live/sim_accept_report.json` when that file is present, then the Slice A host file, then embedded JSON. That report is not a 365-day survival pass. Android never gets the sidecar. **Attack** opens `scenes/attack_interstitial.tscn`. **Scavenge** / **Pipe Patch** / **Power Balance** / **Ruin Crawl** / **Cache Crack** / **Incident** / **Inventory** / **Expand** open presentation mini-loops, the event panel, loot inventory, and bay expand (`auto_translate` off for literal labels). Authority stays in the JS host/kernel. |
| Attack interstitial | `scenes/attack_interstitial.tscn`. Solid ColorRect mood panel (attack Theora + still **unhooked**), caption bar, Skip / Back → bunker. **Hold the ridge** opens `scenes/raid_hold.tscn` (presentation combat choices). Opening calls `play_attack()` (no-video). **Victory** / **Game over** open presentation stubs. Not kernel combat (`appliedToKernel` false). |
| Victory | `scenes/victory.tscn` solid panel + caption (AI victory still unhooked). Continue → main menu. Retry → bunker. Not a kernel outcome. |
| Game over | `scenes/game_over.tscn` solid panel + caption (AI game-over still unhooked). Continue → main menu. Retry → bunker. Not a kernel outcome. |
| Scavenge Sweep demo | `scenes/scavenge_sweep.tscn`. Offline GDScript port of `minigames/scavengeSweep.js`. Early-loot framing for the small bunker (not full 100-pop). Eight sweep/pass steps with landscape action row, suggested-lane highlight, hit/miss/hazard flashes + status lines, scrap/food reward preview, then reward text. **Desktop:** on finish posts sidecar `minigame-reward` (`minigame.scavenge`) so host tier grants **produce into the live kernel** (`appliedToKernel` true); presentation bag still stocks Expand scrap. **Android / sidecar-down:** bag/text only (`appliedToKernel` false). Writes `user://scavenge_input_log.json` for `node scripts/score-last100-minigame.js`. |
| Pipe Patch demo | `scenes/pipe_patch.tscn`. Offline GDScript port of `minigames/pipePatch.js`. Early repair mission copy; connect inlet→outlet links in 6 attempts; suggested next link + connected/wrong flashes; materials/repair reward preview. **Desktop:** on finish posts sidecar `minigame-reward` (`minigame.pipe-patch`) so host tiers **produce spare-parts / metal into the live kernel** (`appliedToKernel` true); infra-damage notes stay presentation text. **Android / sidecar-down:** bag/text only (`appliedToKernel` false). |
| Power Balance demo | `scenes/power_balance.tscn`. Offline GDScript port of `minigames/powerBalance.js`. Early generator/fuel mission; eight nudge steps with needle ProgressBar, suggested-nudge highlight, green/out flashes. **Desktop:** on finish posts sidecar `minigame-reward` (`minigame.power-balance`) so host tiers **produce fuel into the live kernel** (`appliedToKernel` true). **Android / sidecar-down:** bag/text only (`appliedToKernel` false). |
| Ruin Crawl demo | `scenes/ruin_crawl.tscn`. Offline GDScript port of `minigames/ruinCrawl.js`. Six enter/skip site picks for early-game construction loot. **Desktop:** on finish posts sidecar `minigame-reward` (`minigame.ruin-crawl`) so host tiers **produce construction / metal / wood / medicine into the live kernel** (`appliedToKernel` true). **Android / sidecar-down:** bag/text only (`appliedToKernel` false). |
| Cache Crack demo | `scenes/cache_crack.tscn`. Offline GDScript port of `minigames/cacheCrack.js`. Five dial sets (or early confirm) for electronics/spare-parts/construction-material; optional top-band Gold. **Desktop:** on finish posts sidecar `minigame-reward` (`minigame.cache-crack`) so host tiers **produce into the live kernel** (`appliedToKernel` true). **Android / sidecar-down:** bag/text only (`appliedToKernel` false). |
| Raid Hold demo | `scenes/raid_hold.tscn`. Offline GDScript port of `minigames/raidHold.js`. Five wave choices (place turret / reinforce / hold fire) from Attack → **Hold the ridge**. Status names pressure (RUSH / SUSTAINED / LIGHT), suggests the matching action, and tracks score vs the ≥50 hold gate; end screen labels HELD vs BREACHED. **Desktop:** on finish posts sidecar `minigame-reward` (`minigame.raid`) so host tiers **produce spare-parts / ammunition into the live kernel** (`appliedToKernel` true); presentation bag still updates. **Android / sidecar-down:** bag/text only (`appliedToKernel` false). Score ≥50 unlocks Victory stub; lower unlocks Game over stub. |
| Event decision | `scenes/event_decision.tscn`. Consequential incident panel (`apply_event(dict)`). Title, prompt, 2–3 choices; picking one shows immediate tags plus `later: …` delayed beats, then Continue → bunker. Offline path prefers live `Last100RunState` fire/wear incidents when a device is failing or on fire; else desktop sidecar `GET /event` / snapshot `pendingEvent`; else `data/live/pending_event.json`, then `data/event_decision_stub.json`, else an embedded demo. **Desktop:** choice POSTs `event-choose` so journal resolve + stock tags write the live kernel (`appliedToKernel` true). **Android / sidecar-down:** tags stay local (`appliedToKernel` false). |
| Loot inventory | `scenes/loot_inventory.tscn` (bunker **Inventory**). Responsive grid of conditioned item cards (icon, charcoal/gold condition border, name, stats, trade value) from `Last100RunState.itemInstances`. Empty bag stubs 5 sample rolls. Category filter chips. Close → bunker. Sprites under `assets/loot/items/` (mirrored to `runtime/assets/sprites/loot-items/`). Presentation only (`appliedToKernel` false). |
| Expand bay | `scenes/expand_bay.tscn`. Spend looted materials to build dim expandable bays (storage / workshop / canteen / hydroponics / clinic / security). Costs from `content/rooms.json` `build.materials` (embedded fallback). Bag from `Last100RunState` when present, else a demo bag written to `user://last100_run_state.json`. Build spends mats, appends `builtRoomIds`, bumps attraction slightly; Continue → bunker re-applies `apply_bay_progress`. **Desktop:** also POSTs `expand-spend` so host consume + `builtRooms` land in the live kernel (`appliedToKernel` true). **Android / sidecar-down:** local bag only (`appliedToKernel` false). |

## Wired in the cutaway

`scenes/bunker_cutaway.tscn` is the bunker screen, not the boot scene.

| Piece | What it does now |
| --- | --- |
| Orthographic camera | `pan_by` / `zoom_by`. Keyboard, wheel, middle/right-drag, one-finger drag pan, and pinch zoom. |
| HUD host | `scripts/hud.gd` calls `layout_profile` and instances the compact shell (phone landscape or portrait) or the comfortable shell (tablet and desktop). The default 1280×720 window is the tablet profile, not a locked layout. |
| HUD binder | `HUD.apply_snapshot(snapshot: Dictionary)` copies chip and alert text. The cutaway root forwards that call. Missing keys stay `—`. |
| Network overlay | `apply_network_overlay(graph: Dictionary)` draws `from` / `to` / `network` / `broken` ghost lines. Power, water, and air layers start **hidden**. Toggles only show lines. This is not a routing UI. |
| Bay progress | `apply_bay_progress(built_room_ids)` / `_apply_run_state_bay_progress` on `_ready` dims expandable empty bays (darker charcoal shell overlay, cold dim OmniLight, props hidden, brighter steel rim; `BayFixtures` stay). Loads `Last100RunState.builtRoomIds` from `user://last100_run_state.json` so loot-funded expands persist. No Label3D captions. |
| Presentation run state | `scripts/run_state.gd` (`Last100RunState`) keeps a materials bag, `itemInstances`, built bays, `crewRoster` (Bewohner looks), attraction/morale/day/flags across loot → expand → incident → raid. Mini-game `record_finish` applies rewards into the bag; Ruin Crawl `itemDrops` become inventory. HUD alert strip shows `Day N · mats · attract X.XX` plus Expand/Attack hints. Bag itself is not the kernel; desktop Scavenge / Pipe / Power / Ruin / Cache / Expand / Incident / Raid additionally post host grants via sidecar (`appliedToKernel` true on those paths). |
| Room device maintenance / fire risk | Presentation loop in `scripts/room_devices.gd` + `Last100RunState.roomDevices` (mirrored by `presentation/roomDevices.js`). Generator / pumps / vent heater (and expandable cooker / workshop / clinic / security gear) lose maintenance on Advance days and some mini-game use; low maintenance raises fire risk and can ignite. HUD shows caution/critical alerts. **Incident** prefers `event.room-fire` / `event.device-wear` with extinguish (loot extinguisher or spare-parts) or service choices. Red extinguisher stand-ins via `bunker_props.gd`; burning rooms get CC0 fire/smoke particles. Still `appliedToKernel` false — separate from after-Slice-A `rules/maintenance` stubs. |
| Continuous loop | Bunker `_ready` / `refresh_from_run_state()` loads the bag, `apply_bay_progress(builtRoomIds)`, paints sealed crew inhabitants, then `HostReportStub.reapply_run_state_hud` merges the Day/mats/attraction summary (and re-attaches `builtRoomIds` so bay lights survive HUD reapply). Expand / Inventory / Raid / Incident Close returns reload the cutaway so bay + HUD + crew strip refresh. ~60s addictive path: loot mini-game → Inventory → Expand a bay → Incident choice → Attack / Hold the ridge (threat rises). Still presentation-only. |
| Scene flow | `go_back()` opens the crew builder scene. `go_next()` / Attack opens the attack interstitial (`auto_translate` off). Victory and Game over open presentation stubs. |
| Mini-game entry | `ScavengeDemo` buttons: **Scavenge**, **Pipe Patch**, **Power Balance**, **Ruin Crawl**, **Cache Crack**, **Incident**, **Inventory**, **Expand** (`auto_translate` off). Close / Continue from each demo returns here and re-applies run state. Rewards land in `Last100RunState`; Loot inventory shows conditioned items; Expand spends the bag; Incident tags and Raid bump attraction. Rotating presentation goals toast with a gold pulse. End screens play a scale+modulate reward sting plus floating `+mats` from `Last100RunState.last_mats_gained` / streak. Hit/miss flashes and suggested-action gold pulse live in `presentation_juice.gd`; Raid Hold shows pressure names and the ≥50 hold/breach gate. Button press scale is a micro-motion only. |

Shell scenes under `ui/`: `adaptive_hud_shell_compact.tscn`, `adaptive_hud_shell_comfortable.tscn`, `resource_row_compact.tscn`, `resource_row_labeled.tscn`, `time_controls_compact.tscn`, `time_controls_labeled.tscn`, `alert_strip.tscn`, `crew_builder_shell.tscn`, `bewohner_builder_panel.tscn`.

## Unbound

- Food, water, air, power, and gold labels in the shell scenes are `—` until a dictionary is applied.
- The alert strip message is `—` until `snapshot.alerts` (or `hud.strip.mini-alerts`) is applied. Severity themes exist for info, caution, and critical.
- Pause and 1x enable for the desktop sidecar **or** the local presentation clock (file/embedded reload + display tick). There is no 2x, 5x, store, trade, tower defense, or leaderboard screen.
- The status line starts as “kernel snapshot not connected”. After a file snapshot the presentation clock labels the tick. With the sidecar it labels an incomplete desktop demo.
- Overlay meshes stay empty and invisible until both a graph dictionary is applied and a layer toggle is turned on. Power/Water/Air toggles sit below the eight mini-game / Incident / Inventory / Expand buttons so they stay clickable.
- The crew shell's own default text is still creation points `—` and crew size `—` until the stub script copies the checked-in intro-flow dictionary. Add generalist and Add expert are presentation-only counters. Bewohner look / Seal roster save local `crewRoster` only until desktop Accept posts residents to the sidecar. Full 3D customizer, bunker sprites, and per-member kernel looks stay deferred. The shell is **not** instanced by the cutaway.
- Character-creator adoption: **skip** Grumoth (Godot 3.2 + uncleared art) and LordVasilescu (proprietary view-only). In-house Bewohner path only — `tools/character-creator-NOTE.md`.
- `scenes/intro.tscn` is a hand-animated cinematic hook (**The Sealing**), not the main scene. The cutaway does not instance it. The main menu scene file does not instance it either; `open_intro()` changes to that scene. Opening the intro scene calls `play_intro()` on Tween beats (no `VideoStreamPlayer`). Skip / Continue return to the main menu. Lore: `design/LORE.md`. Catalog: `design/CINEMATICS.md`.
- `scenes/attack_interstitial.tscn` is a presentation beat from the bunker **Attack** button. It is not instanced by the cutaway. **Hold the ridge** opens Raid Hold (presentation scoring). It does not call tower-defense rules as kernel authority.
- `scenes/victory.tscn` and `scenes/game_over.tscn` are presentation stubs from the bunker chrome, the attack interstitial, and Raid Hold. Continue opens the main menu. Retry opens the bunker. They do not record a kernel win or loss.
- `scenes/scavenge_sweep.tscn`, `scenes/pipe_patch.tscn`, `scenes/power_balance.tscn`, `scenes/ruin_crawl.tscn`, `scenes/cache_crack.tscn`, and `scenes/raid_hold.tscn` on **desktop with sidecar** post `minigame-reward` (`minigame.scavenge` / `minigame.pipe-patch` / `minigame.power-balance` / `minigame.ruin-crawl` / `minigame.cache-crack` / `minigame.raid`); `scenes/expand_bay.tscn` posts `expand-spend`; `scenes/event_decision.tscn` posts `event-choose` — all write the live kernel (`appliedToKernel` true) while presentation bags / bay lights still update locally. `scenes/loot_inventory.tscn` remains a presentation panel (`appliedToKernel` false). Loot / Expand may persist `user://last100_run_state.json`. The unbound TEMPORARY shells under `minigames/godot/` stay unbound.
- If `data/intro_flow_stub.json` or `data/slice_a_host_report.json` is missing, the labels stay on "JS bridge missing" and the shells keep their dashes. That is not a live host.

JavaScript projectors in `games/the-last-100/presentation/` and the harness field `hudSnapshot` are outside this folder. Godot does not import them.

## Cutaway presentation

Modular rooms in `scenes/rooms/` replace the old labeled stub boxes. Node ids match overlay anchors (`room.generator`, …). No floating `Label3D` PLACEHOLDER captions. `scripts/bunker_bay_state.gd` (from `presentation_root.gd` `_ready` / `apply_bay_progress`) darkens unbuilt expandable bays, applies a cold dim OmniLight wash, hides props, keeps steel `BayFixtures`, and adds a readable steel rim — matching `content/rooms.json` `startingPresent` and `design/PROGRESSION_ARC.md`. Starter OmniLights are warmer bulb; deck warm lights pulse lightly. Shell rock, corridor decks, cable tray, water pipe, and air duct remain CSG/mesh presentation geometry.

Materials under `materials/` (`concrete_dark`, `steel`, `rock_dark`, `crate_timber`, `warm_emissive`, `panel_console`, `industrial_tiles`, `factory_steel_loot`, `kaykit_crate`, `plant_grow` / accents) sample **CC0** albedos from `assets/bunker/textures/` or solid colors (unclear `rooms/tex_*.jpg` unhooked) with charcoal/steel contrast (no purple/neon). Storage and workshop floors use `industrial_tiles`; generator keeps concrete floor plus a thin `FloorDetail` tile pad. Overlay ghost meshes are `PowerGhost`, `WaterGhost`, `AirGhost` (hidden until toggled). Room endpoints for those lines are fixed presentation anchors at the room centers. Unknown ids are skipped. GUI capture may be unavailable; scene structure under `scenes/rooms/` + `bunker_cutaway.tscn` is the load path.

### Looted Kenney / KayKit props (2026-12-02)

Curated CC0 subsets under `assets/props/3d/{kaykit,kaykit-furniture,kenney-factory,quaternius-scifi}/` (do not delete), industrial albedos under `assets/bunker/textures/` + `assets/bunker/rooms/industrial/`, smoke/spark under `assets/effects/` (+ `effects/cs5475/` hit/gold subset), loot/HUD PNGs under `assets/ui/{loot-icons,hud-icons}/`. `scripts/bunker_props.gd` (deferred from bunker `_ready`; `bunker_loot_props.gd` is a shim) retints CSG props, runs `MESH_PLACEMENTS` for all ten rooms (meshes + stand-ins always), AmbientSpark at the generator, and AmbientVentHaze at ventilation; `presentation_root` re-applies bay progress after deferred props so unbuilt expandables stay prop-dark. Kenney bunker-fit extras wired: door variants, glass pipe runs, hopper-high, cog-e, floor pads, metal pipe shapes + spare buttons + leftover glass fittings in generator / workshop / ventilation / water (only `floor-large` / `machine-window-bar` / `machine-connection-hole` stay unused on disk). Storage/workshop floors and generator `FloorDetail` use `industrial_tiles.tres`. Reward juice prefers expanded `ui/loot-icons` then Kenney/cs5475 sparks via `presentation_juice.spawn_loot_burst`. Catalog: `assets/ASSET_INDEX.md`. Phone 2-col HUD unchanged. Still presentation-only (`appliedToKernel` false).

### Phone Expand / Inventory rail (2026-12-02 follow-up)

`scavenge_demo_launch.gd` packs eight bunker actions in two columns on Android / short landscape (`PHONE_TOP` 152, Goals to the right of the rail so the alert strip does not cover them). Inventory / Expand stay forced visible + tappable. Expand bay grows the panel and Continue/Close touch targets (height 64) on phone so mid-bottom calibrated taps land. Network Power/Water/Air toggles sit below the taller grid. Never use system BACK on device — use Close / Continue chrome.

UI frames and icons are listed in `assets/ASSET_INDEX.md`. They are art, not a running economy.

## Still open

Imported `.glb`/`.gltf` light up after the Godot editor writes import sidecars; until then CSG retints + MeshInstance stand-ins carry the look. The file bridge is still static. The desktop sidecar is the live host path; Android cannot use it. Node bridge smoke: `node scripts/smoke-last100-bridge.js` (no Godot required; optional headless load). JS kernel remains authority. Do not treat the APK or unbound shells as a finished vertical slice.
