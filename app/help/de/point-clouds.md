---
title: Punktwolken von Drohne oder Scanner
summary: Mit dem Add-on Punktwolken eine LAS-, LAZ-, E57- oder PLY-Datei (oder ein anderes Scanformat) mit Millionen Punkten öffnen, alles ansehen, bereinigen, in Gelände, Vegetation und Gebäude sortieren, daraus Gelände, Höhenlinien und Volumen erstellen und das Gelände als bearbeitbares Gelände an BimCraft senden.
keywords: Punktwolke, las, laz, e57, ply, pcd, ptx, xyz, pts, Gelände an BimCraft senden, Gelände, Drohne, Photogrammetrie, ReCap, Lidar, Scan, Boden, klassifizieren, Rauschen, Haufwerk, Volumen, Abtrag und Auftrag, Höhenlinien, Bruchkante, Eye-Dome, Orthomosaik, Ortho, Auflegen, Kartenebene, LAS exportieren, LAZ exportieren, komprimieren
from: ea014091
---

Die meisten brauchen das nicht, daher ist es ein Add-on. Schalten Sie {{ui:Punktwolken}} unter Einstellungen › Add-ons ein; in der rechten Seitenleiste erscheint eine Registerkarte {{ui:Punktwolken}}. Die Datei wird in Ihrem Browser gelesen und in Kacheln zerlegt, die im eigenen Speicher des Browsers (oder in einem Ordner Ihrer Wahl) abgelegt werden. **Nichts wird hochgeladen.**

:::warning
Alles, was diese Registerkarte meldet, ist eine Zahl aus Ihren Daten, kein Zertifikat. Sie wurde an einem erfundenen Gelände getestet, noch nicht an einer echten Drohnenvermessung: Lesen Sie die ersten Ergebnisse mit Vorsicht und teilen Sie uns mit, was Sie feststellen. Die verantwortliche Fachperson entscheidet, was Gelände, Höhenlinien und Volumen wert sind.
:::

## Eine Wolke öffnen

Unter {{ui:Wolke öffnen}} wählen Sie eine Punktwolken- oder Scandatei: LAS, LAZ, E57, PLY, OBJ, USDZ, GLB, PCD, PTX, XYZ oder PTS. Eine E57-Datei wird Seite für Seite gelesen, und alle ihre Punkte bleiben erhalten, keiner wird ausgedünnt; eine PLY-Datei (ASCII oder binär) wird genauso gelesen wie die übrigen. Ein Netzformat (OBJ, USDZ, GLB) wird als Netz gelesen, mit Punkten auf seiner Oberfläche; die Registerkarte sagt, wie weit sie voneinander entfernt sind. Die Registerkarte sagt, wie viele Punkte sie enthält, ihr Koordinatensystem und ihre Einheiten und wie viel Platz ein Aufbau braucht; drücken Sie {{ui:Wolke aufbauen}}. Ein Aufbau kann angehalten und mit {{ui:Fortsetzen}} weitergeführt werden (wählen Sie dazu dieselbe Datei erneut). Die Datei wird nie verändert. Eine Datei mit 100 Millionen Punkten baut sich auf einer Workstation in Minuten auf und braucht etwa so viel Platz wie die Datei selbst.

Unter {{ui:Wolken auf diesem Computer}} öffnen oder entfernen Sie eine Wolke. {{ui:Wolken in einem Ordner speichern…}} (Chrome, Edge und die Studio-App) behält die Kacheln in einem Ordner Ihrer Wahl, zum Beispiel einem Ordner „CadCraft-Wolken“ in Dokumente, sodass eine 10-GB-Wolke nicht in den Speicher des Browsers passen muss; Wolken, die früher aufgebaut wurden, bleiben, wo sie aufgebaut wurden. Der Browser fragt nach einem Neustart erneut nach der Berechtigung: Drücken Sie {{ui:Den Ordner … erneut verwenden}}.

## Sie ansehen

{{ui:In 3D ansehen}} zeichnet die Wolke aus groben Kacheln und verfeinert sie beim Näherkommen, höchstens {{ui:Meiste gezeichnete Punkte}} auf einmal (2,5 Millionen; 500 Tausend auf einem Telefon). Färben Sie nach der eigenen Farbe der Datei, nach Höhe, Klasse, Intensität oder Residuum. {{ui:Eye-Dome-Beleuchtung}} schattiert Kanten nach Tiefe, sodass die Form ohne Normalen lesbar wird (auf einem Telefon aus); {{ui:Punkte werden mit der Entfernung kleiner}} macht ferne Punkte kleiner und nahe größer; {{ui:Punktgröße}} legt die Größe fest. Der Plan zeigt die Wolke als Raster unter Ihrer Zeichnung und **verfeinert sich, wenn Sie in einen Teil davon hineinzoomen**.

## Bereinigen

Unter {{ui:Bereinigen}} zeichnen Sie ein Lasso, ein Rechteck oder ein Polygon im Plan (oder in 3D aus der Draufsicht: In 3D wird der Umriss senkrecht nach unten übernommen, daher ist er nur von oben genau). Die Registerkarte zeigt, wie viele Punkte darin liegen, **bevor** Sie anwenden: {{ui:Diese Punkte löschen}}, {{ui:Ihre Klasse ändern}}, {{ui:Gelöschte Punkte wiederherstellen}} oder {{ui:Auf diese Grenze zuschneiden}}. {{ui:Rückgängig}} und {{ui:Wiederholen}} gehen das Bearbeitungsprotokoll entlang; die Datei selbst wird nie verändert. {{ui:Rauschfilter…}} markiert einzelne Ausreißer als tiefe Punkte (Klasse 7) oder hohes Rauschen (Klasse 18).

## Sortieren

{{ui:Gelände finden}} arbeitet Kachel für Kachel und markiert Gelände (Klasse 2) und tiefe Punkte; die Toleranz beträgt 0,15 m, oder 0,08 m mit dem Schalter für Vermessungsgenauigkeit. Es meldet Kachelnähte, die nicht übereinstimmen. {{ui:Vegetation und Gebäude klassifizieren}} markiert danach niedrige, mittlere und hohe Vegetation sowie Gebäude anhand der Höhe über dem Gelände und der Ebenheit der Umgebung. Es gibt kein maschinelles Lernen; daher kann ein flaches Dach einer Hütte unter Bäumen falsch sein: Sehen Sie nach.

## Gelände, Höhenlinien, Bruchkanten

{{ui:Gelände aufbauen}} erstellt das Bestandsgelände aus den Geländepunkten und fügt es dem Projekt auf dieselbe Weise hinzu wie ein LAS-Import (ein Rückgängig-Schritt). Danach vergleicht es die Punkte damit: den Mittelwert, den quadratischen Mittelwert (RMS), das 95. Perzentil, den Anteil innerhalb der Toleranz und die zehn Stellen, die am stärksten abweichen, jede mit {{ui:Dorthin gehen}}. Färben Sie nach {{ui:Verbesserung}}, um zu zeigen, wo Gelände und Wolke nicht übereinstimmen. Das Gelände ergibt aus einer E57- oder PLY-Datei dasselbe wie aus einer LAS-Datei mit denselben Punkten.

## Das Gelände an BimCraft senden

Nach {{ui:Gelände aufbauen}} erscheint die Schaltfläche {{ui:Gelände an BimCraft senden}}. Drücken Sie sie: Das Gelände des Projekts wird über die Grundstücksverbindung an BimCraft gesendet (sie startet die Verbindung und öffnet BimCraft, wenn noch keine besteht, und sendet das neueste Gelände, wenn eine besteht). BimCraft übernimmt es als sein Gelände, das Sie dort anschließend bearbeiten können: Plateaus, Befestigungen und Geländebereiche, die Sie in BimCraft hinzufügen, bleiben erhalten, wenn ein neueres Gelände eintrifft. Die übrigen Grundstücksobjekte, die Sie synchron halten können, sind beschrieben unter [Ein Grundstück in CivilCraft und BimCraft](topic:site-link). Die Seite von BimCraft zum Gelände steht unter [Gelände](app:bimcraft/terrain).

Eine **Bruchkante** (ein Bordstein, Graben oder eine Böschungskante) wird an der Wolke aufgenommen: {{ui:Bruchkante an der Wolke wählen}} in der 3D-Ansicht übernimmt bei jedem Klick den nächsten gezeichneten Punkt, und {{ui:Bruchkante im Plan wählen}} übernimmt bei jedem Klick den nächsten Wolkenpunkt (zuerst das Gelände); ein Doppelklick oder {{key:Enter}} beendet die Linie. Der nächste {{ui:Gelände aufbauen}}-Schritt verwendet sie. {{ui:Höhenlinien anzeigen}} zeichnet die Höhenlinien über die Wolke in einem kleinen Bild und legt den Abstand des Projekts fest.

## Volumen

{{ui:Haufwerk-Volumen…}} berechnet das Volumen der Oberfläche über einer Basis innerhalb einer Grenze, die Sie zeichnen. Zeichnen Sie die Grenze auf ebenem Gelände um den Haufen und wählen Sie die Basis: den tiefsten Grenzpunkt, eine Ebene, eine glatt gekrümmte Basis, eine Oberfläche durch die Grenze oder eine Höhe, die Sie eintippen. Auf geneigtem oder gekrümmtem Gelände verwenden Sie die Ebene oder die gekrümmte Basis; der tiefste Punkt liest zu hoch. Grenzpunkte, die über die übrigen hinausragen (ein Baum auf der Linie), werden aus der Basis ausgelassen. {{ui:Flug zu Flug}} ergibt Abtrag und Auftrag zwischen zwei Wolken. Beide können als CSV gespeichert werden.

## Orthomosaik

Unter {{ui:Orthomosaik (Bild von oben)}} wählen Sie das Orthomosaik der Drohne zusammen mit seiner Georeferenzdatei und seiner `.prj`-Datei, sofern vorhanden: ein GeoTIFF oder ein PNG oder JPEG. Es wird zu einer **Kartenebene** des Projekts, sodass der Plan es unter Ihrer Zeichnung zeigt, und die 3D-Ansicht (Färbung {{ui:Karte}}) legt es auf das aufgebaute Gelände, daher zuerst {{ui:Gelände aufbauen}}. Die Registerkarte sagt, wie viel der Wolke das Bild abdeckt, und warnt, wenn es keine abdeckt: Die übliche Ursache ist ein anderes Koordinatensystem, daher geben Sie die `.prj`-Datei mit an. Ist keine `.prj` vorhanden, fragt das Programm, wo die Koordinaten liegen. Das Bild wird in der Projektdatei gespeichert; ein GeoTIFF über 200 MB wird abgelehnt, und ein sehr großes Mosaik wird auf 16 Megapixel verkleinert. Schneiden Sie daher bei einer großen Vermessung das Mosaik vorher auf das Grundstück zu.

## Export

{{ui:Exportieren}} schreibt die bereinigte, klassifizierte Wolke als neue Datei (alle Punkte, die bereinigten Klassen oder nur das Gelände). Wählen Sie unter {{ui:Dateityp}}:

- **LAS 1.4 (nicht komprimiert)**: Punktformat 6, oder 7 mit Farbe.
- **LAZ (komprimiert)**: dieselben Punkte verlustfrei komprimiert, sodass jeder Punkt genau wieder herauskommt. Sie wird als Punktformat 0 geschrieben, oder 2 mit Farbe, in einer LAS-1.4-Datei. An dem erfundenen 300-m-Gelände war die LAZ-Datei etwa ein Fünftel so groß wie die LAS-1.4-Datei. Die LAZ-Formate 0 und 2 enthalten nur die Klassen 0 bis 31: Ein Punkt mit höherer Klasse wird mit einer Meldung abgelehnt; exportieren Sie diese Wolke daher als LAS 1.4.

Die LAZ-Datei wird vom eigenen Kompressor von CadCraft geschrieben, der aus der veröffentlichten LAZ-Spezifikation entstand. Wir haben geprüft, dass unser eigener Leser und zwei unabhängige LAZ-Leser (laz-perf, das die App zum Öffnen von LAZ-Dateien verwendet, und laspy mit lazrs) jeden Punkt genau zurücklesen, und dass LAZ-Dateien, die laspy erstellt, beim erneuten Schreiben ihrer Punkte Byte für Byte gleich herauskommen. Andere Programme wurden noch nicht getestet; wenn eines eine Datei nicht öffnet, teilen Sie uns mit, welches.

Wenn der Browser eine Datei während des Schreibens schreiben kann, wählen Sie die Datei zuerst; eine sehr große Wolke wird dann Kachel für Kachel in sie geschrieben, statt im Speicher gesammelt zu werden. Andernfalls wird die Datei gesammelt und heruntergeladen, was bis zu einigen hundert Megabyte in Ordnung ist.

## Was es nicht tut

Es öffnet eine Datei nach der anderen (mehrere Dateien eines Fluges werden nicht zusammengefügt), es projiziert eine Wolke nicht neu (das Koordinatensystem des Projekts und Meter werden vorausgesetzt), es liest keine RCP- oder RCS-Dateien von Autodesk, es erstellt aus Fotos keine Geländeoberfläche und es findet keine Masten, Bordsteine oder Rohre von selbst.
