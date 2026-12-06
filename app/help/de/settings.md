---
title: CivilCraft-Einstellungen
summary: Die Spaltenreihenfolge für kopierte und eingefügte Punktzeilen und für das Erraten der Spalten einer Datei festlegen, wie eingefügte Punkte nummeriert werden, was Punktbeschriftungen zeigen, den Eckindikator, die Überhöhung in 3D, die Darstellung von Breite und Länge und ob Kartenebenen aus dem Internet geladen werden.
keywords: Einstellungen, Voreinstellungen, PNEZD, PENZD, Spaltenreihenfolge, Punktzeilen, nummerieren, Punktnummern, Startnummer, Punktbeschriftungen, Beschriftungen, Beschreibung, Höhe, Ansichtswürfel, Achsensymbol, Eckindikator, Kompass, Überhöhung, 3D, Breitengrad, Längengrad, DMS, Dezimalgrad, Kartenebenen, Internet, Datenschutz, Einstellungen durchsuchen, Einstellung finden
from: d8c6532a
---

Öffnen Sie {{ui:Einstellungen}} mit dem Zahnrad in der Anwendungsleiste oder mit {{key:Mod+,}}. Die erste Registerkarte, {{ui:CivilCraft}}, enthält die Einstellungen, die zu dieser App gehören; {{ui:Allgemein}} enthält jene, die alle CadCraft-Apps gemeinsam nutzen (Design, Symbolleiste, Bereiche). Die Einstellungen von CivilCraft gibt es nur in der App: Sie ändern sie hier, und dieser Browser merkt sie sich. {{ui:CivilCraft-Einstellungen zurücksetzen}} setzt jede Einstellung auf den Ausgangswert zurück.

## Punktzeilen

**P, N, E, Z, D** (der Ausgangswert) oder **P, E, N, Z, D**: Punkt, Hochwert, Rechtswert, Höhe, Beschreibung oder Rechtswert vor Hochwert. Sie wird an drei Stellen verwendet:

- **Kopieren**: die Zeilen, die CivilCraft für eine Tabellenkalkulation in die Zwischenablage des Systems legt.
- **Einfügen**: Zeilen, die aus einer Tabellenkalkulation oder Textdatei ohne Kopfzeile eingefügt werden.
- **Importieren**: die Vorgabe im Dialog **Punkte importieren**, wenn eine Datei keine Kopfzeile hat (eine Datei mit vier Spalten wird als PENZ gelesen, eine mit drei als ENZ). Siehe [Formate der Punktdateien](topic:point-file-formats).

Eine Kopfzeile, die ihre Spalten benennt, hat immer Vorrang, und ebenso eine Wahl in der Liste **Spalten** des Importdialogs.

## Nummern für eingefügte Punkte

- **Freie Nummern behalten** (der Ausgangswert): Ein eingefügter Punkt behält seine Nummer, wenn kein Punkt sie hat; nur kollidierende Punkte erhalten neue Nummern.
- **Immer neue Nummern**: Jeder eingefügte Punkt erhält eine neue Nummer, auch wenn seine eigene frei ist.

**Neue Nummern beginnen bei**: Lassen Sie das Feld leer, um ab einer höheren als der höchsten verwendeten Nummer zu zählen. Tippen Sie eine Nummer ein, zum Beispiel 5000, um neuen Punkten Nummern ab 5000 zu geben; bereits verwendete Nummern werden übersprungen. In beiden Fällen teilen sich zwei Punkte nie eine Nummer. Siehe [Vermessungspunkte auswählen, kopieren und einfügen](topic:copy-paste-points#point-numbers-never-clash).

## Punktbeschriftungen

Was eine Punktbeschriftung zeigt, wenn {{ui:Punktbeschriftung}} unter **Anzeige** eingeschaltet ist: **Nummer**, **Nummer und Höhe** oder **Nummer, Höhe und Beschreibung** (der Ausgangswert). Die Exporte nach DXF, DWG und PDF zeigen dieselben Beschriftungen wie der Bildschirm.

## Eckindikator

Was in der Ecke des Plans und der 3D-Ansicht steht: **Ansichtswürfel** (der Ausgangswert), **Achsensymbol** oder **Keine**.

- **Ansichtswürfel** (oben rechts). Im Plan zeigt er die Draufsicht mit dem Kompassring: N ist das Rasternord (oben im Plan). Klicken Sie auf eine andere Seite, Kante oder Ecke des Würfels oder ziehen Sie ihn, und die [3D-Ansicht](topic:site-3d) öffnet sich mit Blick von dort. {{ui:Start}} auf dem Würfel im Plan passt den Plan ein.
- In der 3D-Ansicht dreht sich der Würfel mit der Ansicht: Klicken Sie auf eine Seite, Kante oder Ecke, um von dort zu sehen, ziehen Sie den Würfel, um zu umkreisen, ziehen Sie den Kompassring, um um die Senkrechte zu drehen, klicken Sie auf einen Buchstaben, um von dieser Seite zu sehen, und verwenden Sie {{ui:Start}} für die Isoansicht des ganzen Geländes. Schauen Sie gerade auf eine Seite, springen kleine Pfeile zur nächsten Seite, und gebogene Pfeile drehen die Ansicht um eine Viertelumdrehung.
- **Achsensymbol** (unten links): eine kleine Markierung mit X (Ost) und Y (Nord) im Plan, X, Y und Z (oben) in 3D.

## Überhöhung in 3D

Wie stark die 3D-Ansicht die Höhen streckt: **1×**, **2×** (der Ausgangswert), **3×**, **5×** oder **10×**. Die Liste in der Leiste der 3D-Ansicht ist dieselbe Einstellung; wenn Sie eine davon ändern, ändern sich beide. Volumen, Längsschnitte und 3D-Exporte bleiben im wahren Maßstab.

## Breiten- und Längengrad

Wie die Statusleiste den Breiten- und Längengrad des Zeigers anzeigt, wenn das Projekt ein Koordinatensystem hat: **Grad, Minuten und Sekunden** (der Ausgangswert, zum Beispiel `30°18′00.00″ N`) oder **Dezimalgrad** (`30.300000° N`). Siehe [Das Koordinatensystem des Projekts festlegen](topic:coordinate-systems#latitude-and-longitude-in-the-status-bar).

## Kartenebenen aus dem Internet

**Aus** (der Ausgangswert) oder **Ein**. Ist es an, fragt CivilCraft die von Ihnen hinzugefügten Kartenserver nach Bildern des Bereichs auf dem Bildschirm. Ihre Zeichnung bleibt auf diesem Computer; der Server sieht den Bereich und Ihre Internetadresse. Solange es aus ist, wird kein Kartenserver nach etwas gefragt, auch wenn ein geöffnetes Projekt einen benennt; ein georeferenziertes Bild aus einer Datei funktioniert in beiden Fällen. Siehe [Kartenebenen unter dem Plan anzeigen](topic:map-layers).

## Assistenten

**KI-Assistenten und Skripte CivilCraft verwenden lassen** (zu Beginn aus) lässt einen Assistenten auf Ihrem Computer über CadCraft Studio auf das geöffnete Gelände zugreifen: **Lesen** beschreibt das Gelände und liefert Punkte, Geländehöhen, Stationen, Längsschnitte, Volumen und Parzellen; **Bearbeiten** erlaubt ihm, Vermessungspunkte auszuwählen und hinzuzufügen; **Speichern** und **Exportieren** erlauben ihm, das Projekt zu speichern und LandXML oder DWG zu schreiben. **Ordner, die er verwenden darf** (in Studio) sind die Orte, an denen er speichern und exportieren darf. **Aktivität** listet seine Aufrufe auf. Siehe [Einen KI-Assistenten mit Ihrem Gelände arbeiten lassen](topic:assistants).

## Einstellungen durchsuchen

Geben Sie in das Feld **Einstellungen durchsuchen** oben in {{ui:Einstellungen}} ein (oder drücken Sie {{key:Ctrl+F}}, während die Einstellungen offen sind), um eine Einstellung zu finden, ohne zu wissen, in welcher Registerkarte oder welchem Abschnitt sie steht. Die Suche betrachtet den Namen der Einstellung, ihren Hilfetext und den Namen des Abschnitts, in dem sie steht, auf beiden Registerkarten. Jedes Wort, das Sie eingeben, schränkt die Liste ein; ein Abschnitt, dessen eigener Name passt, zeigt alles darin. Während Sie suchen, tritt die Liste der Abschnitte zur Seite, und jeder Treffer wird nacheinander gezeigt, wobei eingeklappte Teile mit einem Treffer geöffnet werden. Passt nichts, sagen die Einstellungen „Keine Einstellungen passen“. Drücken Sie {{key:Esc}}, um das Feld zu leeren (drücken Sie es erneut, um die Einstellungen zu schließen), oder wählen Sie eine Registerkarte, um zur normalen Ansicht zurückzukehren.
