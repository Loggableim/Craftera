# The Last 100 GUI-Entwürfe

| Ansicht | Entwurf | Schwerpunkt |
| --- | --- | --- |
| Hauptmenü | [Bild](01-main-menu.png) · [Godot-Szene](../../../../games/the-last-100/godot/scenes/main_menu.tscn) | Ein klarer Einstieg mit Bunkertür als Bildmotiv |
| Bunker | [Bild](02-bunker.png) | Bestände oben, Aktionen neben dem Modell, Crew darunter |
| Crew | [Bild](03-crew.png) · [Godot-Ansicht](../../../../games/the-last-100/godot/scripts/crew_detail.gd) | Crewliste, Porträt und aktueller Posten in einer Ansicht |
| Werkstatt | [Bild](04-workshop.png) · [Godot-Ansicht](../../../../games/the-last-100/godot/scripts/loot_inventory.gd) | Inventar und Rezept mit den Kosten direkt am Herstellknopf |
| Funk | [Bild](05-radio.png) · [Godot-Ansicht](../../../../games/the-last-100/godot/scripts/offline_radio.gd) | Lieferdatum, frühere Zahlung und aktuelle Bestände auf einen Blick |
| Ausbau | [Bild](06-expand.png) · [Godot-Szene](../../../../games/the-last-100/godot/scenes/expand_bay.tscn) | Raumliste, Bauplan, Materialkosten und Stromwirkung vor der Bestätigung |
| Vorfälle | [Bild](07-incident.png) · [Godot-Szene](../../../../games/the-last-100/godot/scenes/event_decision.tscn) | Betroffene Anlage, Ausfall und Gegenmaßnahme mit sichtbaren Kosten |

Die Entwürfe verwenden Graphit für Flächen, helle Schrift für Werte und Messing für die Hauptaktion. Salbei kennzeichnet verfügbare oder bestätigte Zustände. Rostrot markiert Gefahren. Status bleiben zusätzlich über Text und Symbole erkennbar.

Alle sieben Ansichten sind im Godot-Quellstand umgesetzt. Die neuen Illustrationen liegen im Bereich für generierte Review-Grafiken. Rechtegefilterte Builds verwenden die gezeichnete Bunkertür, die funktionale Funkkonsole, den Bauplan aus den tatsächlichen Bunkerbuchten und die Anlagenskizzen im Branddialog. Die Crewansicht verwendet die vorhandenen Kenney-Porträts und neutrale Initialen für Host-Neuzugänge. Bestände, Kosten und verfügbare Aktionen kommen aus dem Spielzustand.
