---
title: Zäune
summary: Ein Zaun entlang einer Linie, Parzelle oder eines Plateaus: Pfosten, Riegel, Felder oder Staketen, Tore, schräg oder gestuft am Gelände, eine Auflistung, Planymbole und IFC-Elemente. Auch einem Assistenten verfügbar.
keywords: Zauntyp, Bibliothek, Zaun, Pfosten, Riegel, Felder, Staketen, Tor, schräg, gestuft, Gelände, Auflistung, IFC, Geländer, Grenze
from: bdfeb7a9
---

Erstellen Sie einen Zaun entlang einer Feature-Linie, einer Trasse, einer Parzelle oder eines Plateaus; Pfosten und Tore werden für Sie gesetzt.

## Einen Zaun erstellen

1. Wählen Sie eine Linie, eine Parzelle oder ein Plateau.
2. Öffnen Sie **Geländemodell, Mehr, Zäune...** (auf einem Menüband: die Registerkarte {{ui:Grundstück}}, Gruppe {{ui:Geländeplanung}}).
3. Wählen Sie die Bauart (Felder, Riegel oder Staketen), schräg oder gestuft, die Höhe, den Pfostenabstand und die Torbreite, dann **Zaun entlang der Auswahl** oder **Mit Tor**, um ein Tor in die Mitte des längsten geraden Abschnitts zu setzen.

**Zauntyp** übernimmt einen Zauntyp aus der Bibliothek (Typen, Sperren, mit dem Untertyp Zaun): Seine Bauart, Höhe, Pfostenabstand, Riegel und Staketengrößen werden zu denen des neuen Zauns, und der Zaun behält den Namen des Typs für die Auflistung und IFC. Wählen Sie einen Typ, den die Bibliothek auflistet, oder **Aus einer Bibliotheksdatei...**, um einen gespeicherten zu lesen. Eine Höhe oder ein Pfostenabstand, die Sie im Fenster eintippen, haben Vorrang vor denen des Typs. **Kein Bibliothekstyp** geht zurück zu den eigenen Einstellungen des Fensters.

Pfosten stehen an den Enden, an jeder Ecke (ein Scheitelpunkt, der um 20 Grad oder mehr abknickt), an beiden Kanten jedes Tores und in gleichen Feldern dazwischen, keines länger als der Abstand. **Schräge** Felder folgen dem Gelände zwischen ihren Pfosten. **Gestufte** Felder bleiben waagerecht und springen an den Pfosten; der Spalt unter einem Feld ist am talseitigen Pfosten am breitesten, und das Fenster warnt, wenn dieser Spalt über der Grenze liegt oder wenn das Gelände durch ein Feld ansteigt. Tore von 6 Fuß (1,8 m) und breiter erhalten zwei Flügel; der Plan zeigt die Flügel geöffnet mit ihrem Schwenkbereich.

## Auflistung und Ausgaben

Jeder Zaun zeigt seine Länge, Pfosten nach Art, Felder, Tore und Stufen, mit einer **CSV**-Auflistung der Pfosten, Felder, Riegel, Staketen und Tore. Der Plan hat Zaunlayer (C-FENC, C-FENC-POST, C-FENC-GATE) für PDF, DXF und DWG. Der IFC-Export enthält die Pfosten (IfcMember, post), Felder (IfcRailing, user defined fence panel), Riegel (IfcMember) und Tore (IfcDoor, gate), je ein System pro Zaun.

## Aus einem Assistenten

`fence_build` erstellt einen Zaun (Punkte oder eine benannte Linie, Parzelle oder ein Plateau, Tore nach Station), und `fence_list` listet die Zäune mit ihrer Auflistung auf.

## Was nicht getan wird

Die Anfangsmaße sind übliche Wahlen, keine Vorschrift. Typen aus der Bibliothek werden nur als Name übernommen. Tore müssen in einem geraden Abschnitt liegen. BimCraft hat dieses Werkzeug noch nicht.
