---
title: Symbolleiste – Referenz
summary: Jede Schaltfläche der Symbolleiste in CivilCraft, was sie tut, ihre Taste und wann sie ausgegraut ist oder abgelehnt wird.
keywords: Symbolleiste, Schaltflächen, Befehle, Werkzeuge, Datei, Export, Geländemodell, Planung, Bearbeiten, Ansicht, Menü
from: 5f38e52c
---

Die Symbolleiste läuft oben in der App in sieben Gruppen: zuerst {{ui:Datei}}, {{ui:Bearbeiten}} und {{ui:Ansicht}}, dann {{ui:Exportieren}}, {{ui:Geländemodell}}, {{ui:Planung}} und {{ui:GIS}}. Jede Schaltfläche zeigt beim Darüberfahren ihren Hinweis und ihre Taste. In einem Layout mit Werkzeugzeilen, einer Werkzeugkiste oder Werkzeugsätzen stehen zuerst Datei, Bearbeiten, Ansicht und eine Gruppe {{ui:Arbeitsbereich}} (Tiefbau, Landschaft, Freileitungen); danach erscheinen nur die Werkzeuge des Arbeitsbereichs, in dem Sie sind.

## Datei

| Schaltfläche | Taste | Was sie tut |
|---|---|---|
| {{ui:Neu}} | keine | Beginnt ein leeres Projekt. Fragt zuerst, wenn es nicht gespeicherte Änderungen gibt. |
| {{ui:Öffnen}} | {{key:Mod+O}} | Öffnet eine Punktdatei (CSV, TXT), LandXML oder ein CivilCraft-Projekt. |
| {{ui:Speichern}} | {{key:Mod+S}} | Lädt das Projekt als `<name>.civilcraft` herunter. |

## Exportieren

| Schaltfläche | Taste | Was sie tut |
|---|---|---|
| {{ui:LandXML}} | keine | Lädt `<name>.xml` herunter: Punkte, Geländemodelle, Trassen, Längsschnitte und das Leitungsnetz als LandXML 1.2. „Noch nichts zu exportieren.“, wenn das Projekt leer ist. |
| {{ui:DXF}} | keine | Lädt `<name>.dxf` herunter: das Linienwerk des Plans als R12-DXF. |
| {{ui:PDF}} | {{key:Mod+P}} | Öffnet **Plan als PDF drucken**. „Noch nichts zu drucken.“, wenn das Projekt leer ist. |

## Geländemodell

| Schaltfläche | Taste | Was sie tut |
|---|---|---|
| {{ui:Bruchkante}} | {{key:B}} | Klicken Sie Vermessungspunkte der Reihe nach an, {{key:Enter}} beendet. Die Bruchkante übernimmt die Höhen der Punkte. |
| {{ui:Grenze}} | {{key:O}} | Klicken Sie die Ecken der äußeren Grenze an, {{key:Enter}} beendet. Ersetzt jede vorhandene Grenze. |

Beide sagen „Es gibt noch kein Geländemodell: Öffnen Sie zuerst Vermessungspunkte.“, wenn kein Geländemodell vorhanden ist.

## Planung

| Schaltfläche | Taste | Was sie tut |
|---|---|---|
| {{ui:Trasse}} | {{key:A}} | Klicken Sie die PIs der Reihe nach an, {{key:Enter}} beendet. |
| {{ui:Plateau}} | {{key:G}} | Klicken Sie die Ecken des Plateaus an, {{key:Enter}} beendet. Wie die Werkzeuge für das Geländemodell warnt es, wenn kein Geländemodell vorhanden ist; ein Plateau modelliert nur auf einem solchen. |
| {{ui:Rohre}} | {{key:P}} | Klicken Sie Bauwerke von oben nach unten an (klicken Sie ein vorhandenes an, um sich anzuschließen), {{key:Enter}} beendet. |
| {{ui:Längsschnitt}} | {{key:R}} | Zeigt oder verbirgt die Längsschnittansicht unter dem Plan. |

## Bearbeiten

| Schaltfläche | Taste | Was sie tut |
|---|---|---|
| {{ui:Rückgängig}} | {{key:Mod+Z}} | Macht die letzte Änderung rückgängig (bis zu 200). Ausgegraut, wenn es nichts rückgängig zu machen gibt. |
| {{ui:Wiederholen}} | {{key:Mod+Y}} | Wiederholt, was rückgängig gemacht wurde. Ausgegraut, wenn es nichts zu wiederholen gibt. |
| {{ui:Kopieren}} | {{key:Mod+C}} | Kopiert die ausgewählten Vermessungspunkte und legt sie als Punktzeilen in die Zwischenablage, die eine Tabellenkalkulation übernehmen kann. Ausgegraut, bis Punkte ausgewählt sind. |
| {{ui:Einfügen}} | {{key:Mod+V}} | Fügt Punkte ein: Sie folgen dem Zeiger, und ein Klick setzt sie mit Nummern ab, die kein anderer Punkt hat. In einer Tabellenkalkulation kopierte Punktzeilen werden ebenfalls eingefügt. |
| {{ui:Mehr}} | keine | Öffnet das folgende Menü. |

Das Menü {{ui:Mehr}}:

| Eintrag | Taste | Was er tut |
|---|---|---|
| {{ui:Ausschneiden}} | {{key:Mod+X}} | Kopiert die ausgewählten Punkte und löscht sie (ein Rückgängig-Schritt). |
| {{ui:Kopieren}} | {{key:Mod+C}} | Wie die Schaltfläche {{ui:Kopieren}}. |
| {{ui:Einfügen}} | {{key:Mod+V}} | Wie die Schaltfläche {{ui:Einfügen}}. |
| {{ui:An gleicher Position einfügen}} | {{key:Mod+Shift+V}} | Fügt die Punkte mit ihren eigenen Koordinaten ein, mit Nummern, die kein anderer Punkt hat. |
| {{ui:Duplizieren}} | {{key:Mod+D}} | Eine Kopie der ausgewählten Punkte folgt dem Zeiger; klicken Sie, wo sie hinkommt. Die Zwischenablage bleibt unberührt. |
| {{ui:Löschen}} | {{key:Delete}} | Löscht die ausgewählten Vermessungspunkte oder die ausgewählte Trasse, das Plateau, das Bauwerk (mit seinen Rohren), das Rohr oder den PVI. |
| {{ui:Alle Punkte auswählen}} | {{key:Mod+A}} | Wählt jeden Vermessungspunkt aus. |
| {{ui:Auswahl aufheben}} | {{key:Esc}} | Hebt die Auswahl auf. |

Ein Eintrag, der jetzt nicht wirken kann, ist ausgegraut, und sein Hinweis sagt, warum. Einzelheiten: [Vermessungspunkte auswählen, kopieren und einfügen](topic:copy-paste-points).

Rückgängig umfasst Änderungen an der Planung, an den Einstellungen des Geländemodells und an den Vermessungspunkten (Einfügen, Ausschneiden, Duplizieren, Löschen). Nicht umfasst werden Anzeigeeinstellungen; das Öffnen oder Importieren einer Datei leert den Verlauf.

## GIS

| Schaltfläche | Taste | Was sie tut |
|---|---|---|
| {{ui:Koordinaten}} | keine | Öffnet den Dialog **Koordinatensystem**: Sagen Sie, in welchem System das Projekt liegt, oder verwenden Sie Gelände- oder lokale Koordinaten. Siehe [Das Koordinatensystem des Projekts festlegen](topic:coordinate-systems) und [Gelände- und lokale Koordinaten](topic:ground-and-local-coordinates). |
| {{ui:Importieren}} | keine | Importiert GIS-Daten: Shapefiles, GeoJSON, GeoPackage, Höhenraster und LiDAR. Siehe [GIS-Daten importieren](topic:gis-import). |
| {{ui:Exportieren}} | keine | Exportiert Bestandsdaten für eine GIS-Abteilung. Siehe [Bestandsdaten für GIS exportieren](topic:gis-export). |
| {{ui:Analysieren}} | keine | Öffnet das Analysefeld für GIS: Puffer, Überlagerung, räumliche Verknüpfung, Auswahl nach Attribut, Messen. Siehe [GIS-Ebenen analysieren](topic:gis-analysis). |
| {{ui:Attributtabelle}} | keine | Unter Geländemodell › Mehr. Öffnet die Attributtabelle einer GIS-Ebene: sortieren, filtern, auswählen, bearbeiten, Felder hinzufügen, berechnen, als CSV speichern. Siehe [Mit der Attributtabelle einer Ebene arbeiten](topic:gis-table). |
| {{ui:Karte}} | keine | Öffnet den Dialog **Kartenebenen**: ein georeferenziertes Bild oder Kartenserver, die Sie hinzufügen, unter dem Plan gezeichnet. Siehe [Kartenebenen unter dem Plan anzeigen](topic:map-layers). |

Die GIS-Werkzeuge laden beim ersten Gebrauch einer dieser Schaltflächen, beim Öffnen einer GIS-Datei oder beim Öffnen eines Projekts, das ein Koordinatensystem oder GIS-Ebenen hat.

## Ansicht

| Schaltfläche | Taste | Was sie tut |
|---|---|---|
| {{ui:Wählen}} | {{key:V}} oder {{key:Esc}} | Klicken, um Trassen, Plateaus, Bauwerke, Rohre und Punkte auszuwählen ({{key:Shift}} und ein Klick oder ein Ziehen fügt Punkte hinzu); ziehen Sie Griffe, um PIs, Plateauecken und Bauwerke zu verschieben. |
| {{ui:Einpassen}} | {{key:F}} | Zoomt den Plan so, dass Geländemodell, Punkte, Trassen und Plateaus sichtbar sind (in der 3D-Ansicht: zeigt alles). |
| {{ui:3D}} | {{key:D}} | Zeigt das Gelände in 3D über dem Plan oder führt zurück zum Plan. Die Leiste über der 3D-Ansicht legt Blickwinkel, Überhöhung, Färbung und Sichtbares fest und exportiert GLB oder OBJ. Siehe [Das Gelände in 3D anzeigen](topic:site-3d). |

## Schaltflächen in den Bereichen

| Schaltfläche | Wo | Was sie tut |
|---|---|---|
| {{ui:Beispielgelände öffnen}} | Das Feld auf einem leeren Plan | Lädt die Beispielvermessung (braucht eine Verbindung, sofern CivilCraft nicht für die Offline-Nutzung gespeichert ist) |
| {{ui:Die Grenze entfernen}} | Linker Bereich, Geländemodell | Entfernt die äußere Grenze |
| {{ui:Gezeichnete Bruchkanten entfernen}} | Linker Bereich, Geländemodell | Entfernt jede mit dem Werkzeug gezeichnete Bruchkante (nicht die Bruchkantengruppen) |
| {{ui:Geländemodell aus den Punkten neu erstellen}} | Linker Bereich, Geländemodell (nur Geländemodell aus LandXML) | Verwirft das LandXML-TIN und baut aus den Punkten neu; kann nicht rückgängig gemacht werden |
| {{ui:Vom Gelände aus beginnen}} | Rechter Bereich, Trasse | Beginnt einen Entwurfslängsschnitt mit einem PVI auf dem Gelände an jedem Ende |
| {{ui:Längsschnittansicht}} | Rechter Bereich, Trasse | Öffnet die Längsschnittansicht für diese Trasse |
| {{ui:PVIs hinzufügen}} | Längsschnittleiste | Während gedrückt, fügt ein Klick im Längsschnitt einen PVI hinzu |
| {{ui:Jede Sohle nach den Regeln festlegen}} | Rechter Bereich, Leitungsnetz | Legt die Sohlen jedes Rohres nach den Regeln fest |
| {{ui:Seine Sohlen nach den Regeln festlegen}} | Rechter Bereich, Rohr | Legt die Sohlen dieses Rohres nach den Regeln fest |
