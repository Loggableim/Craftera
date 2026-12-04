# Übersprungene Arbeitspunkte — Craftera

> Hier werden Arbeitspunkte aus `docs/DEVELOPMENT_PLAN.md` notiert, die nicht bearbeitbar
> waren (fehlende externe Abhängigkeit, fehlender Key, fehlendes SDK, o.ä.).
> Siehe `docs/CONSISTENT_GOAL.md` für den Ablauf.

## Format

| AP | Grund | Datum | Nötig für Bearbeitung |
|----|-------|-------|------------------------|
| — | — | — | — |

## Einträge

| AP | Grund | Datum | Nötig für Bearbeitung |
|----|-------|-------|------------------------|
| AP-8.2 … AP-8.5 | Die Provider-APs der Phase 8 (OpenAI, Anthropic, OpenRouter, Ollama lokal) benötigen eine externe Abhängigkeit zur realen Verifikation: API-Key (OPENAI_API_KEY/ANTHROPIC_API_KEY/OPENROUTER_API_KEY) bzw. einen laufenden lokalen Ollama-Server. Keine dieser Keys gesetzt, kein lokaler Ollama-Server erreichbar (localhost:11434). AP-8.6 (OpenAI-kompatibel) ist über den Ollama-Cloud-Endpoint (https://ollama.com/v1) mit den OLLAMA_FREE_KEY_*-Variablen real verifizierbar und wird separat bearbeitet. | 2026-08-12 | API-Key in der Umgebung setzen (OPENAI_API_KEY/ANTHROPIC_API_KEY/OPENROUTER_API_KEY) bzw. lokalen Ollama-Server starten. Danach AP-8.2 bis AP-8.5 bearbeiten. |
| AP-11.7 … AP-11.9 | Die Play-/Viewport-APs der Phase 11 benötigen die Runtime zum realen Rendern/Spielen. **Aktualisiert 2026-12-05:** Godot 4.7.1 ist lokal verfügbar und die Spawn-Tests laufen; der interaktive Client-Play-Durchlauf ist noch nicht als Video/Screenshot belegt. | 2026-08-12 / 2026-12-05 | Godot-Adapter nutzt den lokalen Pfad; AP-11.7 bis AP-11.9 interaktiv verifizieren und dokumentieren. |
| AP-12.2 … AP-12.4 | Game Director (Prompt → GDD), Architect (GDD → Architektur), Planner (Architektur → Task Graph) benötigen einen realen AI-Provider zur Verifikation ("Director erzeugt GDD", "Architektur erzeugt", "Task Graph erzeugt"). Kein konkreter AI-Provider verfügbar (AP-8.2 bis AP-8.6 übersprungen); die vorhandenen OLLAMA_FREE_KEY_*-Variablen sind keine nutzbaren Keys (Auth-Fehler gegen Cloudflare Workers AI, nirgends im Code referenziert). | 2026-08-12 | Einen funktionierenden AI-Provider einrichten (API-Key in OPENAI_API_KEY/ANTHROPIC_API_KEY/OPENROUTER_API_KEY setzen oder lokalen Ollama-Server starten) und die Provider-Implementierung (AP-8.2 bis AP-8.6) abschließen. Danach AP-12.2 bis AP-12.4 bearbeiten. |
| AP-12.7 | Worker-Agents (Gameplay, Scene, UI, Asset, Code, Test) sind AI-Agenten, die Tasks wie "Create Player Controller" real ausführen (Master Prompt §44). Ohne AI-Provider (AP-8.2 bis AP-8.6 übersprungen) können Worker Tasks nicht real ausführen; ein deterministischer Worker ohne AI wäre eine Fake-Implementierung. | 2026-08-12 | Einen funktionierenden AI-Provider einrichten und die Provider-Implementierung abschließen. Danach AP-12.7 bearbeiten. |
| AP-12.10 … AP-12.11 | AI Game Factory-Flow (Prompt → editierbares Game) und "Ergebnis im Studio öffnen" benötigen einen realen AI-Provider, der aus einem Prompt ein Game erzeugt (Master Prompt §42–§47). Ohne AI-Provider (AP-8.2 bis AP-8.6 übersprungen) kann kein Game erzeugt werden; AP-12.11 hängt direkt von AP-12.10 ab. | 2026-08-12 | Einen funktionierenden AI-Provider einrichten und die Provider-Implementierung abschließen. Danach AP-12.10 und AP-12.11 bearbeiten. |
| AP-13.1 … AP-13.6 | Die Phase-13-APs (Runtime-Log-Erfassung, Screenshot, Playtest-Skripte, Fehler-Erkennung, Repair-Agent, Validation-Pipeline) benötigen eine laufende Runtime und einen AI-Provider für den Repair-Agent. **Aktualisiert 2026-12-05:** Godot 4.7.1 ist lokal verfügbar; der AI-Provider (AP-8.2 bis AP-8.6) bleibt extern blockiert. | 2026-08-12 / 2026-12-05 | AI-Provider einrichten; Godot-Schritte können jetzt real laufen. |
| AP-14.1 … AP-14.8 | **Aktualisiert 2026-12-05:** Android SDK liegt unter `%LOCALAPPDATA%\Android\Sdk`, `adb` 1.0.41 ist vorhanden, ein Gerät ist verbunden (`1b456e9b`), und Godot 4.7.1 ist lokal verfügbar. Der Debug-APK-Deploy-Pfad ist dokumentiert. Die APs bleiben offen, bis der komplette Lauf auf dem aktuellen Gerät verifiziert ist. | 2026-08-12 / 2026-12-05 | Gerät verbunden lassen, APK exportieren/installieren, Touch/Orientierung/Performance real prüfen; iOS bleibt macOS/Xcode-blockiert. |
