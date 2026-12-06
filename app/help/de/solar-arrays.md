---
title: Solarfelder auf dem Gelände aufstellen
summary: Bodenmontierte Solartische innerhalb einer Parzelle oder eines Plateaus platzieren, mit Reihenabständen, die auf dem Gelände jedes Tisches passen, steiles Gelände frei lassen, die Jahresenergie berechnen und die Tische im Plan und in 3D zeigen.
keywords: Solar, PV, Photovoltaik, Feld, Bodenmontage, Tische, Reihen, Reihenabstand, Verschattung, Gelände, Gefälle, Pfähle, Ertrag, kWp, Energie, Horizont
from: 922eaa20
---

## Was Sie lernen

Wie Sie ein Feld mit Solartischen auf einem nicht ebenen Gelände anlegen und was die Zahlen bedeuten. Öffnen Sie es über Geländemodell › Mehr › Solarfelder (auf einem Menüband: die Registerkarte {{ui:Grundstück}}, unter dem Pfeil der Gruppe {{ui:Geländeplanung}}).

## Die Tische auslegen

1. Wählen Sie **Wo**: eine Parzelle oder ein Plateau des Projekts, oder tippen Sie die Ecken eines Bereichs ein. Haken Sie alle Plateaus oder Parzellen an, die **frei** bleiben müssen (ein Gebäude, ein Teich).
2. Tippen Sie den **Breiten- und Längengrad** des Geländes ein. Von ihnen hängt die Sonne ab; nichts wird geraten. Hat das Projekt ein Koordinatensystem, füllt **Aus dem Koordinatensystem übernehmen** sie aus.
3. Legen Sie die Neigung fest, die Ausrichtung (leer bedeutet zum Äquator), wie viele Module einen Tisch bilden, und die Leistung und Größe des Moduls. Die Modulwerte beginnen als allgemeine Werte und sind so gekennzeichnet; tragen Sie Ihre eigenen ein.
4. Drücken Sie **Tische auslegen**. Das Fenster nennt die Anzahl der Tische und Module, die Größe in kWp und den Abstand von Reihe zu Reihe.

Jeder Tisch ist eine Spalte im Bereich, von vorn platziert und nach hinten abgegangen. Ein Tisch wird nur dort gesetzt, wo das Gelände darunter innerhalb der Neigungsgrenze liegt, innerhalb des Bereichs und des Abstands zur Grenze, und wo die Pfähle, die er braucht, nicht höher sind als die von Ihnen festgelegte Grenze. Stellen, an denen das nicht gelingt, bleiben frei, und das Fenster sagt, wie viele es sind und warum.

## Die Reihen sind für das Gelände bemessen

Auf ebenem Gelände stehen die Reihen im üblichen Abstand ohne Verschattung: Der Schatten einer Reihe um Mittag zur Wintersonnenwende darf die untere Kante der Reihe dahinter nicht erreichen. Am Hang wendet CivilCraft dieselbe Regel auf das Gelände an, auf dem die nächste Reihe tatsächlich steht. Wo das Gelände hinter einem Tisch ansteigt, können die Reihen näher stehen; wo es abfällt, stehen sie weiter auseinander. Das Fenster zeigt den kleinsten, den größten und den mittleren Abstand neben dem Abstand auf ebenem Gelände, damit Sie sehen, was das Gelände bewirkt hat.

Die Ebene eines Tisches wird auf Pfählen angehoben, bis jeder Messpunkt darunter die Freiheit über dem Gelände hat, die Sie festgelegt haben. Der höchste Pfahl erscheint im Ergebnis.

## Die Jahresenergie

**Jahresenergie** berechnet das Licht auf der geneigten Ebene für einen typischen Tag jedes Monats, die Zellentemperatur, die eingegebenen Verluste, die gegenseitige Verschattung der Tische und die Hügel am Horizont, die die Sonne verdecken, nehmen ihr Licht weg. Der Himmel ist ein wolkenloser Himmel, daher ist das Ergebnis eine obere Grenze; reales Wetter ergibt weniger. Es ist eine Schätzung für den frühen Entwurf, kein Ertragsbericht.

## Speichern

**Im Projekt speichern** behält die Eingaben und die Zahlen in der Projektdatei; die Tische werden beim Öffnen der Datei aus dem Gelände neu berechnet, sodass sich eine geänderte Oberfläche auf sie auswirkt. Sie werden im Plan und in 3D angezeigt (Anzeigen › Solarfelder). Die Tischliste lädt als CSV herunter. Ein Rückgängig-Schritt entfernt ein Feld oder stellt es wieder her.

## Noch nicht umgesetzt

Wetterdaten anstelle des wolkenlosen Himmels, Tische, die dem Gelände in Ost-West-Richtung folgen, Nachführungen und die elektrische Auslegung (Stränge, Leitungen, Wechselrichter) in CivilCraft. Das Fenster Solar-PV von BimCraft hat Stränge und das Einlinienschema für Dächer.
