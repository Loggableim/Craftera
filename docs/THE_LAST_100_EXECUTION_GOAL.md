# Craftera · Zielbild für The Last 100

Stand 2026-12-03. Ausgangsrevision `6c09de3`. Aktiver Arbeitspunkt ist **SIM-10**.

## Produktziel

Craftera stellt einen wiederverwendbaren, deterministischen und offlinefähigen Simulationskern bereit. **The Last 100** beweist ihn als eigenständiges, für Mobilgeräte ausgelegtes Bunker-Managementspiel. Der Spielfluss beginnt mit einem kleinen Gründungsteam und einer Bunkerkapazität von 100. Spieler stabilisieren Strom, Wasser, Luft und Nahrung, weisen Bewohner Arbeit zu, sichern Wissen, sammeln Material und bauen aus. Ausbau und Wohlstand erhöhen die Bedrohung. Handel, Ankünfte und Angriffe verändern Bewohner, Vorräte und Räume sichtbar. Der gespeicherte Spielstand erhält diese Folgen.

Der Projektchat **„Games programmieren mit GPT“** legt das langfristige Ziel fest. Craftera soll mit wiederverwendbaren Modulen, modularen Assets und automatisierten Tests und Builds viele eigenständige Spiele tragen können. Bis zu 20 Spiele pro Monat sind eine spätere Produktionsambition. The Last 100 muss zuerst als eigenständiges, kommerziell veröffentlichungsfähiges Survival-Managementspiel für Android, iOS und Desktop überzeugen und die Engine praktisch beweisen.

Der bestehende Craftera-Plattformauftrag umfasst Erstellen, Veröffentlichen und Spielen von Experiences mit integriertem Studio und KI-Unterstützung. In diesem Entwicklungszyklus hat der Simulations- und Spielnachweis Vorrang. Die Plattform bleibt kompatibel. Maßgeblich sind [Simulation Goal](SIMULATION_GOAL.md), [Master Game Design](../games/the-last-100/GOAL.md), [Design System](../games/the-last-100/design/DESIGN_SYSTEM.md), [Lore](../games/the-last-100/design/LORE.md), [Kernel-ADR](adr/ADR-SIM-001-simulation-kernel.md) und [Plattformziel](MASTER_PROMPT.md).

## Spielgefühl, Bild und Ton

- **Der nächste Zug ist interessant, weil er die Lage verändert.** Ein Ziel ist unmittelbar erkennbar, zwei sinnvolle Optionen haben unterschiedliche Kosten, und die Folge wird am Bunker oder an Bewohnern sichtbar. Kurzfristige Probleme wie Verschleiß und langfristige Vorhaben wie ein weiterer Raum greifen ineinander. Die Pause gibt Spielern Zeit zur Entscheidung. Fortschritt hängt an Entscheidungen und Folgen in Spielzeit.
- **Das erste spielbare Kapitel erzählt durch Handlungen.** Die Crew reagiert auf einen Engpass, kehrt mit nutzbarer Beute zurück und setzt diese sichtbar ein. Neue Räume bekommen eine eigene Silhouette und zeigen Bewohner bei der Arbeit. Ein Brand oder Angriff hinterlässt einen Zustand, den man untersuchen, reparieren und nach dem Laden wiederfinden kann. Spieler sollen erklären können, warum sich die Lage geändert hat und welche Entscheidung als Nächstes ansteht.
- **Visueller Maßstab ist die industrielle 3D-Miniatur aus dem Projektchat.** Orthografischer Bunkerquerschnitt mit Raumtiefe und modularer Ausstattung, animierte Bewohner, warmes Licht unter dunklem Fels, draußen die kühle Aschelandschaft. Im Querformat trennen sich Warnung, Ziele, Crew und Bedienung klar. Dunkles UI, Goldakzente und farblich erkennbare Versorgungslinien entsprechen dem Design-System. Eigene Kleidung, Werkzeuge, Haltungen und Animationsphasen geben Bewohnern Rollen, die sich auch auf dem Telefon erkennen lassen. Die Retro-Richtung betrifft primär den Ton.
- **Musik und Story verstärken den Spielzustand.** 16-Bit-Klang für Menü, Crew und Bunker, markantere 8-Bit-Akzente für Aktionen und Minigames. Ashfall, Last Compact und die Kapazitätsmarke 100 bilden die bestehende Lore. Kurze, visuell konsistente Story-Clips und optional separat eingesprochene Stimmen markieren Wendepunkte. Produktionsmaterial wird vor Einsatz auf Stil, Lautheit und Nutzungsrechte geprüft.

## Wo wir stehen

- SIM-01 bis SIM-09 sind im Simulationsziel mit Nachweisen abgeschlossen. Der dokumentierte Headless-Lauf über 20 Seeds mit 100 Bewohnern und 365 Tagen ist ein eigener Test. Der eingebettete HUD-Snapshot stammt aus einem anderen Lauf.
- Auf dem Desktop bindet Godot bereits Teile von Slice A über den lokalen Node-Sidecar an den Kernel. Der vollständige autoritative Spielpfad durch Arbeit, Lehre, Bau, Handel, Ankunft, Verteidigung und Save/Reload ist offen.
- Der Redmi-Test des installierten Builds `0.1.0-slice-a` bestätigte Intro, Crew, Advance, Feuer und Löschen, Scavenge mit Beute beim Bunker-Return und Raid bis zur Siegtafel. Expand öffnete; der Bau wegen fehlender Materialien blieb offen. Der Bunker zeigt starke Kantenartefakte sowie Überlappungen von Feuerwarnung und Zielen und von Navigation und Crew. Scavenge und Raid sind überwiegend Textoptionen, die Zwischensequenzen haben große freie Bildflächen.
- Am Ausgangsstand bestanden 43 fokussierte Node-Tests. Der Bridge-Smoke mit Godot 4.7.1 bestand nach Projektimport und isolierten beschreibbaren Windows-Profildaten. Beim Import wurden fehlende externe glTF-Texturreferenzen gemeldet. Die Grafikartefakte auf dem Redmi sind damit noch nicht erklärt.
- Der reparierte Headless-Gameflow-Smoke bestätigte auf Port 18675 Crew-Annahme, Tick 41 → 42, Ereignisentscheidung und Kernel-Beute sowie vier vollständige Mini-Spiel-Transkripte. Die fokussierte Präsentations-, Event- und Mini-Spiel-Suite bestand mit 56 Tests. Ein manueller autoritativer Godot-Spielablauf bleibt offen.
- Android Slice A bleibt eine ausgewiesene Offline-Präsentationsdemo mit lokaler Uhr und Inventar. [Android-Entscheidung](../games/the-last-100/godot/docs/ANDROID_AUTHORITY.md), [Präsentationsstatus](../games/the-last-100/godot/PRESENTATION_STATUS.md) und [Release-Stand](../games/the-last-100/RELEASE.md) unterscheiden Demo, Desktop-Autorität und Produktfreigabe.

## Verbindliche Abnahme

| Meilenstein | Nachweis |
|---|---|
| **SIM-10 · autoritative Godot-Vertikale** | Ein vollständiger Desktop-Lauf über sichtbare Steuerelemente führt von der validierten Crew-Auswahl über Ressourcen, Arbeit und Training zu Bau und Reparatur, Handel, Ankunft, Verteidigung und sichtbaren Folgen. Speichern und Laden an einer mittleren Stelle reproduziert mit demselben Seed und denselben Folgebefehlen den kanonischen Zustands-Hash. Erfolge, Ablehnungen, Kosten und UI-Rückmeldungen sind anhand von Host-Antworten und Spielbeobachtung überprüfbar. |
| **SIM-11 · Geräte und mobile Produktarchitektur** | APK und Revisionsstand sind über Build-Hash zugeordnet. Auf dem Redmi und weiteren verfügbaren Testgeräten sind Bunker, Schrift, Touch-Ziele, HUD-Überlappungen, Audio/Mute und Laufzeitverhalten nachvollziehbar geprüft. Für eine künftig autoritative Android-Fassung sind Flugmodus-Playthrough und Replay-Parität zum Desktop Voraussetzung. iOS bleibt bis zum realen macOS/Xcode-Nachweis offen. |
| **SIM-12 · Playtest und Release-Reife** | Ein protokollierter Geräte- und Desktop-Test deckt die Produktversprechen des jeweiligen Builds ab. Verbleibende Defekte und Grenzen sind konkret benannt. Store-Auslieferung setzt die zugehörigen Freigaben, Signierung, Store-Unterlagen und geklärte Nutzungsrechte voraus. |
| **SIM-13 bis SIM-15 · danach** | Freies 1x und optionaler Kauf/Wiederherstellung von 2x/5x mit identischen Ergebnissen in Simulationszeit. Lokale Survival-Rekorde und optional validiertes, versioniertes globales Ranking nach Simulationsdauer. Langzeitnachweis für faire Eskalation, Vorwarnung, Erholung und wirksame Verteidigung. |

Für SIM-10 gilt je Aktion: Ein autoritativer Zustandswechsel, prüfbare Ressourcenbilanz und sichtbare Konsequenz. Abgelehnte oder wiederholte Befehle dürfen kein Material erzeugen, abbuchen oder Baufortschritt doppelt anwenden. Crew-Punkte bleiben vom Gold getrennt, Bewohner leben von physischen Vorräten ohne laufende Gehälter, und Handel sowie Produktion greifen auf denselben Goldbestand zu. Fehlende Kenntnisse, verdeckte Absichten, Angriffs- und Reparaturfolgen bleiben bei Save/Reload konsistent.

Kernel, Spielregeln und Content, Host und Godot halten ihre bestehenden Grenzen ein. Der generische Kern bleibt bei einem autoritativen Zustandsmodell mit stabilen IDs, festen Ticks, Seed, validierten Commands, Journal und versioniertem Save/Replay. Die Android-Demo behält ihren explizit gekennzeichneten Präsentationspfad.

## Nächster Schnitt und parallele Arbeit

**Als erster SIM-10-Schnitt gilt der Weg Beute → Bau → sichtbarer Raumzustand.** Desktop-Expand prüft den Materialbestand des Hosts und meldet den Bau nach Bestätigung. Der fokussierte Test belegt eine Unterdeckung ohne Zustandsänderung, die genaue Abbuchung beim erfolgreichen Bau und eine unveränderte Bilanz nach demselben erneuten Befehl. Die spielerische Abnahme bleibt ein Durchlauf über echte Loot-Aktionen und sichtbare Steuerelemente. Danach folgen Arbeit und Lehre sowie Handel, Ankunft und Verteidigung auf demselben Command-/Snapshot-Vertrag.

Erster Nachweis im Arbeitsbranch: **69 fokussierte Node-Tests bestanden**, ebenso der Headless-Gameflow-Smoke. Eine separate Godot-4.7.1-Probe mit echtem Sidecar bestätigte die gebaute Storage-Bucht im Bunker, die weiterhin geschlossene Clinic und den Schutz vor einem lokalen Bauversuch nach Verlust des synchronisierten Hosts. Die HUD-Abstände wurden bei 1600 × 720, 1100 × 600 und 1080 × 490 im laufenden Godot geprüft. Sechs Quaternius-Requisiten laden ihre Texturen im glTF-Importtest. Die visuelle Wirkung dieser Änderungen im installierten Redmi-Build bleibt zu prüfen.

Der Debug-Export `the-last-100-sim10-debug.apk` mit dem Code aus Revision `7fd83c1` umfasst 68.068.994 Byte. SHA-256 `5DB7BC826AEF0092456688F7E948C8911B2FEE8EC0BFAD84E245D22839ACA6FA`, Signaturprüfung v2/v3 bestanden.

**Nothing Phone (A059P), 2026-12-03:** Diesen APK-Build per Update installiert und gestartet. Menü, Crew und Bunker erreichbar. Nach vier Advances war der Feuerhinweis vom Zieltext getrennt. Das Crew-Porträt samt Name und Rolle blieb über der Navigation sichtbar. Offline-Lagerbau reduzierte Holz von 24 auf 16 und Baumaterial von 40 auf 32. Die eingerichtete Bucht war beim Rückweg sichtbar und im erneut geöffneten Baupanel nicht mehr kaufbar. Der Feuerdialog meldete nach Ersatzteil-Schaum `FIRE OUT`. Die farbigen Kantenartefakte an Decken, Böden und Leitungen bleiben auch auf dem Nothing sichtbar. Ihre Ursache ist separat zu untersuchen. Redmi-Verifikation dieses Builds steht aus.

**Release-Fortsetzung:** Sechs prozedurale Materialien verwendeten Palette- und Sprite-Atlanten als Flächentexturen. Sie verwenden jetzt farblich abgestimmte Albedos. Die UV-gebundenen Texturen importierter Modelle bleiben erhalten. Nach dem Bau aller sechs Buchten ersetzt Scavenge Sweep das dann unerfüllbare Ausbauziel. Eine isolierte Godot-Probe bestätigte auch die Gutschrift der letzten Bucht vor der nächsten Zielrotation. Die Android-Prüf-APKs sind gebaut. Auf dem Nothing steht der Vergleich von bisherigem Build, reinem Compatibility-Renderer-Versuch und dem Materialpatch mit bisherigem Mobile-Renderer aus. Der lokale ADB-Dienst muss dafür wieder im regulären Windows-Profil laufen. Musikgenerierung übernimmt Cid anhand der [Soundtrack-Prompts](../games/the-last-100/design/SOUNDTRACK_PROMPTS.md).

| Unabhängiger Auftrag | Zuständigkeit und Modell | Abhängigkeit |
|---|---|---|
| Host-Verträge, Abrechnung, Save/Replay | **6.2 Sol** für Änderungen, die mehrere Schichten oder Zustandsübergänge berühren. Maintainer führt die Ergebnisse zusammen. | Definiert den Vertrag für Godot. |
| Godot-Flows und Spielerfeedback | **6.2 Sol** für GDScript- und Szenenänderungen mit Laufzeitbezug. Zuerst eine sichtbare Aktion bis zum Host-Snapshot komplett durchziehen. | Baut auf dem abgestimmten Vertrag auf. |
| Mobile Grafik, CC0-Recherche und Playtest-Evidenz | **6.1 Terra** für gezielte Screenshots, Vorher/Nachher-Vergleiche, Bedienbarkeit und Asset-Auswahl. Rendering-Diagnose bei Bedarf an 6.2 Sol. | Capture desselben Builds und Gerätezugriff nacheinander. Erster visueller Check zeigt bei aktivem Feuer gleichzeitig getrennt lesbare Warnung und Ziele sowie die vollständige Crew oberhalb der Navigation. |
| Audio und Assets | **6.1 Terra** für Zuordnung, Hör-/Sichtprüfung und Herkunft. Gemeinsame Änderungen am Audio-Addon beginnen in `runtime/audio/`. | Für den Export Nutzung und Lizenz je Asset belegen. Die elf Flow-MP3s sind zugeordnet; kurze Belohnungen und Enden folgen separat. |

Parallel innerhalb des aktiven SIM-Punkts, mit getrennten Dateien oder Branches und kleinen, messbaren Aufträgen. Unabhängige visuelle QA kann Host-Entwicklung begleiten. Erst wenn der Desktop-Vertrag stabil ist, lohnt sich eine autoritative mobile Portierung. Ein Agent schreibt in einem gegebenen Branch oder steuert das Redmi. Gemeinsame Änderungen werden beim Zusammenführen erneut getestet.

## Arbeitsrhythmus

1. Aus aktuellem HEAD und den Zielquellen den offenen Abnahmepunkt auswählen. Bestehende Änderungen respektieren.
2. Den kürzesten reproduzierbaren Weg mit Seed, Voraussetzungen und beobachtetem Fehler festhalten. Auf Einstiegspfade und bestehende Logik aufbauen.
3. Innerhalb des Punktes unabhängige Diagnose, Umsetzung und visuelle Prüfung parallelisieren. Jedem Auftrag ein Ergebnis und klaren Dateibereich geben. Mehr Aufwand einsetzen, wenn er einen konkreten Integrations- oder Qualitätsgewinn bringt.
4. Gezielte Tests ausführen, anschließend relevante Integration prüfen. Startpunkte sind `node --test tests/theLast100Presentation.test.js`, `node scripts/smoke-last100-bridge.js --require-godot`, `node scripts/smoke-last100-gameflow.js` und die Abnahme- und Soak-Skripte des Repos. Ein Bridge-Start ersetzt keinen vollständigen manuellen Godot-Playthrough.
5. Testevidenz mit Revision, Build-Hash, Gerät, Seed, PASS/FAIL und offenen Fragen dokumentieren. Lokale Commits sind möglich. Push oder destruktive Git-Aktionen erst nach Autorisierung. Redmi-Navigation über die sichtbaren Bedienelemente, ohne Android-Zurück-Taste.
