---
title: Höhenlinien, Höhen und Neigungen lesen
summary: Legen Sie das Höhenlinienintervall und die Haupthöhenlinien fest, zeigen Sie Höhenstufen, Gefällepfeile und Dreiecke und lesen Sie die Geländehöhen unter dem Zeiger ab.
keywords: Höhenlinien, Höhenlinienintervall, Haupthöhenlinien, Beschriftungen, Höhenstufen, Gefällepfeile, Dreiecke, Höhenpunkt, Oberflächenanalyse, Höhenanalyse, Neigungsanalyse
from: 41170ae7
---

Das Geländemodell wird mit Höhenlinien angezeigt, sobald es existiert. Alles in diesem Thema wird unter **Anzeige** im linken Feld eingestellt. Anzeigeeinstellungen ändern nur, was Sie sehen (und was Sie exportieren); sie sind keine Rückgängig-Schritte.

## Das Höhenlinienintervall festlegen

1. Wählen Sie unter **Anzeige** einen Wert bei **Höhenlinien alle**.
   - In Fuß: 0.25, 0.5, 1, 2, 5, 10 oder 20 ft.
   - In Metern: 0.1, 0.25, 0.5, 1, 2, 5 oder 10 m.
2. Wählen Sie **Haupt alle**: die 2., 4., 5. oder 10. Höhenlinie.
   Haupthöhenlinien werden stärker gezeichnet und mit ihrer Höhe beschriftet. Sie liegen auf ganzen Vielfachen des Haupthöhenabstands (bei 1-ft-Höhenlinien und jeder 5. als Haupthöhenlinie: 245, 250, 255 …).
3. Schalten Sie {{ui:Höhenlinienbeschriftung}} aus, wenn die Beschriftungen einen kleinen Plot überfüllen.

Ein neues Projekt beginnt mit 1 Einheit, wobei jede 5. Höhenlinie eine Haupthöhenlinie ist. Höhenlinien biegen sich an Bruchkanten; wenn sie quer über eine Fließlinie oder einen Rücken laufen, ist diese Linie noch keine Bruchkante (siehe [Geländemodell aufbauen und verfeinern](topic:build-surface)).

:::note
Höhenlinien werden nur gezeichnet, wenn es zwischen dem tiefsten und dem höchsten Punkt nicht mehr als 2.000 Stufen gibt. Bei einem Gelände mit viel Relief und einem sehr kleinen Intervall zeigt der Plan gar keine Höhenlinien: Wählen Sie ein größeres Intervall.
:::

## Die Höhenlinien glätten

Höhenlinien werden als gerade Stücke nachgezeichnet, eines über jedes Dreieck des Geländemodells, sodass sie an jeder Dreieckskante eine kleine Ecke bilden. **Glättung der Höhenlinien** unter **Anzeige** rundet diese Ecken ab:

- **Keine (gerade Stücke)**: die nachgezeichneten Linien wie sie sind. So zeigt es eine neue oder ältere Zeichnung.
- **Leicht**: Ecken etwas gerundet. Eine Linie wandert nie mehr als 10 % des Weges zur nächsten Höhenlinie und liegt nie weiter von ihrem geraden Stück entfernt als ein Sechstel der Länge dieses Stücks.
- **Stark**: ein fließender Bogen. Eine Linie wandert nie mehr als 25 % des Weges zur nächsten Höhenlinie und liegt nie weiter von ihrem geraden Stück entfernt als ein Drittel der Länge dieses Stücks.

Bei beiden Einstellungen schneidet eine geglättete Höhenlinie jede Dreieckskante weiterhin an derselben Stelle wie die nachgezeichnete, bleibt innerhalb des Dreiecks, das jedes Stück schneidet, und kann daher eine andere Höhenlinie nie schneiden oder berühren. Wo eine Höhenlinie eine Bruchkante oder die Begrenzung kreuzt, behält sie ihre scharfe Biegung. Die geglätteten Linien sind diejenigen, die geplottet und exportiert werden (DXF, DWG, PDF, GIS und 3D), mit mehr Eckpunkten als die nachgezeichneten Linien.

Glätten ändert nur die gezeichneten Linien. Höhen, Volumen, Längsschnitte und Querprofile werden weiterhin aus dem Geländemodell selbst gelesen. Eine Höhenlinie, die genau durch Vermessungspunkte verläuft (ein Punkt bei 250.00 auf der 250er-Höhenlinie), behält an jedem solchen Punkt eine kleine Ecke.

## Wie das Geländemodell hinter den Höhenlinien entsteht

Höhenlinien folgen dem Geländemodell, und das Geländemodell folgt der **Interpolationsmethode** unter **Geländemodell** im linken Feld. Die Voreinstellung, **Dreiecksvernetzung mit linearer Interpolation**, verbindet Ihre Punkte zu Dreiecken und behält jeden Punkt und jede Bruchkante genau bei. Die anderen Methoden passen zuerst ein reguläres Raster an die Punkte an (Kriging, minimale Krümmung, natürlicher Nachbar, inverse Distanz und andere), was zwischen den Punkten rundere Höhenlinien ergibt, aber nicht durch jeden Punkt exakt verläuft; der Oberflächenbericht unter **Geländemodell** sagt, wie weit das Ergebnis an Ihren Punkten daneben liegt.

**ABOS (Näherung durch Glättung)** ist eine der rasterbasierten Methoden. Sie hat zwei eigene Einstellungen: **Glätte** (0.5 zum Start; niedriger ist glatter) und **Genauigkeit** (1 zum Start: Das Geländemodell wird an Ihren Punkten auf 1 % der Höhenspanne des Geländes gebracht; geben Sie eine kleinere Zahl ein für eine genauere Anpassung). Kann sie die Genauigkeit mit dem vorhandenen Raster nicht erreichen, sagt der Oberflächenbericht es: Geben Sie einen kleineren **Rasterabstand** ein.

**Kokriging (die Höhe mit einer zweiten Messung gestützt)** ist ebenfalls eine rasterbasierte Methode. Sie ist für Gelände gedacht, bei dem an einigen Punkten eine zweite Zahl gemessen wurde (eine Tiefe, eine Dicke, eine Höhenlage), die der Höhe folgt: Wenn Sie Punkte aus Blöcken einer Zeichnung hinzufügen, können Sie ein Blockattribut als **Zweiter Messwert** des Punktes behalten (siehe [DWG- oder DXF-Zeichnung öffnen](topic:open-dwg-dxf)). Ein Punkt kann einen zweiten Messwert ohne jede Höhe tragen; ein solcher Punkt hilft nur der Schätzung und ist nie ein Geländepunkt. Die Methode verwendet ein sphärisches Modell für die Höhen, den zweiten Messwert und die Art, wie sich beide gemeinsam bewegen, und liefert im Oberflächenbericht die Kreuzkorrelation und die Anzahl der Punkte mit einem zweiten Messwert. Sie braucht einen zweiten Messwert an mindestens 8 Punkten und davon mindestens 8 mit einer Höhe; bei weniger oder keinen ist es Kriging, und der Oberflächenbericht sagt dies. Einen zweiten Messwert erhält ein Punkt aus einem Blockattribut (siehe oben), aus einer Spalte der Datei, die Sie importieren ([Eine Punktliste importieren](topic:import-points#give-points-a-second-reading)), oder er wird in das Feld **Zweiter Messwert** unter **Eigenschaften** eingetippt ([Punkte bearbeiten](topic:edit-points#change-a-points-values)); Punkte aus einer Vermessungsdatei ohne eine solche Spalte, aus einer Punktwolke oder aus einem Entwurfswerkzeug haben keinen. Folgt der zweite Messwert nicht der Höhe, ist Kokriging nicht besser als Kriging und kann etwas schlechter sein: Vergleichen Sie den quadratischen Mittelwert im Oberflächenbericht.

## Einen Bereich mit eigener Methode bauen

Eine Methode für das ganze Gelände ist der Anfang. Um einen Teil des Geländes anders zu bauen (Kriging in einem Teich, inverse Distanz an einem Hang), zeichnen oder wählen Sie einen geschlossenen Umriss, dann öffnen Sie bei nichts ausgewählt unter **Eigenschaften** **Zusammenführen und Beschneiden** und klicken auf {{ui:Geländebereich hinzufügen}}. Wählen Sie die **Form** und darunter die **Geländemethode innerhalb** für diesen Bereich sowie eigene **Potenz** oder **Glätte** und **Genauigkeit**, wo die Methode diese kennt (siehe [Zusammenführen und Beschneiden](topic:merge-and-clip#build-the-ground-inside-a-shape-a-different-way)).

Das Geländemodell wird überall mit der Methode für das ganze Gelände und nochmals mit der Methode des Bereichs gebaut; innerhalb des Randes des Bereichs gehen beide Ergebnisse über zwei Rasterschritte ineinander über, sodass es am Rand keinen Sprung im Geländemodell gibt. Der Rasterabstand ist der des ganzen Geländemodells. Der Oberflächenbericht hat eine Zeile für jeden Bereich und nennt die verwendete Methode. Der Anfang, {{ui:Wie bei der gesamten Oberfläche}}, baut den Bereich wie den Rest.

## Eine Höhe an beliebiger Stelle lesen

Bewegen Sie den Zeiger über den Plan. Die Statusleiste zeigt:

- **E** und **N** unter dem Zeiger
- **Gelände** und die Höhe des Bestandsgeländes dort, interpoliert im Dreieck unter dem Zeiger
- **Modelliert** und die geplante Höhe, wo ein Plateau oder ein Korridor das Gelände verändert hat
- „Außerhalb der Oberfläche“ außerhalb des Geländemodells

Um einen Vermessungspunkt genau abzulesen, wählen Sie {{ui:Wählen}} und klicken den Punkt an: Das rechte Feld zeigt seine Nummer, Rechtswert, Hochwert, Höhe, Beschreibung und Gruppe.

## Höhenstufen anzeigen

1. Setzen Sie den Haken bei {{ui:Höhenstufen}}.
   Das Geländemodell wird farbig gefüllt, von niedrig (blaugrün) bis hoch (ockerbraun). Unter den Kontrollkästchen listet eine Legende den Höhenbereich jeder Stufe.
2. Wählen Sie unter **Stufen** die Anzahl der Stufen: 5, 8, 10 oder 12. Die Stufen teilen den Bereich von der niedrigsten bis zur höchsten Höhe in gleiche Schritte.

Höhenstufen dienen nur der Betrachtung. Sie werden nicht nach DXF exportiert und nicht in PDF geplottet.

## Gefällepfeile anzeigen

Setzen Sie den Haken bei {{ui:Gefällepfeile}}. Ein kurzer Pfeil auf jedem Dreieck, das groß genug ist, zeigt bergab. Flache Dreiecke erhalten keinen Pfeil. Pfeile sind eine schnelle Kontrolle der Entwässerungsrichtung; der Neigungswert selbst wird noch nicht beschriftet.

## Dreiecke, Punkte und Kanten anzeigen

- {{ui:Dreiecke}} zeichnet die Kanten des TIN. Schalten Sie es ein, um zu prüfen, wie das Geländemodell die Punkte verbindet, besonders entlang von Bruchkanten und am Rand.
- {{ui:Punkte}} zeichnet jeden Vermessungspunkt; {{ui:Punktbeschriftung}} fügt seine Nummer, Höhe und Beschreibung hinzu (oder weniger: siehe **Punktbeschriftung** in den [CivilCraft-Einstellungen](topic:settings)).
- {{ui:Bruchkanten}} zeichnet Bruchkanten (und die Begrenzung) in Orange.
- {{ui:Geländemodellrand}} zeichnet den Umriss des Geländemodells.

## Bestehend oder geplant

Sobald ein Plateau oder ein Korridor ohne Probleme modelliert, bietet **Geländemodell** unter **Anzeige** {{ui:Geplant (modelliert)}} an. Die Höhenlinien, Stufen und Pfeile zeigen dann das modellierte Gelände, sodass Sie das neue Gelände und die Böschung drumherum sehen. Wechseln Sie zu {{ui:Bestandsgelände}}, um die Vermessung zu sehen.

## Was exportiert wird

DXF- und PDF-Ausgaben folgen diesen Einstellungen: Was Sie ausgeschaltet haben, wird nicht geschrieben, und die Höhenlinien sind die des angezeigten Geländemodells. Höhenstufen werden nie exportiert.
