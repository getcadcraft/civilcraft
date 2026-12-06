---
title: Den Plan als DXF exportieren
summary: Schreiben Sie das Linienwerk des Plans als R12-DXF auf benannte Layer, mit Höhenlinien auf ihren Höhen und Bruchkanten in 3D, für jedes CAD-Programm.
keywords: dxf, dwg, cad, Export, Linienwerk, r12, 2000, 2004, 2007, 2010, 2013, 2018, Layer, Höhenlinien, Zeichnungsaustausch, Kartenhintergrund, Hintergrund
from: 34849cc2
---

{{ui:DXF}} schreibt, was der Plan zeigt, als DXF-Datei im Format R12, der Version, die jedes CAD-Programm öffnet. Wenn Sie AutoCAD oder Civil 3D verwendet haben, öffnen oder einfügen Sie sie wie jede andere DXF-Datei.

## Exportieren

1. Richten Sie den Plan so ein, wie Sie die Zeichnung wollen: Wählen Sie unter **Anzeige** das Geländemodell (bestehend oder geplant), das Höhenlinienintervall und was eingeschaltet ist (Höhenlinien, Beschriftungen, Punkte, Punktbeschriftungen, Dreiecke, Bruchkanten, Rand des Geländemodells, Rohre, Gefällepfeile).
2. Klicken Sie in der Gruppe **Exportieren** auf {{ui:DWG/DXF}} und wählen Sie {{ui:DXF (R12, Text) — die einfache Austauschdatei}}, dann {{ui:Herunterladen}}.
3. Der Browser lädt `<name>.dxf` herunter. Die Statusleiste meldet zum Beispiel: „R12-DXF exportiert: 2.140 Objekte; Beschriftungen bemessen für 1 = 40'. Stufen werden nicht exportiert.“

Koordinaten werden in Ihren Projekteinheiten geschrieben, mit ihren echten Werten (Koordinaten des Landeskoordinatensystems bleiben wie sie sind). Nichts wird skaliert oder verschoben.

## Was in der Datei ist

| Element | DXF-Objekt | Layer |
|---|---|---|
| Nebenhöhenlinien und Haupthöhenlinien | 2D-Polylinien auf ihrer Höhe | C-TOPO-MINR, C-TOPO-MAJR |
| Höhenlinienbeschriftungen | Text | C-TOPO-TEXT |
| Dreiecke | Polylinien | C-TOPO-TINN |
| Bruchkanten und Begrenzung | 3D-Polylinien | C-TOPO-BRKL |
| Rand des Geländemodells | Polylinien | C-TOPO-BNDY |
| Gefällepfeile | Polylinien | C-TOPO-SLOP |
| Vermessungspunkte und ihre Beschriftungen | Punkte (mit Höhe), Text | V-NODE, V-NODE-TEXT |
| Linien aus Linienschlüsseln | 3D-Polylinien | V-NODE-LINE |
| Trassenachsen | Linien und Bögen | C-ROAD-CNTR |
| Stationsstriche und Beschriftungen | Polylinien, Text | C-ROAD-STAN |
| Korridorkanten | Polylinien | C-ROAD-CORR |
| Schnittlinien | Polylinien | C-ROAD-SCTN |
| Plateaus, Böschungslinien, Böschungslinien für Hänge | Polylinien | C-GRAD-PADS, C-GRAD-DAYL, C-GRAD-SLOP |
| Feature-Linien | 3D-Polylinien (Bögen als Stücke innerhalb 0.01; siehe [Feature-Linien](topic:feature-lines)) | C-GRAD-FEAT |
| Schleppkurven | Polylinien, Text | C-ROAD-SWPT |
| Rohre, Bauwerke, Beschriftungen | Polylinien, Text | C-STRM-PIPE, C-STRM-STRC, C-STRM-TEXT |
| Rohre und Bauwerke mit Problemen | Polylinien | C-STRM-PROB |

Jeder Layer hat eine Farbe. Die vollständige Liste steht unter [Plan-Layer](topic:plan-layers).

## Beschriftungsgröße

Text braucht eine Größe in Zeichnungseinheiten. CivilCraft bemisst Beschriftungen für den Maßstab, in dem der ganze Plan auf ein Tabloid-Blatt (Fuß) oder ein A3-Blatt (Meter) passt, und nennt den Maßstab in der Statusmeldung. Wenn Sie in Ihrem CAD-Programm in einem anderen Maßstab plotten, skalieren Sie den Text dort.

## Was nicht exportiert wird

- Höhenstufen (nur auf dem Bildschirm).
- Die Längsschnittansicht. Längsschnitte gehen als LandXML hinaus, nicht als Zeichnung.
- Das Geländemodell selbst als 3D-Objekt. Verwenden Sie LandXML für das TIN oder schalten Sie {{ui:Dreiecke}} ein, um seine Kanten als Linienwerk zu erhalten.
- Alles, was Sie unter **Anzeige** ausgeschaltet haben.
- Konstruktionselemente (gestrichelte Entwurfslinien), es sei denn, Sie setzen im Exportdialog den Haken bei {{ui:Konstruktionselemente einbeziehen}}.

## DWG

{{ui:DWG/DXF}} schreibt dasselbe Linienwerk auch als DWG-Zeichnung. Sein Dialog fragt nach dem **Format**: DXF oder DWG von 2000, 2004, 2007, 2010, 2013 oder 2018. 2000 öffnet fast jedes CAD-Programm, alt wie neu; wählen Sie ein neueres Format, wenn die Person, die die Zeichnung bekommt, danach fragt. Ihre Wahl wird in diesem Browser gemerkt.

1. Klicken Sie in der Gruppe **Exportieren** auf {{ui:DWG}}.
2. Wählen Sie das **Format** und klicken Sie auf **DWG herunterladen**.
3. Der Browser lädt `<name>.dwg` herunter. Die Statusleiste meldet, was hineinkam, zum Beispiel „DWG exportiert (Format 2018): 12 Polylinien, 40 Beschriftungen auf 9 Layern“.

Die DWG hat dieselben Layer, Farben, Höhenlinien (als Polylinien auf ihrer Höhe), 3D-Bruchkanten, Beschriftungen und Punkte wie die DXF, in denselben Koordinaten. Layernamen, die eine DWG nicht halten kann, werden geändert, und die Statusmeldung sagt es. CivilCraft schreibt DWG mit eigenem Code, sodass nichts Ihren Computer verlässt.

### Kartenlayer in der DWG

Eine DWG-Zeichnung kann kein Bild in sich enthalten: CAD-Programme zeigen ein Bild, das neben der Zeichnung liegt. Wenn Kartenlayer angezeigt werden, bietet der Dialog **Kartenlayer als Bild neben der Zeichnung** an. Mit gesetztem Haken ist der Download eine `.zip`-Datei mit `<name>.dwg`, `<name>-map.png` (die Kartenlayer über der ganzen Zeichnung, bis zu 4.096 Pixel breit) und `<name>-map.pgw` (ihrer Georeferenzdatei für GIS-Programme). Die Zeichnung zeigt das Bild als Bild auf dem Layer G-MAP-IMAG, an Ort und Stelle. Entpacken Sie die Dateien in einen Ordner und halten Sie sie zusammen.
