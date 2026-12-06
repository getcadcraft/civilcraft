---
title: Mängel und BCF
summary: Heften Sie ein Problem an den Plan, eine Trassenstation, einen Geländepunkt oder ein Rohr, geben Sie ihm einen Status und Kommentare und tauschen Sie die Mängel als BCF-2.1-Dateien neben der LandXML-Datei aus.
keywords: Mangel, Mängel, BCF, Kommentar, Markierung, Mangel auf der Baustelle, Fehler, Baustelle, anheften, Status, offen, erledigt, geschlossen, BIM-Kollaborationsformat, LandXML, Probleme
from: b6e3a71f
---

Ein Mangel ist eine Notiz, die an eine Stelle in Ihrer CivilCraft-Zeichnung geheftet wird, mit Titel, Status und Kommentaren. Verwenden Sie ihn, um Bauleitung oder einem anderen Programm mitzuteilen, worauf geschaut werden soll, und um deren Antworten zu lesen.

## Einen Mangel hinzufügen

1. Öffnen Sie **Geländemodell, Mehr, Mängel (BCF)...** (auf einem Menüband: die Registerkarte {{ui:Ansicht}}, Gruppe {{ui:Prüfen}}; Klassisches Zeichnen: {{ui:Start}}, Gruppe {{ui:Ansicht}}).
2. Tippen Sie einen Titel und beschreiben Sie, was falsch ist.
3. Wählen Sie, wo er angeheftet wird: die Mitte der Planansicht, der Geländepunkt in der Mitte, eine Station der gewählten Trasse (tippen Sie Station und Versatz ein, rechts ist positiv) oder das gewählte Rohr, Bauwerk oder die gewählte Feature-Linie.
4. Drücken Sie **Mangel hinzufügen**. Die Heftnadel erscheint im Plan als kleine Raute mit ihrer Nummer.

Klicken Sie auf den Titel eines Mangels, um auf ihn zu zoomen, ändern Sie seinen Status in der Liste (Offen, Aktiv, Erledigt, Geschlossen) und fügen Sie Kommentare hinzu. Jede Änderung ist ein Rückgängig-Schritt, und Mängel werden in der Projektdatei gespeichert.

## Sie als BCF austauschen

- **BCF exportieren** schreibt eine BCF-2.1-Datei mit einem Thema je Mangel: Titel, Status, Kommentare und eine Ansicht mit einer orthogonalen Planansicht und der Heftnadel.
- **BCF importieren** liest eine BCF-Datei (Dateien 2.0 und 3.0 werden gelesen, soweit sie zu 2.1 passen). Ein Thema mit einer GUID, die Sie bereits haben, aktualisiert diesen Mangel (Status, neue Kommentare), statt einen zweiten hinzuzufügen.
- **Aus Probleme** erzeugt einen Mangel aus jedem offenen Eintrag im Bereich Probleme, der angibt, wo er liegt.

BCF trägt Meter in den eigenen Koordinaten dieses Projekts, ohne Verschiebung. Das andere Programm muss im selben Koordinatensystem arbeiten wie Ihre LandXML-Datei, damit die Heftnadeln an der richtigen Stelle landen. Das Element, auf das eine Nadel zeigt (Trasse, Station, Versatz, Rohr), wird als Markierungen übertragen, die mit „cc:“ beginnen; CivilCraft liest sie wieder ein.

## Was nicht geprüft ist

Die Heftnadeln und Ansichten wurden nur getestet, indem eine Datei geschrieben und in CivilCraft wieder gelesen wurde. Noch kein anderes BIM-Programm hat sie geöffnet, und ob eine BCF-Angabe „Ansicht auf Weltmaßstab“ die volle oder halbe Höhe der Ansicht meint, unterscheidet sich zwischen den Programmen: CivilCraft schreibt die volle Höhe.
