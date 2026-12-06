---
title: Versorgungsnetze und OpenStreetMap
summary: Leitungen für Wasser, Schmutzwasser, Regenwasser, Gas, Strom und Telekommunikation mit Material, Größe, Überdeckung und Eigentümer; OpenStreetMap-Daten aus einer Overpass-JSON-Datei; Kreuzungen, Grabenquerschnitte und Volumen; Dienstebenen in DWG, DXF und PDF; IFC-Rohr- und Kabelabschnitte.
keywords: Versorgung, Versorgungsnetz, Netz, OSM, OpenStreetMap, Overpass, Rohr, Kabel, Gas, Schmutzwasser, Regenwasser, Telekommunikation, Strom, Wasser, Hydrant, Schacht, Graben, Kreuzung, Freiraum, Überdeckung, Tiefe, DWG, IFC, georeferenziert, Layer
from: 037b88b8
---

Zeichnen Sie die erdverlegten Leitungen eines Geländes als ein Netz je Dienst, prüfen Sie, wo sie sich kreuzen, und geben Sie sie als Zeichnungsebenen und als IFC aus.

## Leitungen anlegen

Öffnen Sie **Geländemodell, Mehr, Versorgungsnetze...** (auf einem Menüband: die Registerkarte {{ui:Entwässerung und Versorgung}}, Gruppe {{ui:Versorgung}}).

- **Eine Leitung aus der Auswahl machen** wandelt die gewählte Trasse, Feature-Linie oder das gewählte Rohr in eine Leitung des gewählten Dienstes um. Füllen Sie danach in der Tabelle Material, Größe (mm), Überdeckung (die Tiefe bis zur Oberkante des Rohres oder Kabels) und Eigentümer aus.
- **OpenStreetMap-Daten lesen** liest eine von Ihnen gespeicherte Overpass-JSON-Datei (eine Abfrage mit `out geom;`). Das Projekt braucht zuerst ein Koordinatensystem, weil OpenStreetMap-Positionen Breiten- und Längengrade sind. Rohrleitungen (nach Stoff), unterirdische Strom- und Telekommunikationskabel, Hydranten, Schächte und Regenwasserkanäle werden gelesen; alles andere wird gezählt, als weggelassen angegeben und in der Meldung genannt. Freileitungen werden weggelassen.
- **Die OpenStreetMap-Karte hinzufügen** legt die OpenStreetMap-Karte unter den Plan. Sie wird nur gezeichnet, wenn Kartenebenen aus dem Internet in den Einstellungen eingeschaltet sind.

## Prüfungen und Ausgaben

- **Kreuzungen**: Leitungen verschiedener Dienste, die sich im Plan kreuzen, werden mit dem lichten Abstand dazwischen aufgelistet, wo es eine Geländeoberfläche gibt; das Minimum ist ein Platzhalter, den Sie festlegen, nicht der Wert einer Norm.
- **Graben**: Jede Leitung erhält einen Graben (Rohrgröße plus Freiraum auf jeder Seite, Böschungsneigung, Bettung) mit einem Volumen. Die Summe steht im Fenster und in der CSV.
- **Zeichnung**: Leitungen und Punkte liegen auf Dienstebenen (zum Beispiel U-WATR-RUN, U-POWR-RUN), sodass sie PDF, DXF und DWG erreichen.
- **IFC**: Leitungen gehen in den IFC-Export als Rohrabschnitte und Kabelabschnitte, mit Hydranten, Ventilen und Kammern, ein System je Dienst, im Koordinatensystem des Projekts.

## OpenStreetMap-Daten

OpenStreetMap-Daten sind urheberrechtlich geschützt durch die OpenStreetMap-Mitwirkenden und stehen unter der ODbL. Die Quellenangabe wird in die Zeichnung, die CSV und das IFC aufgenommen. Wenn Sie eine Datei mit OpenStreetMap-Daten weitergeben, behalten Sie die Quellenangabe bei und lesen Sie die Weitergabebedingungen der Lizenz.

## Was nicht getan wird

Leitungen werden noch nicht mit einem Werkzeug Punkt für Punkt im Plan gezeichnet, und Kreuzungen werden in der Längsschnittansicht noch nicht gezeichnet (die Berechnung ist vorhanden). Tiefen, Größen und Freiräume sind Platzhalter: Verwenden Sie die Zahlen Ihrer eigenen Norm.
