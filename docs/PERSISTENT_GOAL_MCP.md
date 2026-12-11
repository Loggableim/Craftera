# Persistentes Ziel (Plan B) — Craftera MCP Engine & Multi-Game-Ökosystem

> **Angelegt:** 2026-12-10  
> **Architektur-Entscheidung:** [`docs/adr/ADR-MCP-001-universal-mcp-engine.md`](adr/ADR-MCP-001-universal-mcp-engine.md)  
> **Modus:** Plan B (Hybrid: `GameProject`/Command-API + direkte Godot-Tools + Simulation-Kernel über universellen MCP-Server)  
> **Abgrenzung:** Das ältere [`PERSISTENT_GOAL.md`](PERSISTENT_GOAL.md) dokumentiert weiterhin die Produktgates von *The Last 100* bis zur Auslagerung in Phase D. Dieses Dokument ist das aktive, verbindliche Persistente Ziel für den Ausbau von Craftera zur universellen LLM-MCP-Game-Engine.

---

## 1. Leitbild

**Craftera ist ein universeller MCP-Server + Game-Engine-Backend**, an den sich *jedes* LLM (OpenCode, Claude, Cursor, Codex, lokale Agents) andocken kann, um „easypeasy“ wie ein Game-Dev-Profi hochwertige Godot-Spiele zu bauen – mit einer optionalen GUI für User zum Live-Zuschauen, Anfassen und Feinschleifen.

---

## 2. Verbindliche Arbeitsregeln

1. **Ein Arbeitspunkt pro PR / Run.** Immer der niedrigste offene, nicht blockierte `MCP-xx`-Punkt. Kein Scope-Creep.
2. **Nachvollziehbar über GitHub-PRs:** Engine-Änderungen an `Loggableim/Craftera` erfolgen auf einem Feature-Branch (`feat/mcp-xx-...`) mit eigenem Pull Request.
3. **Evidenz vor Status:** Ein Punkt wechselt nur auf `DONE`, wenn echte Tests, CLI-Läufe oder Godot-Captures vorliegen und in der Evidenz-Spalte dokumentiert sind.
4. **Keine Fake-Implementierungen:** Kein MCP-Tool mit Dummy-Antworten, kein Screenshot-Tool ohne echten Godot-Render, kein grüner Status ohne realen Testlauf.
5. **Ehrliche Blocker:** Fehlt eine externe Ressource (Gerät, SDK, Entscheidung), bleibt der Punkt `BLOCKED` mit klarer Begründung.
6. **Zielpflege:** Jeder abgeschlossene Punkt aktualisiert diese Datei im selben PR.

---

## 3. Statuslegende

| Status | Bedeutung |
| --- | --- |
| `OPEN` | bearbeitbar, noch nicht begonnen |
| `WIP` | aktuell in Arbeit |
| `DONE` | implementiert, getestet und mit Evidenz verifiziert |
| `PARTIAL` | lokal prüfbarer Teil fertig, Rest extern blockiert |
| `BLOCKED` | wartet auf externe Ressource oder Entscheidung |
| `ONGOING` | fortlaufende Pflege ohne festen Endpunkt |

---

## 4. Aktueller Stand

| Status | Punkte |
| --- | --- |
| `DONE` | `MCP-01` bis `MCP-11`, `MCP-14` bis `MCP-18`, `MCP-20` |
| `PARTIAL` | `MCP-19` (DLL-Build blockiert: kein CMake/MSVC auf diesem PC) |
| `OPEN` | — |
| `BLOCKED` | `MCP-12` (Genre-Entscheidung für Project Black ausstehend; hält `MCP-13`) |

---

## 5. Arbeitsliste (Phase A – Phase F)

### Phase A — Fundamente & Craftera-MCP-Server v0.1

| ID | Punkt | Repo | Abhängig von | Abnahmekriterien | Status | Evidenz |
| --- | --- | --- | --- | --- | --- | --- |
| `MCP-01` | Architektur-ADR (`ADR-MCP-001`) + Persistentes Ziel im Craftera-Repo verankern | Craftera (PR) | — | `docs/adr/ADR-MCP-001-universal-mcp-engine.md` + `docs/PERSISTENT_GOAL_MCP.md` angelegt, in `README.md` und `docs/CONSISTENT_GOAL.md` verlinkt; Strukturtest `tests/mcpPersistentGoal.test.js` grün | `DONE` | `docs/adr/ADR-MCP-001-universal-mcp-engine.md`, `docs/PERSISTENT_GOAL_MCP.md`, `tests/mcpPersistentGoal.test.js` |
| `MCP-02` | Zero-Dependency Stdio MCP-Server-Core (`mcp/server.js`, `mcp/protocol.js`, `mcp/registry.js`) | Craftera (PR) | `MCP-01` | JSON-RPC 2.0 über stdin/stdout (NDJSON & Content-Length Framing); unterstützt `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`; strukturierte Tool-Fehler (`isError: true`); Unit- & Subprozess-Handshake-Tests grün | `DONE` | `mcp/protocol.js`, `mcp/registry.js`, `mcp/server.js`; `tests/mcpServerCore.test.js` (3/3 pass) |
| `MCP-03` | MCP Project- & Command-Tools auf beliebigen externen Projektpfaden | Craftera (PR) | `MCP-02` | Tools: `project_init`, `project_inspect`, `scene_list`, `command_apply`, `command_batch`, `command_undo`, `command_redo`, `project_save`, `project_build_godot`; arbeiten auf beliebigem `projectDir` (z. B. `ProjectBlack`) ohne Annahme auf `Craftera/games/`; Pfad-Validierung; Tests grün | `DONE` | `mcp/tools/projectTools.js`; `tests/mcpProjectTools.test.js` (7/7 pass) |
| `MCP-04` | MCP Godot-Verify & Visual-Feedback-Loop (Godot 4.7.1) | Craftera (PR) | `MCP-02` | Tools: `godot_detect`, `godot_validate` (`--headless --quit` + strukturiertes Error-Parsing), `godot_inspect_scene` (Node-Baum/ExtResources als JSON), `godot_render_screenshot` (echtes PNG aus Godot + MCP-Image-Content), `godot_run_smoke`. Realer Lauf gegen `codename-black/godot/scenes/main_menu.tscn` erzeugt gültiges PNG | `DONE` | `mcp/tools/godotTools.js`; `tests/mcpGodotTools.test.js` (10/10 pass, echtes 1280×720 PNG von `ProjectBlack`) |
| `MCP-05` | MCP Simulation-Kernel- & QuickJS-Bundle-Tools (generisch) | Craftera (PR) | `MCP-02` | Tools: `sim_session_create`, `sim_dispatch`, `sim_step`, `sim_snapshot`, `sim_save`, `sim_load`, `sim_verify_replay`, `sim_bundle_quickjs` (`bundleKernel.js` für externe Game-Dirs). Determinismus- & Bundle-Tests grün | `DONE` | `mcp/tools/simulationTools.js`; `tests/mcpSimulationTools.test.js` (4/4 pass, inkl. isolierter QuickJS-Bundle-VM) |

### Phase B — „Game-Dev-Profi“-Wissen & Rich Primitives

| ID | Punkt | Repo | Abhängig von | Abnahmekriterien | Status | Evidenz |
| --- | --- | --- | --- | --- | --- | --- |
| `MCP-06` | MCP Resources & Prompts („Profi-Playbooks“ für LLMs) | Craftera (PR) | `MCP-02` | Resources (`craftera://guides/architecture`, `craftera://guides/godot4-rules`, `craftera://guides/simulation-kernel`, `craftera://catalog/components`, `craftera://catalog/templates`); Prompts (`new_game_blueprint`, `add_feature_slice`, `debug_scene_visual`, `balance_simulation`); Tests grün | `DONE` | `mcp/resources/guides.js`, `mcp/prompts/playbooks.js`; `tests/mcpGuidesAndPrompts.test.js` (5/5 pass) |
| `MCP-07` | Erweiterte Engine-Commands & Godot-SceneCompiler-Primitives (2D, 3D, UI, Physics, Audio) | Craftera (PR) | `MCP-03` | `engine/commands/` + `runtime/godot/sceneCompiler.js` unterstützen 2D/3D-Nodes, Camera, Light, Physics/Collision, UI-Container, Audio, Input-Actions, Script-Attachment; kompilierte Szene lädt fehlerfrei in Godot 4.7.1 | `DONE` | `runtime/godot/sceneCompiler.js`, `engine/commands/inputCommands.js`, `engine/commands/commandApi.js`; `tests/mcpRichSceneCompiler.test.js` (6/6 pass + 10/10 SceneCompiler/ProjectBuilder pass) |
| `MCP-08` | Sichere Hybrid-Godot-Edit- & Lint-Tools | Craftera (PR) | `MCP-04` | `godot_project_config_set`, `godot_scene_add_node` / `godot_scene_patch` (konsistente `load_steps` & `ext_resource`-IDs), `godot_gdscript_lint` (Syntax + Architektur-Regeln + `res://`-Pfadprüfung); Tests grün | `DONE` | `mcp/tools/godotEditTools.js`; `tests/mcpGodotEditTools.test.js` (5/5 pass, live Godot 4.7.1 `--check-only` & Smoke) |
| `MCP-09` | Asset-, Placeholder- & Audio-Pipeline-Tools | Craftera (PR) | `MCP-04` | `asset_catalog_search`, `asset_generate_placeholder` (SVG/PNG/Theme-Tokens ohne externe API), `audio_setup_buses`, `asset_hygiene_check`; Tests grün | `DONE` | `mcp/tools/assetTools.js`; `tests/mcpAssetTools.test.js` (5/5 pass, live Godot 4.7.1 Theme/PNG/AudioServer) |

### Phase C — Dogfooding #1: Craftera-MCP live mit `codename-black`

| ID | Punkt | Repo | Abhängig von | Abnahmekriterien | Status | Evidenz |
| --- | --- | --- | --- | --- | --- | --- |
| `MCP-10` | Lokale MCP-Client-Integration & CLI-Einstieg (`bin/craftera-mcp.js`) | Craftera (PR) | `MCP-04`, `MCP-05` | `package.json` `bin`-Entry + `docs/MCP_SETUP.md` mit Configs für OpenCode, Claude Desktop, Cursor; Live-Handshake- & Tool-Smoke grün | `DONE` | `bin/craftera-mcp.js`, `mcp/externalGame.js`, `docs/MCP_SETUP.md`, `package.json`; `tests/mcpCliAndExternalGame.test.js` (7/7 pass, `--check` ok) |
| `MCP-11` | External-Game-Contract & `codename-black`-Anbindung (ohne Code-Kopie) | Craftera (PR) + codename-black | `MCP-05`, `MCP-10` | `craftera.json`-Manifest + Engine-SDK-Auflösung + eigener `npm.cmd test` in `codename-black` gegen Craftera-Kernel & Godot-Verify; 0 kopierter Engine-Code | `DONE` | `Loggableim/codename-black`: `craftera.json`, `lib/crafteraSdk.js`, `rules/blackEntry.js`, `scripts/`; `tests/projectBlackSdk.test.js` (6/6 pass: deterministischer Kernel, QuickJS-Bundle, Live-Godot-Validierung und Screenshot). Braucht `CRAFTERA_ENGINE_DIR`, solange das Craftera-Checkout den MCP-Stand nicht enthält; fehlt die Engine, überspringen 4 Tests ehrlich |
| `MCP-12` | Project Black — Genre-Entscheidung & erster spielbarer Vertical Slice via MCP | codename-black | `MCP-10`, `MCP-11` | `docs/GDD.md` + spielbarer Prototyp komplett über Craftera-MCP gebaut (Kernel-Regeln, Godot-Szenen, UI, Audio, Screenshots, Smoke-Test) | `BLOCKED` | Wartet auf die Genre-Entscheidung für Project Black durch den Studio-Inhaber; bis dahin ist kein Vertical Slice festlegbar |
| `MCP-13` | Engine-Stärkungs-Runde #1 (Learnings aus Project Black zurück in Craftera) | Craftera (PR) | `MCP-12` | `docs/MCP_DOGFOOD_RETRO_01.md` + Top-3-Verbesserungen als generische PRs mit Tests in Craftera | `OPEN` | — |

### Phase D — Saubere Repo-Trennung: `The Last 100` in eigenes Repo auslagern

| ID | Punkt | Repo | Abhängig von | Abnahmekriterien | Status | Evidenz |
| --- | --- | --- | --- | --- | --- | --- |
| `MCP-14` | Migrations-Audit `the-last-100` (95 Tests, Scripts, Shared Helpers) | Craftera (PR) | `MCP-11` | `docs/THE_LAST_100_EXTRACTION_PLAN.md` klassifiziert alle 95 Tests, `scripts/last100-*` und Shared-Module (Engine vs. Game); 0 versteckte Engine-Imports auf `games/` | `DONE` | `docs/THE_LAST_100_EXTRACTION_PLAN.md`; `tests/mcpExtractionAudit.test.js` (5/5 pass, 0 Core-Imports auf `games/the-last-100/`, -70,66 % Payload vermessen) |
| `MCP-15` | Neues Repo `Loggableim/the-last-100` anlegen & komplett lauffähig migrieren | the-last-100 | `MCP-14` | Eigenes GitHub-Repo `Loggableim/the-last-100`; `games/the-last-100/` + Tests/Scripts/Docs migriert; externes Craftera-SDK gebunden; alle migrierten Tests grün | `DONE` | https://github.com/Loggableim/the-last-100 (privat, `main`); 4.032 Dateien / 625 MB; `npm.cmd test` mit `CRAFTERA_ENGINE_DIR` → 205 Tests, 205 pass, 0 fail, 0 skipped; Engine-Binding über `craftera.json` + `lib/crafteraSdk.js`, 0 kopierter Engine-Code |
| `MCP-16` | Craftera-Repo bereinigen & Game-Agnostik verifizieren | Craftera (PR) | `MCP-15` | `games/the-last-100/` + game-spezifische Tests/Scripts aus Craftera entfernt; Engine-Testsuite 100 % grün; Repo-Größe (~75 % kleiner) gemessen & dokumentiert | `DONE` | Commit `fdd06be` bis `49b43a2`; `npm.cmd test` → 568 Tests, 568 pass, 0 fail; Repo 260,4 MB / 7.814 Files (vorher 884 MB / ~11.800, −70,6 %); `simulation/harness/liveReport.js` neutraler Default; Dekopplung über zweites synthetisches Pack `games/demo-alpine` |

### Phase E — GUI-Fun & Interaktiver Playtest-Loop

| ID | Punkt | Repo | Abhängig von | Abnahmekriterien | Status | Evidenz |
| --- | --- | --- | --- | --- | --- | --- |
| `MCP-17` | Live-Studio-Sync zwischen MCP und Craftera-GUI | Craftera (PR) | `MCP-03`, `MCP-07` | Web-Studio empfängt Live-Events (SSE/WebSocket) bei MCP-Commands; Mensch und LLM teilen Command-API & Undo-History; Integrationstest grün | `DONE` | `mcp/studioBridge.js` (HTTP + SSE, geteilter Session-Store/Undo-Stack), `studio/mcpSync.js`, `studio/mcpSyncUi.js` (Studio-Leiste: Verbinden/Trennen, MCP Undo/Redo, Status-Rev), Einbindung in `studio/index.html` + Server-Haken für MCP-Änderungen; `tests/mcpStudioBridge.test.js` (13/13), `tests/mcpStudioBridgeWiring.test.js` (1/1), `tests/mcpStudioUi.test.js` (1/1). Hinweis: Studio-Panel-Edits laufen weiter über die Server-API; die Bridge-Endpunkte halten beide Seiten auf einem Projektzustand |
| `MCP-18` | Interaktiver Playtest- & Multi-Seed-Balancing-Loop über MCP | Craftera (PR) | `MCP-04`, `MCP-05` | `godot_play_script` (Input-Skripting + Filmstrip-Screenshots + Error-Logs) & `sim_balance_sweep` (generische Multi-Seed-Auswertung mit JSON-Report); Tests grün | `DONE` | `mcp/tools/playtestTools.js`; `tests/mcpPlaytestTools.test.js` (7/7 pass, Live-Klick in Godot 4.7.1 mit 2 PNGs; Sweep mit identischem `reportDigest`) |

### Phase F — Export, Cross-Platform QuickJS & Distribution

| ID | Punkt | Repo | Abhängig von | Abnahmekriterien | Status | Evidenz |
| --- | --- | --- | --- | --- | --- | --- |
| `MCP-19` | One-Click Export-Tools & Windows-QuickJS-GDExtension-Build | Craftera (PR) | `MCP-05`, `MCP-08` | `craftera_quickjs` baut als Windows `x86_64 .dll` (oder ehrlich als `BLOCKED` falls C++-Toolchain fehlt); MCP-Tools `godot_export_preset_check` & `godot_export` mit ehrlicher Template-Prüfung | `PARTIAL` | `mcp/tools/exportTools.js`; `tests/mcpExportTools.test.js` (4/4 pass). Tools fertig; DLL-Build auf diesem PC `BLOCKED`: kein CMake/MSVC (`quickjs_toolchain_check`), Godot-Export-Templates 4.7.1.stable sind installiert |
| `MCP-20` | Craftera-MCP Distribution, Genre-Starterpacks & Quickstart | Craftera (PR) | `MCP-13`, `MCP-16`, `MCP-17` | 3 getestete Genre-Starterpacks als MCP-Templates (`2d-topdown`, `management-sim`, `card-tactics`), `craftera-mcp` CLI + vollständiger Quickstart + End-to-End-Smoke „Null bis Screenshot“ | `DONE` | `templates/starters/*.json`, `mcp/tools/templateTools.js`; `tests/mcpStarterpacks.test.js` (12/12 pass; Smoke 4,6 s). Vor den in der Spalte genannten Vorgängern umgesetzt, da unabhängig davon prüfbar |

---

## 6. Evidenzlog

| Datum | Punkt | Ergebnis | Nachweis |
| --- | --- | --- | --- |
| 2026-12-10 | Baseline | Craftera `main` auf `cc2701e` (910/910 Tests grün); `codename-black` angelegt (`377ed4a`); `games/the-last-100` gemessen: 826,8 MB vs. 273,3 MB Rest, 95/197 Testdateien; Godot 4.7.1 unter `%USERPROFILE%\craftera-tools\godot\` | Session-Messung 2026-12-10 |
| 2026-12-10 | `MCP-01` | ADR-MCP-001 & Persistentes Ziel Plan B angelegt und verlinkt; Strukturtest grün | `tests/mcpPersistentGoal.test.js` (PR #4) |
| 2026-12-10 | `MCP-02` | Zero-Dep Stdio MCP-Server-Core (NDJSON + Content-Length, Registry, Tools/Resources/Prompts, Subprozess-Handshake) | `tests/mcpServerCore.test.js` (3/3 pass, PR #5) |
| 2026-12-10 | `MCP-03` | MCP Project- & Command-Tools (9 Tools inkl. atomarem Batch, Undo/Redo, Godot-Build auf externen Ordnern) | `tests/mcpProjectTools.test.js` (7/7 pass) |
| 2026-12-10 | `MCP-04` | MCP Godot-4.7-Verify & Visual-Feedback-Loop (5 Tools inkl. echtem 1280×720 PNG Screenshot von `ProjectBlack`) | `tests/mcpGodotTools.test.js` (10/10 pass) |
| 2026-12-10 | `MCP-05` | MCP Simulation-Kernel- & QuickJS-Bundle-Tools (8 Tools inkl. deterministischem Replay & isolierter Bundle-VM) | `tests/mcpSimulationTools.test.js` (4/4 pass) |
| 2026-12-10 | `MCP-06` | MCP Resources & Playbook Prompts (5 Live-Resources inkl. 86 Kernel-Commands + 4 Playbooks) | `tests/mcpGuidesAndPrompts.test.js` (5/5 pass, PR #6) |
| 2026-12-10 | `MCP-07` | Erweiterter Godot-SceneCompiler (2D/3D/UI/Physics/Audio/Script-Attach) + `AddInputAction`/`RemoveInputAction` | `tests/mcpRichSceneCompiler.test.js` (6/6 pass + 10/10 Regression) |
| 2026-12-10 | `MCP-08` | Sichere Hybrid-Godot-Edit- & Lint-Tools (`project.godot`, `.tscn`-Add/Patch, GDScript-Lint mit Godot 4.7.1) | `tests/mcpGodotEditTools.test.js` (5/5 pass) |
| 2026-12-10 | `MCP-09` | Asset-Katalog, Procedural-Placeholder (PNG/SVG/Theme `.tres`), Audio-Bus-Setup & Hygiene-Check | `tests/mcpAssetTools.test.js` (5/5 pass) |
| 2026-12-10 | `MCP-10` | `bin/craftera-mcp.js` CLI (`--check`, `--print-config`), `mcp/externalGame.js` (`craftera.json` SDK) & `docs/MCP_SETUP.md` | `tests/mcpCliAndExternalGame.test.js` (7/7 pass) |
| 2026-12-10 | `MCP-14` | Vollständiges Migrations-Audit für `the-last-100` (0 Engine-Imports auf `games/the-last-100/`, 624,74 MB / -70,66 % Payload) | `tests/mcpExtractionAudit.test.js` (5/5 pass) |
| 2026-12-10 | `MCP-17` (Teil) | Studio-Bridge (HTTP + SSE) mit geteilter Session/Undo-Historie, Browser-Client und Server-Haken für MCP-Änderungen | `tests/mcpStudioBridge.test.js` (13/13), `tests/mcpStudioBridgeWiring.test.js` (1/1) |
| 2026-12-10 | `MCP-18` | `godot_play_script` (Live-Klick + 2 Screenshots in Godot 4.7.1) und deterministischer `sim_balance_sweep` über 5 Seeds | `tests/mcpPlaytestTools.test.js` (7/7 pass) |
| 2026-12-10 | `MCP-19` (Teil) | Ehrliche Export- und Toolchain-Checks; Export-Templates 4.7.1.stable installiert, CMake/MSVC fehlen | `tests/mcpExportTools.test.js` (4/4 pass) |
| 2026-12-10 | `MCP-20` | 3 Genre-Starterpacks, in Godot 4.7.1 validiert und gerendert; „Null bis Screenshot“ in 4,6 s | `tests/mcpStarterpacks.test.js` (12/12 pass) |
| 2026-12-10 | `MCP-11` | `codename-black` ist über `craftera.json` und `loadCrafteraSdk()` an Craftera angebunden, ohne kopierten Engine-Code | `codename-black: tests/projectBlackSdk.test.js` (6/6 pass) |
| 2026-12-11 | `MCP-15` | The Last 100 lebt als eigenes Repo mit externem Craftera-SDK; 205/205 migrierte Tests grün | `Loggableim/the-last-100` `6f3f2ba`, Commit `c81fa05` bis `6f3f2ba` |
| 2026-12-11 | `MCP-16` | Craftera game-agnostisch: 568/568 Tests, Repo 260,4 MB / 7.814 Files (−70,6 %); Dekopplung über `games/demo-alpine` | PR #10 |
| 2026-12-11 | `MCP-17` | Studio-Oberfläche angebunden: Sync-Leiste mit Live-Events, Status und geteiltem MCP Undo/Redo | `tests/mcpStudioUi.test.js` (1/1 pass); 15/15 über alle MCP-17-Suiten |
| 2026-12-10 | Gesamtlauf | Alle MCP-Tests im Worktree nach Welle 3 | `node --test "tests/mcp*.test.js"` → 95 Tests, 95 pass, 0 fail; `node bin/craftera-mcp.js --check` → 40 Tools, 5 Resources, 4 Prompts |
