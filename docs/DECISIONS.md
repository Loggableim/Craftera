# Entscheidungen — Craftera

> Status: **Phase 0 – Reconnaissance**
> Jede größere Architekturentscheidung wird hier mit Begründung und Konsequenzen festgehalten.

---

## D-001 — UI-Technologie für Client + Studio

**Datum:** Phase 0
**Status:** ✅ Entscheiden

**Entscheidung:** Web-basierter UI-Core (HTML/CSS/JS, kein Framework), serviert von einem Node.js-Server. Später als Electron- oder Tauri-Desktop-Wrapper.

**Begründung:**
- Schnellster Weg zum funktionierenden Creator→Publish→Play-Loop (Master Prompt §96).
- Web-UI ist 1:1 in Electron/Tauri wiederverwendbar — kein Wegwerf-Code.
- Größtes Ökosystem für WYSIWYG-Editoren (Canvas, Konva, PixiJS).
- Einfachste AI-Integration (fetch zu LLM-APIs).
- Godot ist laut Master Prompt §59 ohnehin nur Runtime-Backend, nicht UI.

**Konsequenzen:**
- Desktop-Shell (Electron/Tauri) wird erst nach funktionierendem MVP ergänzt.
- Dateisystem-/Credential-Zugriff im Browser eingeschränkt → später über Desktop-Wrapper oder Node-Backend.

**Verworfen:**
- Electron-first: zu schwer für den MVP-Start.
- Tauri: Rust nicht installiert, Toolchain-Setup nötig.
- Flutter: WYSIWYG-Editor in Flutter deutlich aufwändiger.
- Godot als UI: verstößt gegen §59, koppelt unnötig an Godot.

---

## D-002 — Backend für lokale Registry

**Datum:** Phase 0
**Status:** ✅ Entscheiden

**Entscheidung:** Node.js-HTTP-Server, der die statische UI ausliefert und die lokale Registry-API bereitstellt. Kein Build-Tooling, reines Node.js.

**Begründung:**
- Node.js ist installiert (v11.13.0).
- Ein Prozess für UI + API = minimaler Setup-Aufwand.
- Registry-Interfaces (Master Prompt §62) bleiben abstrakt, damit später ein Remote-Backend angeschlossen werden kann.

**Konsequenzen:**
- Daten liegen als JSON unter `.data/` (gitignored).
- `server/src/` enthält den Server-Code.

---

## D-003 — Godot als Runtime-Backend

**Datum:** Phase 0, aktualisiert 2026-12-05
**Status:** ✅ Installiert (Godot 4.7.1 unter `%USERPROFILE%\craftera-tools\godot\`, nicht im PATH)

**Entscheidung:** Godot wird technische Basis der Runtime (Master Prompt §58), aber **nicht** öffentliche Produktarchitektur.

**Offen:**
- Godot ist auf diesem System **nicht installiert** und nicht im PATH.
- Anbindung (Subprozess vs. eingebettetes Viewport) noch zu klären.
- Bis dahin: Runtime-Abstraktion (`runtime/host`, `runtime/platform_api`) vorbereiten, Godot-Adapter später ergänzen.

---

## D-004 — Experience Package-Format

**Datum:** Phase 0
**Status:** ⏳ Offen

**Entscheidung:** Noch nicht final. Arbeitstitel `.gamepkg` oder `ExperiencePackage` (Master Prompt §17). Nicht zu früh auf eine Dateiendung festlegen.

**Struktur (Entwurf):**
```
experience-package/
├── manifest.json
├── game/
├── assets/
├── runtime/
├── metadata/
└── integrity.json
```

---

## D-005 — MVP-Scope

**Datum:** Phase 0
**Status:** ✅ Entscheiden

**Entscheidung:** Zwei Vertical Slices (Master Prompt §80): Creator-Loop + Platform-Loop. Kein Cloud, kein Multiplayer, kein Marketplace, keine Social Features im MVP.

**Begründung:** Master Prompt §96 — ein vollständiger Loop schlägt fünfzig halbfertige Features.

---

## D-006 — Simulationskern und Godot-Grenze

**Datum:** 2026-12-02
**Status:** ✅ Entschieden (SIM-01)

**Entscheidung:** Der autoritative Simulationskern ist host-agnostisches JavaScript unter `simulation/kernel/` (ab SIM-02). Godot 4 ist Präsentation, Eingabe und Export, keine zweite Simulation. Der bestehende Editor unter `engine/` und der UGC-Compiler unter `runtime/godot/` bleiben unverändert und sind nicht der Bunker-Zustand.

**Begründung und Verträge:** [`docs/adr/ADR-SIM-001-simulation-kernel.md`](adr/ADR-SIM-001-simulation-kernel.md). Ausführbarer Nachrichtenvertrag: `simulation/contract.js`.

**Konsequenzen:** D-001 gilt weiter für das UGC-Studio. Die Spieleroberfläche von The Last 100 wird ein Godot-Projekt, keine neue Client-Page. Solange kein In-Process-JavaScript-Host in Godot existiert, bleibt das Mobile-Gate offen.

---

## D-007 — Godot-/Mobile-Kernel-Autorität

**Datum:** 2026-12-05
**Status:** ✅ Entscheidung getroffen; Umsetzung blockiert (Toolchain)

**Entscheidung:** Der Kernel unter `simulation/kernel/` bleibt die einzige autoritative Simulation. Desktop nutzt den Localhost-Sidecar. Android bleibt bis zu einem erfolgreichen Bundled-Host-Spike eine Offline-Präsentationsdemo. Ein GDScript-Port der Regeln ist verworfen. Der langfristige Mobile-Pfad ist ein GDExtension-Bundled-JS-Host mit demselben Kernel und `apply`/`save`/`load`-Adapter.

**Begründung und Abnahmekriterien:** [`docs/adr/ADR-SIM-002-godot-kernel-authority.md`](adr/ADR-SIM-002-godot-kernel-authority.md).

**Konsequenzen:** PG-09 bleibt blockiert, bis ein GDExtension-/NDK-Toolchain-Spike die Parität (gleicher Seed + Befehle → gleicher `stateHash`) auf einem echten Gerät offline belegt. Keine zweite Simulation.
