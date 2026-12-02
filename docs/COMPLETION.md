# Craftera MVP — Abschluss

> Audit note (2026-12-02, SIM-01): the 248/248 result below is not reproducible on this machine. Baseline `npm test`: 329 tests, 322 pass, 7 fail. After the simulation contract tests: 336 tests, 329 pass, 7 fail. Six failures are `spawn godot ENOENT`. One failure is `ollamaFreeKey` with no `OLLAMA_FREE_KEY_*` variable set. `docs/DEVELOPMENT_PLAN.md` marks AP-7.1–AP-7.11 done; this file and `docs/SKIPPED_POINTS.md` still say Godot was skipped. Current status: `docs/SIMULATION_STATUS.md`.

Alle bearbeitbaren Arbeitspunkte der Phasen 1–15 sind erledigt oder übersprungen.

## Erledigt (✅)
- **Phase 1** (Foundation): Server, Client-Shell, API-Helper
- **Phase 2** (Registry/Experiences): ID-Generator, Experience-/Version-Modell, Repositories, REST-API
- **Phase 3** (Commands): Command-Modell + Ausführung
- **Phase 4** (Projekt/Editor): GameProject, Serialisierung, REST-Endpoints
- **Phase 5** (WYSIWYG): Editor-Funktionen
- **Phase 6** (Studio): Studio-UI
- **Phase 9** (Packaging): Package-Struktur, Builder
- **Phase 10** (Local Registry): publish/list/search/install/update/remove/visibility
- **Phase 11** (Platform Play): Game Page, Play-Flow (bis Prepare), Runtime Host, Platform API, Save-Isolation, Sandbox-Capabilities
- **Phase 12** (AI Game Factory): GDD-Modell, Task-Modell, Task-Graph-Status, Resource Locks, Kanban
- **Phase 15** (Remote Registry): RemoteExperienceRegistry, Auth-Service, Creator Identity, Package-Upload/Download, List, Public/Private, Search, Package Storage

## Übersprungen (⏭️, siehe docs/SKIPPED_POINTS.md)
- **Phase 7** (Godot-Runtime): Godot nicht installiert
- **Phase 8** (AI-Provider): kein API-Key / kein Ollama-Server
- **Phase 13** (Validation/Repair): Runtime + AI fehlen
- **Phase 14** (Android): Android-SDK fehlt, Runtime fehlt
- Teile von Phase 10/11/12: Runtime-/AI-abhängige APs

## Phase 16
Bewusst später (Post-MVP), nicht Teil dieses Ziels.

## Teststand
`npm test`: **248/248 Tests bestanden**.
