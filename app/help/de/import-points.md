---
title: Vermessungspunkte importieren
summary: Öffnen Sie eine CSV- oder Textpunktdatei, prüfen Sie die Spaltenreihenfolge im Dialog Punkte importieren, beheben Sie Zeilen, die nicht gelesen werden können, und sortieren Sie die Punkte in Gruppen.
keywords: Punkte importieren, csv, txt, pnezd, penzd, Punktdatei, Vermessung, Cogo-Punkte, Punktgruppen, Spalten, Hochwert, Rechtswert
from: 96460ef8
---

Eine Punktdatei ist eine Textdatei mit einem Punkt pro Zeile: Punktnummer, Hochwert, Rechtswert, Höhe und Beschreibung in beliebiger Reihenfolge, durch Kommas, Tabs, Semikola oder Leerzeichen getrennt. CivilCraft liest sie im Browser und baut sofort ein Geländemodell daraus.

## Bevor Sie anfangen

- Kennen Sie die Spaltenreihenfolge der Datei, wenn Sie können (PNEZD und PENZD sehen für einen Computer gleich aus).
- Kennen Sie ihre Einheiten. CivilCraft rechnet nicht um: Stellen Sie **Einheiten** im linken Feld passend zur Datei ein (siehe [Einheiten, Stationen und Zahlenformate](topic:units-and-stations)).
- Koordinaten können groß sein (Hochwerte und Rechtswerte im Gauß-Krüger-System in Millionen sind in Ordnung).

## Die Datei importieren

1. Klicken Sie in der Werkzeugleiste auf {{ui:Öffnen}} oder drücken Sie {{key:Mod+O}} und wählen Sie die Datei. Sie können sie auch auf den Plan ziehen.
   Der Dialog **Punkte importieren** öffnet sich mit dem Dateinamen, einer Liste **Spalten**, die auf {{ui:Erkennen}} steht, einer Zusammenfassungszeile und den ersten sechs Punkten.
2. Lesen Sie die Zusammenfassungszeile. Sie sagt, wie viele Punkte gelesen wurden, in welcher Spaltenreihenfolge, wie diese Reihenfolge gefunden wurde und was die Spalten trennt. Die drei Arten, die Reihenfolge zu finden:
   - „aus der Kopfzeile“: Die erste Zeile benennt die Spalten (Punkt, Hochwert, Rechtswert, Höhe, Beschreibung oder X, Y, Z …). Das ist am sichersten.
   - „wie gewählt“: Sie haben eine Reihenfolge unter **Spalten** gewählt.
   - „aus der Spaltenzahl und Ihrer Einstellung für Punktzeilen (PNEZD) geraten – prüfen Sie, ob Hoch- und Rechtswert nicht vertauscht sind“: Es gab keine brauchbare Kopfzeile. Wenn Ihre Dateien meist zuerst den Rechtswert haben, stellen Sie **Punktzeilen** unter den [CivilCraft-Einstellungen](topic:settings) auf P, E, N, Z, D.
3. Prüfen Sie die Vorschautabelle. Ihre Spalten lauten immer **Punkt**, **Hochwert**, **Rechtswert**, **Höhe**, **Beschreibung**, welche Reihenfolge die Datei auch hat. Hoch- und Rechtswerte eines echten Geländes sind meist deutlich verschieden groß: Wenn sie vertauscht wirken, war das Raten falsch.
4. Ist die Reihenfolge falsch, wählen Sie die richtige unter **Spalten** (zum Beispiel {{ui:PENZD — Punkt, Rechtswert, Hochwert, Höhe, Beschreibung}}). Die Zusammenfassung und die Vorschau aktualisieren sich sofort.
5. Schauen Sie unter der Vorschau nach **Nicht gelesene Zeilen**. Jede Zeile nennt die Zeilennummer der Datei, den Grund und den Anfang der Zeile. Siehe [Zeilen, die nicht gelesen werden](topic:import-points#rows-that-are-not-read).
6. Klicken Sie auf {{ui:Importieren}}.
   Die Punkte erscheinen im Plan, die Ansicht zoomt auf sie, und das Geländemodell wird gebaut. Die Statusleiste sagt zum Beispiel: „276 Punkte aus site.csv importiert; Geländemodell: 546 Dreiecke.“

Hatte das Projekt noch keinen Namen, übernimmt es den Namen der Datei.

## Punkten einen zweiten Messwert geben

Enthält die Datei nach den Punktspalten eine Spalte mit einer weiteren Zahl, die an jedem Punkt gemessen wurde (eine Tiefe, eine Dicke, eine Höhenlage), zeigt der Dialog unter **Spalten** den Eintrag **Zweiter Messwert (für Kokriging)**. Er steht zunächst auf {{ui:Keine}}: Nichts wird geraten. Wählen Sie die Spalte (benannt nach der ersten Zeile der Datei, wenn es eine gibt), und die Zusammenfassung ergänzt, wie viele Punkte einen Messwert tragen und wie viele keinen hatten, der eine Zahl ist (eine leere Zelle oder ein Wort). Der Messwert wird bei jedem Punkt behalten und nur von der Kontur-Methode **Kokriging** verwendet ([Höhenlinien](topic:contours)). Setzen Sie die Spalte nach der Beschreibung, durch Kommas, Tabs oder Semikola getrennt; bei Leerzeichen zwischen den Spalten muss die Beschreibung ein einziges Wort sein.

## Die Gruppen prüfen

Jeder Punkt gehört zu einer Gruppe, benannt nach dem **ersten Wort seiner Beschreibung**, in Großbuchstaben: „GRD“, „FL 12“ und „fl“ sind die Gruppen GRD, FL und FL. Punkte ohne Beschreibung kommen in „(keine Beschreibung)“.

1. Schauen Sie sich die Tabelle unter **Punkte** im linken Feld an: Gruppe, Anzahl der Punkte und eine Auswahl **Geländemodell**.
2. Jede Gruppe beginnt als {{ui:Punkte}}. Ändern Sie Fließlinien, Kanten von Fahrbahnen, Ober- und Unterkanten von Böschungen, Rücken und ähnlich codierte Linien auf {{ui:Bruchkante}}. Setzen Sie Gruppen, die das Gelände nicht formen sollen (Festpunkte, Baumkronen, oben gemessene Strommasten), auf {{ui:Ausgelassen}}.
3. Klicken Sie mit {{ui:Wählen}} einen Punkt im Plan an, um seine Nummer, Koordinaten, Höhe, Beschreibung und Gruppe im rechten Feld zu sehen.

:::warning
Eine Bruchkantengruppe verbindet **alle** ihre Punkte zu **einer** Linie, in Punktnummernfolge. Das funktioniert, wenn jede codierte Linie mit ihrem eigenen Code in Folge gemessen wurde. Zwei getrennte Fließlinien, beide mit „FL“ codiert, werden zu einer Linie, die zwischen ihnen hin- und herzickzackt. Haben Sie gemeinsame Codes, verwenden Sie stattdessen das Werkzeug {{ui:Bruchkante}}, um die Punkte jeder Linie anzuklicken (siehe [Geländemodell aufbauen und verfeinern](topic:build-surface)).
:::

## Zeilen, die nicht gelesen werden

| Angezeigter Grund | Was er bedeutet | Was zu tun ist |
|---|---|---|
| „Hoch- oder Rechtswert ist keine Zahl“ | Eine Koordinatenspalte enthält Text | Prüfen Sie die Spaltenreihenfolge oder eine verirrte Textzeile mitten in der Datei |
| „Höhe ist keine Zahl“ | Die Höhenspalte enthält Text | Falsche Spaltenreihenfolge oder eine Beschreibung in der Höhenspalte |
| „keine Punktnummer“ | Die Punktspalte ist leer | Nummerieren Sie den Punkt oder wählen Sie eine Reihenfolge ohne P (NEZD, NEZ …): Die Punkte werden dann 1, 2, 3 … nummeriert |
| „Punkt 12 kommt zweimal vor (der erste wird behalten)“ | Zwei Zeilen teilen sich eine Nummer | Nummerieren Sie eine davon in der Datei neu, wenn beide echte Messungen sind |
| „3 Spalten, erwartet 5 (PNEZD)“ | Die Zeile ist zu kurz | Eine abgebrochene Zeile oder die falsche Spaltenreihenfolge |

Ein Punkt ohne Höhe bleibt erhalten, wird aber nicht im Geländemodell verwendet. Die Angaben **Punkte** zeigen, wie viele Punkte eine Höhe haben.

Zeilen, die mit `#`, `;` oder `//` beginnen, sind Kommentare und werden übersprungen. Leere Zeilen werden übersprungen.

## Punkte ersetzen oder hinzufügen

Ein erneuter Import **ersetzt** alle Punkte; er fügt sie nicht hinzu. Ihre Trassen, Plateaus, Rohre, gezeichneten Bruchkanten und die Begrenzung bleiben. Der Rückgängig-Verlauf wird gelöscht, speichern Sie das Projekt also zuerst, wenn Sie die alten Punkte womöglich zurückwollen. Um zwei Dateien zusammenzuführen, verbinden Sie sie vor dem Import in einem Texteditor oder einer Tabellenkalkulation (achten Sie auf doppelte Punktnummern).

Punkte können in CivilCraft noch nicht verschoben, bearbeitet oder gelöscht werden. Korrigieren Sie sie in der Datei und importieren Sie erneut.

## Zugehöriges

- [Punktdateiformate](topic:point-file-formats): jede Spaltenreihenfolge und wie Kopfzeilen erkannt werden.
- [Geländemodell aufbauen und verfeinern](topic:build-surface).
