# Nothing: Crew bei geöffneter Aktionsliste prüfen

Diese separate Geräteprobe prüft die Crewleiste und das Detail auf dem **Nothing Phone A059P**. Sie ist kein Release- oder Runde-3-Freigabetest. Der allgemeine Geräteablauf bleibt in der separaten `DEVICE_TEST.md` des Mobile-Bereichs. Nur einen ausdrücklich für die Prüfung freigegebenen Build und Spielstand verwenden; vor Installation oder Save-Übertragung den üblichen, vom Geräteteam autorisierten Ablauf einhalten.

## Identität vor dem Test protokollieren

- Datum, Gerätename/Modell **A059P**, Android-Version, tatsächliche Querformat-Auflösung und Anzeigeskalierung notieren. Frühere Nothing-Originalaufnahmen messen 2392 × 1080 (ca. 2,215:1). Das ist kein 960 × 540 oder 16:9; Pixelzahlen allein belegen keine physische Zielgröße in Millimetern.
- Tatsächlich installierte Paket-ID, APK-Dateiname, vollständigen **SHA-256** und Quelle der Hashprüfung notieren. Ein lokaler Dateihash allein belegt nicht, dass genau diese Datei installiert ist. Die installierte Version separat bestätigen; keine Kennung als gegeben vorausfüllen.
- Tatsächlichen Spielstand vor dem Test identifizieren: Herkunft/Gerät, Paketzuordnung, Tag, vollständige Crew-IDs und Posten. Wenn vom Geräteteam zugänglich, SHA-256 der unveränderten Save-Datei vor und nach dem reinen Navigationsweg sichern. Einen Save niemals ohne ausdrücklich autorisierten Übertragungsweg voraussetzen oder überschreiben.

**Vergleichsreferenz, kein Nothing-Nachweis:** Der auf Redmi belegte Rechte-Auditbuild `the-last-100-rights-qa.apk` trägt Paket `com.craftera.thelast100.assetaudit`, SHA-256 `d10d5124937da3f33d2c65b4dad8f5f28e79e9ca0054302ddc7a88c795720833`, 68.543.182 Byte. Der lokal erhaltene Redmi-Referenzsave `audit-offline-day13.json` hat SHA-256 `a63a12256ef74d859ab47a53744ad5a89162093ac64beddebc079ffa4c62b543`. Er enthält Tag 13 und fünf Crewmitglieder: Ash `bewohner.1`/Air, Rook `bewohner.2`/Water, Mira `bewohner.3`/ohne Posten, Holt `bewohner.4`/Food und Sable `bewohner.5`. Diese Referenz belegt weder Installation noch identischen Save auf Nothing. Ein abweichender zulässiger Teststand ist mit seinen tatsächlichen IDs und Zuweisungen zu dokumentieren; der nachfolgende Vergleich gilt nur, wenn der entsprechende Zustand tatsächlich vorliegt.

## Ausgangszustand und Touchfolge

1. Im freigegebenen Nothing-Build den dokumentierten Fünf-Personen-Save öffnen. Vorab Air-, Water- und Food-Zuordnung sowie Mira ohne Posten prüfen; keine Schicht oder Tagesaktion auslösen. Zuordnung ist kein Nachweis einer bereits geleisteten Schicht.
2. In Standardkamera **More actions** öffnen. Bei Bedarf die Liste so positionieren, dass die Aktionen sichtbar sind. Eine unveränderte Ausgangsaufnahme mit vollständigem Crewpanel, Aktionsliste und Statusleiste sichern.
3. In der Crewleiste mit **Next** auf die Seite mit Mira wechseln. Prüfen, dass der Tap ausschließlich die Crewseite ändert und Mira eindeutig neben Holt erscheint. Die Food-Zuordnung muss über Raumlabel oder Crewkopf `Food · Holt` lesbar bleiben, auch wenn ein Raumlabel von der Aktionsliste verdeckt wird.
4. Miras Karte antippen. Das Detail mit vollständigem Namen **Mira** und Status **Unassigned** aufnehmen. Es darf keine andere Person oder ein unbelegter Arbeitsauftrag erscheinen.
5. **Back to crew** antippen. Aufnahme der Rückkehr sichern: dieselbe Crewseite mit Mira, More weiterhin offen. Mira erneut antippen und prüfen, dass wieder dasselbe Detail erscheint. Abschließend ohne andere Spielaktion zur Übersicht zurückkehren.
6. Sofern ein Save-Hash vorliegt, den autorisiert ermittelten Nachher-Hash vergleichen. Abweichung dokumentieren und keine Bytegleichheit behaupten. Nicht durch Antippen eines Postens, Tageswechsel oder Minispiel einen identischen Save erwarten.

## Harte PASS-Kriterien

- Alle genannten Touchziele sind sichtbar, erreichen mindestens **48 × 48 physische Bildschirmpixel** und werden beim jeweiligen Tap zuverlässig getroffen; ihre effektiven Flächen schneiden keine andere aktive Aktion. Falls physische Maße in mm erhoben werden, Messmethode und Gerätedichte zusätzlich protokollieren. Bei nicht messbarer Zielfläche **offen**, nicht PASS.
- Name und Status sind ohne Abschneiden vollständig lesbar; bei gekürzter Karte muss das Detail den vollständigen Namen zeigen. Air/Ash, Water/Rook und Food/Holt stimmen mit dem dokumentierten Save überein. Unassigned bedeutet kein Posten, nicht eine ausgeführte Tätigkeit.
- Mehrfaches Paging, Detail und Rückweg bewahren dieselbe Bewohner-ID und Seite. Die More-Liste bleibt offen. Kein anderer Button, kein Raum, kein Tageswechsel und kein Minispiel wird unbeabsichtigt aktiviert.
- Die drei Bilder zeigen eindeutig Ausgangszustand, Detail und Rückkehr. Bei verdecktem 3D-Raumlabel diese Verdeckung ausdrücklich festhalten; Crewleiste/Detail dürfen nicht als Beweis für ein unverdecktes Raumlabel ausgegeben werden.
- Touch-Rückkehr zur richtigen Karte belegt für sich keinen Tastatur- oder Controllerfokus. Einen Fokus-PASS nur mit sichtbarer Fokusmarkierung oder separater instrumentierter Messung und verwendetem Eingabegerät protokollieren.
- Jede fehlende Identität, ein nicht getroffenes/überdecktes Ziel, falscher Name/Status oder unbeabsichtigte Aktion ist **FAIL**. Fehlender Hash, fehlende Auflösungs-/Touchflächenmessung oder ein anderer Ausgangsstand ist **nicht belegt**, nicht PASS.

## Vorhandene Belege und ihre Grenzen

- [Nothing, More offen – ältere Crewfläche](../build/android/mobile-crew-layout-captures/bunker-open.png) und [Nothing, More geschlossen](../build/android/mobile-crew-layout-captures/bunker-closed.png): frühere 2392 × 1080-Gerätebilder, vier kleine Crewfiguren und alter Aktions-/Materialstand. Sie zeigen weder die aktuelle Crewleiste noch Miras heutigen Detail- und Rückweg.
- [Nothing, ältere Touchprüfung](../build/android/mobile-touch-captures/bunker-open.png): More offen im früheren `the-last-100-mobile-touch-qa.apk`, SHA-256 `c45c3b215061128b48e14af49f2f82c9dec4b4deb9c9eaf5d727294d19ec511b`. Der alte Gerätebefund und Build stehen im [Ausführungsziel](../../../../docs/THE_LAST_100_EXECUTION_GOAL.md). Er belegt Power-/Power-Balance-Bedienung, nicht den aktuellen Crew-Mira-Weg.
- Die Redmi-Auditbilder `29-crew-touch-start.jpg` bis `32-crew-more-return.jpg` im lokalen Auditordner `last100-full-audit-receipt-281506aa099f4b37b488699ed78d826f/redmi` dokumentieren den späteren Redmi-Weg; sie sind kein Nothing-Gerätebeleg.
- Die OpenGL-Aufnahmen `last100-mira-more-a8m7y2f_/mira-more-{page2,detail,back}.png` unter TEMP zeigen den Touch-/Fokustest bei simulierten 960 × 540 mit synthetischen Zuweisungen. Sie sind weder ein Android-Gerätetest noch ein Nachweis, dass Nothing physisch 16:9 darstellt.

## Ergebnisprotokoll

`Datum / Tester:` …  
`Gerät / Android / Auflösung / Skalierung:` …  
`Installiertes Paket / APK / SHA-256 / Verifikationsmethode:` …  
`Save-Herkunft / Tag / IDs und Posten / SHA-256 vor und nach:` …  
`Touchflächen und Messmethode:` …  
`Aufnahmen Ausgang / Detail / Rückkehr:` …  
`Ergebnis PASS / FAIL / nicht belegt; Abweichung und 3D-Verdeckung:` …
