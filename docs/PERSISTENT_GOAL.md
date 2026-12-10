# Persistentes Ziel — Craftera / The Last 100

> Angelegt: 2026-12-05. Dieses Dokument ist die verbindliche Arbeitsliste für
> wiederkehrende Runs. Es ersetzt keine Gate-Dokumente, sondern bündelt alle
> offenen Punkte aus [`SIMULATION_GOAL.md`](SIMULATION_GOAL.md),
> [`SIMULATION_STATUS.md`](SIMULATION_STATUS.md),
> [`DEVELOPMENT_PLAN.md`](DEVELOPMENT_PLAN.md),
> [`../games/the-last-100/RELEASE.md`](../games/the-last-100/RELEASE.md) und
> [`../games/the-last-100/godot/PRESENTATION_STATUS.md`](../games/the-last-100/godot/PRESENTATION_STATUS.md).

## Regeln

1. **Ein Punkt pro Run.** Der niedrigste offene, nicht blockierte Punkt wird
   bearbeitet. Kein Scope-Creep.
2. **Evidenz vor Status.** Ein Punkt wird nur auf `DONE` gesetzt, wenn ein
   reproduzierbarer Lauf, Test oder Screenshot vorliegt. Die Evidenz wird in
   der Tabelle unten verlinkt.
3. **Ehrliche Blocker.** Nicht bearbeitbare Punkte bleiben `BLOCKED` und
   nennen die fehlende Ressource (Gerät, SDK, Store-Zugang, Entscheidung).
4. **Docs mitziehen.** Jeder Punkt aktualisiert die betroffenen Statusdateien
   im selben Commit.
5. **Commit + Push.** Jeder abgeschlossene Punkt wird als eigener Commit auf
   `main` gepusht. Commit-Präfix: `PG-xx:`.
6. **Keine Fake-Implementierungen.** Kein Button ohne Backend, kein
   Test-Pass ohne echten Lauf, keine Release-Behauptung ohne Nachweis.

## Statuslegende

| Status | Bedeutung |
| --- | --- |
| `OPEN` | bearbeitbar, noch nicht begonnen |
| `WIP` | in Arbeit |
| `DONE` | implementiert und mit Evidenz verifiziert |
| `PARTIAL` | der lokal prüfbare Teil ist implementiert; ein externer Rest ist blockiert |
| `BLOCKED` | benötigt externe Ressource oder Entscheidung |
| `ONGOING` | dauerhafte Qualitätsarbeit ohne endgültigen Endpunkt |

## Aktueller Stand (2026-12-08)

| Status | Punkte |
| --- | --- |
| `DONE` | PG-01, PG-02, PG-04, PG-05, PG-06, PG-07, PG-08, PG-14, PG-15, PG-16, PG-17, PG-18, PG-19 |
| `ONGOING` | PG-03 (Zielpflege), PG-13 (kommerzieller Polish) |
| `BLOCKED` | PG-09 (Mobile-Kernel-Autorität), PG-10 (entsperrtes Android-Gerät), PG-11 (macOS/Xcode), PG-12 (Release-Signing/Store), PG-20 (IAP), PG-21 (globales Leaderboard), PG-22 (globale Score-Gleichheit) |

## Arbeitsliste

### A. Wahrheit und Reproduzierbarkeit

| ID | Punkt | Abnahme | Status | Evidenz |
| --- | --- | --- | --- | --- |
| PG-01 | Doku-Drift beseitigen: README, SIMULATION_STATUS, DEVELOPMENT_STATUS, CONTENT_STATUS, RELEASE und PRESENTATION_STATUS auf den gemessenen Stand bringen | Testzahlen, Daten, Kernel-/Host-Aussagen stimmen mit dem Repo überein; keine veralteten "nicht implementiert"-Aussagen | DONE | Commit `PG-01`; `node --test "tests/**/*.test.js"` |
| PG-02 | Nicht-hermetischen `ollamaFreeKey`-Test fixen | Test setzt/entfernt die Env-Variable selbst; voller Lauf 695/695 | DONE | Commit `PG-01`; Testlauf unten |
| PG-03 | Persistenz dieses Ziels: Checkliste, Evidenzlog und Fortschritt bei jedem Run aktualisieren | Datei existiert, ist verlinkt und wird gepflegt | ONGOING | diese Datei |

### B. SIM-10 — spielbarer vertikaler Slice

| ID | Punkt | Abnahme | Status | Evidenz |
| --- | --- | --- | --- | --- |
| PG-04 | Sidecar um echte Trade-, Refugee- und Defense-Kommandos erweitern und an den Live-Kernel binden | HTTP-Kommandos verändern Kernel-Stocks/Trust/Integrity; `appliedToKernel: true`; Tests | DONE | `host/sidecar/council.js`; `tests/theLast100CouncilSidecar.test.js` (4 Tests, 699/699 gesamt) |
| PG-05 | Save/Load im Sidecar: Snapshot speichern, neu laden, Tick/StateHash fortsetzen | Save-Datei + Reload-Test; gleicher StateHash bei gleicher Befehlsfolge | DONE | `save`/`load` in `host/sidecar/session.js`; Hash-Roundtrip im Council-Test |
| PG-06 | End-to-End-Gameflow-Smoke über den gesamten Sidecar-Loop (Baseline → Tageszyklus → Trade → Refugee/Saboteur → Sabotage → Raid → Repair → Save/Load → Continue) | Ein reproduzierbarer CLI-Lauf mit Assertions und JSON-Report | DONE | `host/smoke/gameflowSmoke.js`; `scripts/smoke-last100-loop.js`; `tests/theLast100GameflowSmoke.test.js` |
| PG-07 | Voller Editor-Playthrough-Smoke für die UGC-Plattform (Projekt → Szene → Entity/Component → Save → Package → Publish → Install → Test-as-Published mit Godot) | CLI-Smoke gegen die echten Server-/Plattform-APIs; exit 0 | DONE | `platform/smoke/editorPlaythrough.js`; `scripts/smoke-editor-playthrough.js`; `tests/editorPlaythroughSmoke.test.js` |
| PG-08 | Spielbare Godot-UI für Trade, Refugees, Defense und Save/Reload an die Sidecar-Kommandos binden | Szenen vorhanden; Desktop-Smoke belegt POSTs; Geräte-/Headless-Lauf | DONE | `scenes/council_panel.tscn`, `scripts/council_panel.gd`, `tools/council_smoke.gd`; `tests/theLast100CouncilUi.test.js` (Godot + Live-Sidecar) |
| PG-19 | Desktop-Vertical-Slice: Crew-Status, Job-Zuweisung/-Lock, Teach-Run und Godot-UI | Sidecar-Kommandos ändern Kernel-Komponenten/Proficiency; Godot-Smoke zeigt sie | DONE | `crew-status`/`job-assign`/`job-lock`/`job-unassign`/`teach-run` in `host/sidecar/session.js`; Council-Panel; `tests/theLast100CrewSidecar.test.js` (3 Tests); UI-Smoke |
| PG-09 | Kernel-Autorität in Godot/APK lösen (Godot spawnt Node nicht) | dokumentierte Entscheidung + funktionierender Pfad für Desktop **und** Mobile, ohne zweite Simulation | BLOCKED | Entscheidung in `docs/adr/ADR-SIM-002-godot-kernel-authority.md` (D-007): Bundled-JS-Host als Mobile-Pfad, GDScript-Port verworfen. Umsetzung braucht GDExtension/NDK + JS-Engine-Spike; Desktop-Sidecar bleibt Referenz |

### C. Mobile und Release

| ID | Punkt | Abnahme | Status | Evidenz |
| --- | --- | --- | --- | --- |
| PG-10 | Android-Gate: Layout, Performance und kompletter Slice-A-Lauf auf Gerät/Emulator | Screenshots + Messwerte + Crash-freier Lauf; dokumentierte Geräte-ID | BLOCKED | Redmi `2201117TY` (`1b456e9b`, Android 13): APK 68,090,012 Bytes signiert + installiert, aber gesperrter Start crasht (Vulkan/SIGSEGV) und Keyguard-PIN blockiert visuelle Verifikation. Emulatoren: `fictionforge-api35` (System-UI-ANR/schwarz) und `craftera-api35` 1280×720 (Vulkan-Present error 5; GL-Compatibility scheitert an `GL_MAX_FRAGMENT_UNIFORM_VECTORS=261`) → kein verwertbarer Flow-Capture. Details: `godot/DEVICE_TEST.md` |
| PG-11 | iOS-Gate vorbereiten und auf macOS/Xcode verifizieren | Export-Anleitung + verifizierter Build | BLOCKED | Export-Anleitung in `games/the-last-100/godot/docs/IOS_EXPORT.md`; macOS/Xcode/Apple-Team fehlen (Windows-Host) |
| PG-12 | Release-Signing, Store-Listing, Datenschutz, IAP | signierter Release-Build + Store-Checkliste | BLOCKED | Keystore/Store-Zugang/Produktentscheidung nötig |
| PG-13 | CC0-/Asset-Hygiene und visueller Polish gegen die freigegebenen Mockups | Review-Protokoll + Screenshot-Vergleich; keine temporären Assets im Export | ONGOING | `games/the-last-100/design/QUALITY_GATE.md`; Desktop-/Phone-Viewport-Captures; HUD-/Rail-/Toggle-Overlaps, 9-Button-Phone-Grid, Council-Panel-Fit, Crew-Strip-Position und translucent Status-Strips behoben; Realgerät/Performance bleibt PG-10; `assets/SHIP_EXCLUDE.md` |

### D. Post-Vertical-Slice-Produktgates

| ID | Punkt | Abnahme | Status | Evidenz |
| --- | --- | --- | --- | --- |
| PG-14 | SIM-13 lokal: 1x frei, 2x/5x-Entitlements, Persistenz/Restore, deterministische Speed-Äquivalenz | Entitlement-Modell + Tests, dass Speed nur Wanduhr, nicht Ergebnis ändert | DONE | `platform/entitlements/localEntitlements.js` persistiert Flags + Auswahl; Sidecar `speed-select`/`speed-restore`; `tests/theLast100LocalEntitlements.test.js` (3 Tests) + `tests/theLast100SpeedSidecar.test.js` (4 Tests); 1x vs. 5x gleicher `stateHash`; Council-UI zeigt 1x/2x/5x mit Locks (`desktop-flow/07-council-defense.png`) |
| PG-15 | SIM-14 lokal: Survival-Records + Replay-Validierung | lokale Records + Replay-Validierung; globaler Dienst separat | DONE | `platform/records/localSurvivalRecords.js`, `tests/theLast100Records.test.js` (4 Tests), Sidecar `record-run`/`records`/`verify-record`; jeder Record speichert einen Replay-Log, `verify-record` reproduziert den `stateHash` (auch nach Save/Load); Council-UI zeigt Bestwert + lokale Top-Liste (`desktop-flow/07-council-defense.png`) |
| PG-16 | SIM-15 lokal: Difficulty-Escalation über Zeit/Bunker-Stärke, Vorwarnung, Recovery | Langlauf-Simulation + Report über mehrere Seeds | DONE | `scripts/sim-difficulty-report.js` + `tests/theLast100DifficultyReport.test.js`: 365 Tage, 3 Profile, **20 deterministische Wachstumsseeds** mit Min/Median/Max, sanfte Bandwechsel, Damage-Recovery, Speed-Unabhängigkeit |
| PG-20 | SIM-13 Plattform-Rest: Store-Kauf/Restore für 2x/5x | echter IAP-/Restore-Pfad mit Entitlement-Prüfung | BLOCKED | benötigt Store-/Produktentscheidung, Keystore/Store-Zugang und Plattform-Billing; lokal existiert nur der Restore-Speicher |
| PG-21 | SIM-14 Plattform-Rest: verifiziertes globales Leaderboard | Backend, Auth, Anti-Cheat/Replay-Validierung, Privacy, versionierte Regeln | BLOCKED | bewusst nicht gebaut; kein Fake-Ranking. Lokale Records sind die Vorstufe. |
| PG-22 | SIM-15 Plattform-Rest: global vergleichbare Scores/Versionen | Ranking über Geräte/Versionen mit nachvollziehbarer Gleichheit | BLOCKED | hängt an PG-21 |

### E. Aufräumarbeiten

| ID | Punkt | Abnahme | Status | Evidenz |
| --- | --- | --- | --- | --- |
| PG-17 | `DEVELOPMENT_PLAN.md`/`SKIPPED_POINTS.md` an die Realität angleichen (Godot-Phase, Testzahlen) | keine widersprüchlichen Checkmarks mehr | DONE | Commit `PG-01` |
| PG-18 | Tote/veraltete Aussagen in `games/the-last-100/` Statusdateien entfernen (z. B. "Kernel lädt Content nicht") | Statusdateien beschreiben den aktuellen Host | DONE | Commit `PG-01` |

## Arbeitsreihenfolge

1. **PG-04 → PG-05 → PG-06** (Kern des vertikalen Slice, alles headless testbar)
2. **PG-07** (UGC-Plattform-Regression, unabhängig)
3. **PG-08** (Godot-UI-Anbindung; setzt PG-04/05 voraus)
4. **PG-09** (Architekturentscheidung; blockiert Mobile-Autorität)
5. **PG-10** (Android, sobald Gerät verfügbar)
6. **PG-14 → PG-16** (Produktgates, nach dem ersten vertikalen Slice)
7. **PG-11/12/13** parallel, sobald externe Ressourcen vorliegen

## Evidenzlog

| Datum | Punkt | Ergebnis | Nachweis |
| --- | --- | --- | --- |
| 2026-12-05 | PG-01, PG-02, PG-17, PG-18 | Doku synchronisiert; Testsuite hermetisch; Godot-Präsenz und Android-SDK/Device korrigiert | `node --test "tests/**/*.test.js"` → 695 Tests, 695 pass, 0 fail, `duration_ms` 12852.0809 |
| 2026-12-05 | PG-04, PG-05 | Trade/Refugee/Sabotage/Defense an den Live-Kernel gebunden; Save/Load mit Hash-Prüfung | `node --test tests/theLast100CouncilSidecar.test.js` → 4 pass; voller Lauf → 699 Tests, 699 pass, 0 fail, `duration_ms` 19481.4865 |
| 2026-12-05 | PG-06, PG-07 | Voller Sidecar-Gameflow und voller Editor-Playthrough als reproduzierbare Smokes | `node scripts/smoke-last100-loop.js` → ok; `node scripts/smoke-editor-playthrough.js` → ok, Godot exit 0; voller Lauf → 701 Tests, 701 pass, 0 fail, `duration_ms` 29731.1153 |
| 2026-12-05 | PG-08 | Godot-Council-Panel an Live-Sidecar gebunden; Trade, Refugee, Defense, Save im echten Godot-Headless-Smoke geprüft | `tests/theLast100CouncilUi.test.js` → `COUNCIL_SMOKE_OK`; voller Lauf → 702 Tests, 702 pass, 0 fail, `duration_ms` 51781.0353 |
| 2026-12-05 | PG-10 (Teil) | Android-APK gebaut und installiert; Gerät gesperrt, Start im Sperrzustand crasht | `android-deploy.ps1` → APK 68,090,012 Bytes, `adb install` Success; `DEVICE_TEST.md`; visuelle Verifikation blockiert |
| 2026-12-05 | PG-09 (Entscheidung) | Mobile-Autorität entschieden: ein Kernel, Bundled-JS-Host als Spike, kein GDScript-Port | `docs/adr/ADR-SIM-002-godot-kernel-authority.md`, `DECISIONS.md` D-007 |
| 2026-12-05 | PG-14, PG-15, PG-16 | Speed-Entitlements, lokale Records und 365-Tage-Difficulty-Report | `node --test tests/theLast100SpeedSidecar.test.js tests/theLast100Records.test.js tests/theLast100DifficultyReport.test.js` → 8 pass; voller Lauf → 710 Tests, 710 pass, 0 fail, `duration_ms` 52467.1365 |
| 2026-12-05 | PG-15 (Replay) | Lokale Records speichern Seed + Command-Batches; `verify-record` replayt und vergleicht den `stateHash`, inkl. Save/Load | `tests/theLast100Records.test.js` → 4 pass; Tamper-Test → `verified:false`; Replay-Pfad unter `records/replays/run-N.json`; voller Lauf → 714 Tests, 714 pass, 0 fail, `duration_ms` 49248.3376 |
| 2026-12-05 | PG-16 (Multi-Seed) | 365-Tage-Report über 20 deterministische Bunker-Wachstumskurven; Min/Median/Max + Recovery pro Profil | `node scripts/sim-difficulty-report.js` → `ok:true`, alle `multiSeed*`-Checks true; `tests/theLast100DifficultyReport.test.js` grün |
| 2026-12-05 | PG-14 (Local Restore) | Entitlements werden lokal persistiert und über Sessions/Save-Load wiederhergestellt; Store-IAP bleibt offen | `tests/theLast100LocalEntitlements.test.js` → 3 pass; `speed-restore` liest `entitlements.json`; voller Lauf → 717 Tests, 717 pass, 0 fail, `duration_ms` 46382.5113 |
| 2026-12-05 | PG-15 (Local Top List) | Council-UI zeigt lokale Top-Records (seed, days, hash prefix) neben dem Bestwert; kein globales Ranking | `desktop-flow/07-council-defense.png`; `tests/theLast100Records.test.js` prüft `records.top` |
| 2026-12-05 | PG-13 (Status-Strips/Crew) | Crew-Strip auf 960×540 und Desktop nach rechts verschoben; Goals/Gear + Bridge/Advance auf translucent Status-Strips | `phone-flow/03-bunker.png`, `desktop-flow/03-bunker.png`; `bunker_inhabitants.gd`, `host_report_stub.gd`, `scavenge_demo_launch.gd` |
| 2026-12-05 | Lokaler Abschluss | Alle lokal prüfbaren Punkte sind umgesetzt; nur externe Plattform-/Geräte-/Store-Gates bleiben blockiert | `node --test "tests/**/*.test.js"` → 717 Tests, 717 pass, 0 fail; `BUTTON_FLOW_OK`; `FLOW_CAPTURE_OK`; `git status` clean |
| 2026-12-05 | PG-19 | Jobs/Teaching live im Sidecar und im Godot-Council-Panel | `tests/theLast100CrewSidecar.test.js` → 3 pass; UI-Smoke mit `job=job.operate-generator`, `teach=1`; voller Lauf → 713 Tests, 713 pass, 0 fail, `duration_ms` 54763.6061 |
| 2026-12-05 | PG-13, PG-11 (Doku) | Kommerzielles Quality-Gate-Protokoll und iOS-Exportanleitung angelegt | `games/the-last-100/design/QUALITY_GATE.md`, `games/the-last-100/godot/docs/IOS_EXPORT.md` |
| 2026-12-05 | PG-10 (Emulator) | Zwei Emulator-Flows getestet: Vulkan/SwiftShader present error 5, GL-Compatibility Uniform-Limit 261; beide ohne nutzbaren Flow | `godot/DEVICE_TEST.md`; `emulator-5558` 1280×720; x86_64-APK 96,799,025 Bytes; keine Game-Screenshots |
| 2026-12-05 | PG-13 (Desktop-Visual) | Echte Godot-Viewport-Captures für Menu→Crew→Bunker→Council inkl. Live-Trade, Trade-Ergebnis und Defense/Speed/Records; HUD-/Rail-/Toggle-Overlaps behoben | `godot/tools/capture_flow.gd` → `FLOW_CAPTURE_OK`; 7 PNGs in `godot/device-captures/desktop-flow/`; `tools/council_smoke.gd` weiter grün |
| 2026-12-05 | PG-13 (Button-Flow) | Echter Button-Flow: Main-Menu Next → Crew Next → Bunker Council → Request offer, inkl. Transitionen | `godot/tools/capture_button_flow.gd` → `BUTTON_FLOW_OK`; 4 PNGs in `godot/device-captures/button-flow/` |
| 2026-12-05 | PG-13/PG-10 (Phone-Layout) | 960×540-Viewport: 9-Button-Grid bleibt zweispaltig, Council-Panel scrollt statt zu clippen | `godot/device-captures/phone-flow/` (5 PNGs + README); `scavenge_demo_launch.gd` + `council_panel.gd` + `network_overlay.gd`; echte Geräte-Performance bleibt blockiert |
| 2026-12-06 | Winterpaw-Integration + Desktop-Upgrade-Parität + Ladeoptimierung | `handoff/winterpaw-bunker-20261205` (`7fecc82`) gemergt (`5dee845`); alle 11 Räume × 3 Stufen im Desktop-Sidecar (`roomUpgrades.js`, `upgrade-room`) & Godot `Expand`/`SupportUpgradeVisuals` (`936c9e1`); Erstaufbau-Optimierung (inkrementelle Props, gestaffelte Scene-Transition, 219 CSGs → `MeshInstance3D`, Lazy-Loading der 6 Desktop-Dialoge + `event_decision.gd`, Council-UI-Abgleich, 128×128 Rock-Noise) | `node --test "tests/**/*.test.js"` → **905 pass / 0 fail**; Live-Godot-Smokes (`test_desktop_room_upgrades_live`, `test_classroom_expand --host`, `theLast100CouncilUi`, `test_bunker_rock_bays`, `test_room_backdrops` OpenGL3, `test_water_filter_depth`/`route_render` OpenGL3) alle grün |
| 2026-12-08 | PG-03 (Zielpflege, macOS-Setup) | Repo frisch geklont (`main` @ `3b40bae`, 11773 Dateien); Verlinkung geprüft (12 Treffer in 9 Dateien); System-Node v16.13.1 kann `npm test` nicht (`bad option: --test`, braucht ≥18) → Brew-Node v26.14.0 + npm 11.21.3; Vollsuite auf macOS gemessen; PG-09-Spike JS-Teil grün, nativ weiter blockiert | `PATH=/opt/homebrew/bin:$PATH npm test` → 910 tests, 902 pass, 7 fail, 1 skipped (`duration_ms` 11845.5, EXIT 1); alle 7 Fails = `spawn godot ENOENT` (editorPlaythrough, launch, play, runtimeSession start/restart/pause, testAsPublished); `which godot` leer; `tests/godotJsHostContract.test.js` → 7/7 grün; `xcodebuild` → requires Xcode (nur CLT) |
| 2026-12-08 | PG-03 (Schwarm: PG-09/PG-11 verifiziert) | PG-09: Spike-Scaffold `simulation/hosts/godot/` vorhanden (hostContract, bundleKernel, gdextension/QuickJS-NG, CI), keine Build-Artefakte; nativ blockiert (`cmake/godot/adb` fehlen, NDK leer). PG-11: macOS 27.3/arm64 erstmals echt, aber kein Xcode (`xcode-select -p` → CLT, kein `/Applications/Xcode*.app`, `xcrun iphoneos` → cannot be located), kein Godot, keine iOS-Templates, `export_presets.cfg` nur Android + Windows Desktop, Adapter nur `.exe`/USERPROFILE-Pfade | `xcode-select -p`, `xcrun --sdk iphoneos` (Exit 1), `grep preset export_presets.cfg` (nur 0/Android, 1/Windows), `grep USERPROFILE runtimeSession.js` (win64-.exe) |
| 2026-12-08 | PG-10 (Teil: Nothing Phone per Wifi-ADB) | `adb pair 192.168.1.131:39909` (Code) → `Successfully paired`; `adb devices -l` → `...model:A059P device`; `getprop` → Nothing/A059P/Android 17; Toolchain: adb 37.0.3, cmake 4.5.1, Godot 4.7.1 + Templates 4.7.1.stable (35 Dateien), JDK 17, SDK android-34/build-tools 34.0.0 | `adb pair/connect`, `getprop`, `Godot --version` |
| 2026-12-08 | PG-10 (Teil: Debug-APK macOS-Build + Install + Launch) | Headless-Export `Android` → `build/android/the-last-100-debug.apk` 164M signiert (`Signiere Debug-APK … Signed`, `[ DONE ] export`); alte Fremdsignatur deinstalliert (`INSTALL_FAILED_UPDATE_INCOMPATIBLE` → `adb uninstall` Success); `adb install` OK (6302 ms, v0.1.0-slice-a, vc2); Launch via MONKEY → PID 19515, `mFocusedApp=GodotAppLauncher`, nach 13 s gleiche PID (kein Crash-Restart); Screenshot `device-captures/phone-nothing-a059p/01-launch.png` (3,3M); logcat ohne App-FATAL (nur alte init-SIGABRT vom 01-01/12-05) | `Godot --headless --export-debug`, `adb install/uninstall`, `pidof` (2× gleiche PID), `screencap`-PNG, `logcat -d`-Grep |
| 2026-12-08 | PG-11 (Teil: iOS-Preset angelegt, Xcode/Templates offen) | `export_presets.cfg` um `[preset.2]` iOS ergänzt (Bundle-ID `com.craftera.thelast100`, `export_project_only=true` → `build/ios/the-last-100.xcodeproj`, Filter wie Android/Windows); Godot-Headless-Parse OK (EXIT 0, nur Import-Cache-Warnungen); Templates-Download läuft (`/tmp/godot-templates.tpz` 795M, Ziel `export_templates/4.7.1.stable/` noch leer); Xcode fehlt weiter (App-Store-Login nötig, `brew install xcodes` vorgeschlagen) | `grep preset export_presets.cfg` (0/Android, 1/Windows, 2/iOS), `Godot --headless --quit-after 2` EXIT 0 |
| 2026-12-08 | PG-10 (Teil: Slice-A-Flow auf A059P) | Menü → Crew → Leader Ash → Bunker-Day-1 live auf Gerät (1 PID 19515, kein Restart): `adb input tap`-Sweep traf `Start · Choose crew`; Dropdown brauchte exakte Zeile (Ash y≈200, Hinweis: lesbare Schrift = hohe Zeilen); Header `Ash · scavenge · +2 food, −2 power`, `Enter bunker` aktiv; Bunker mit Food 18/Water 16/Air 0/Power 70/Gold 60, Ventilations-Warnbanner, Crew 1–2/4, Buttons Incident/Ruin Crawl/Expand/Inventory/More actions/Network, `Offline · Day 1`; 4 PNGs `phone-nothing-a059p/01..04`; Templates nachträglich verifiziert (35 Dateien, 4.7.1.stable) | `adb input tap` + `screencap` (6 Screens gelesen), `pidof` (1× PID), 4 PNGs im Repo, `ls export_templates` (35 Dateien) |

| 2026-12-08 | PG-10 (Teil: Bunker-Interaktionen A059P) | More actions → Sleep bay (4× Free, 0/4 beds) + Ventilation (Air 0/Power 70, +8/−3, Wear 18) → Ash als Operator (`Ready for the next shift`); `Next day` → Day 2 (Food 14/Water 12/Air 0→4/Power 65, Warnbanner weg, Ash=`Air`, Vent 82%); Ruin Crawl Site 1→2 (`Field clinic searched · +15`, 15 pts) → `Return to bunker` (Day 2 intakt); durchgehend PID 19515, logcat ohne App-FATAL; 9 PNGs `phone-nothing-a059p/01..09` | `adb input tap` + `screencap` (10 Screens gelesen), `pidof`, `logcat -d`-Grep |

| 2026-12-08 | PG-10 (Teil: Performanz + Save-Persistenz A059P) | Cold-Start `am start -W` 3×: TotalTime 499/498/548 ms (frische PIDs 24415/24510/24589); Menü nach Restart mit `DAY 2` + `Continue bunker` + `Edit crew` (Save überlebt Prozess-Tod); Continue lädt Day-2-Bunker (14/12/4/65, Ash=Air, Vent 82%); PSS ~378 MB / RSS ~505 MB; Display-Override 45 Hz für App (Panel bis 120 Hz); 11 PNGs `phone-nothing-a059p/01..11` | `am force-stop` + `am start -W` (3 Runs), `dumpsys meminfo/display`, `screencap` (2 Screens), `pidof` |

| 2026-12-08 | PG-09 (Teil: nativer arm64-v8a-Spike gebaut) | NDK 29.0.14206865 per sdkmanager; Configure nach CI-Rezept EXIT 0 (android.toolchain.cmake, ABI arm64-v8a, Platform 24, template_release, FetchContent godot-cpp 4.5 + quickjs-ng v0.18.0); Build `craftera_quickjs` EXIT 0 → `libcraftera_quickjs.android.template_release.arm64.so` 1,5M, `ELF 64-bit ARM aarch64`, Export-Symbol `craftera_quickjs_library_init` (passt zu `.gdextension`-Manifest); Bundle-Determinismus 218K/SHA `4f58bf6e…`; offen: On-Device-Offline-Parität (Seed→stateHash, Save/Load, Offline-APK) | `sdkmanager --list`, `cmake --build` (`BUILD_EXIT:0`), `file` (ELF aarch64), `nm -D` (T-Eintrag), Build-Log `/tmp/pg09-build-arm64.log` |

| 2026-12-09 | PG-03 (Fokus Engine, Game-Revert) | Vorgabe: kein Phone nötig, Game irrelevant → Temp-Edits revertiert (`project.godot` zurück auf `main_menu`, Preset-Pfad zurück auf `the-last-100-debug.apk`), Paritäts-Dateien aus Spielprojekt entfernt (`bin/`, `.gdextension`-Kopie, `pg09_parity.*`); Engine-Kern isoliert gemessen | `git checkout -- project.godot export_presets.cfg`, `git status` clean bis auf Godot-`.uid`-Cache; `node --test` Kernel+Contract+HostContract → **92/92 pass, 0 fail** (`duration_ms` 856) |
| 2026-12-09 | PG-09 (macOS QuickJS-vs-Node-Parität, ohne Game/Phone) | macOS Universal Release- und Debug-GDExtensions gebaut; isolierte Godot-4.7.1-headless-Probe lädt QuickJS-NG und dasselbe deterministische Bundle wie Node. `create(seed=7)`, `advance(3)`, `stateHash` sowie Save/Load-Roundtrip stimmen überein. Mobile-On-Device-Parität bleibt offen; PG-09 insgesamt weiterhin BLOCKED bis Desktop+Mobile-Pfad vollständig abgedeckt sind. | `cmake --build` → `BUILD_EXIT:0`; Universal Mach-O (`arm64` + `x86_64`); `/Applications/Godot.app/Contents/MacOS/Godot --headless --path build/pg09-parity-probe --quit-after 120` → `PG09 PARITY: PASS h0=ce18fe761e26bc9c887be534ef5430e8edbc6ad2af4b0b147ef383f87cb320b3 h1=3ad3c08b48b0f58f009b15624d53391406e171e7fcba4c7205e6e74b7e39ab16 saveLen=876`, exit 0; Reload hash equals h1 |

## Bekannte Gate-Widersprüche (vor PG-01)

- `README.md` nannte 366 Tests; gemessen waren 694.
- `SIMULATION_STATUS.md` war auf 2026-12-02 / 634 Tests stehen geblieben.
- `CONTENT_STATUS.md` behauptete, der Kernel lade den Content nicht (SIM-08).
- `DEVELOPMENT_PLAN.md` markierte die Godot-Phase als erledigt, obwohl
  maschinenabhängige Punkte übersprungen waren.
- `RELEASE.md` listete nur drei Minigames, obwohl sechs plus Expand/Incident/
  Raid angebunden sind.
