---
title: DWG- oder DXF-Zeichnung als Linienwerk öffnen
summary: Das Linienwerk einer Zeichnung Layer für Layer im Plan öffnen, ihre Höhenlinien, 3D-Polylinien und geschlossenen Umrisse für das Geländemodell verwenden und ihre Punktblöcke in Vermessungspunkte umwandeln.
keywords: Vermessungsprüfung, Höhenangaben als Text, dwg, dxf, cad, Zeichnung, Linienwerk, Höhenlinien, Bruchkanten, Grenze, Polylinie, 3D-Polylinie, Layer, Lageplan, Topografie, Vermessungszeichnung, Blöcke, Blockreferenzen, Vermessungspunkte aus Blöcken, Attribute, Punktblöcke, Einfügepunkt
from: 19e7b051
---

Ein topografischer Vermessungsplan kommt oft als Zeichnung: Höhenlinien als Polylinien auf ihrer Höhe, Bruchkanten als 3D-Polylinien, der Grundstücksumriss als geschlossene Polylinie. CivilCraft öffnet den **Modellbereich** der Zeichnung als Layer im Plan und kann diese Linien direkt in das Geländemodell übernehmen.

## Die Zeichnung öffnen

1. Klicken Sie in der Gruppe **Geländemodell** auf {{ui:Linien}} (oder auf {{ui:Öffnen}}, oder legen Sie die Datei auf den Plan) und wählen Sie eine Datei `.dwg` oder `.dxf`. Die Zeichnung wird auf diesem Computer gelesen; nichts wird hochgeladen. DWG von 2000 bis 2018 und DXF als ASCII werden gelesen.
2. Der Dialog **Linien** listet die Layer der Zeichnung auf, die Linien, geschlossene Formen oder Punkte enthalten, und ob sie **Höhen** haben. Layer, die in der Zeichnung ausgeschaltet sind, beginnen abgehakt nicht. Text, Schraffuren, Bemaßungen und andere Objekte, die keine Linien sind, werden gezählt und weggelassen (der Dialog nennt sie).
3. Prüfen Sie die **Zeichnungseinheiten**. Gibt die Zeichnung ihre Einheiten an, rechnet CivilCraft sie in die des Projekts um (Millimeter in Meter, Meter in Fuß, Zoll in Fuß). Eine Zeichnung in Fuß wird als US-Vermessungsfuß ohne Skalierung gelesen: Beide unterscheiden sich um 2 Teile je Million, und Koordinaten im Gauß-Krüger- oder State-Plane-System würden durch Skalierung um Fuß verschoben. Gibt die Zeichnung ihre Einheiten nicht an, werden ihre Zahlen in den Einheiten des Projekts gelesen; wählen Sie in der Liste die richtigen Einheiten, wenn sie nicht stimmen.
4. Wählen Sie unter **Für das Geländemodell verwenden**, was jeder Layer dem Geländemodell liefert (oder lassen Sie **Nur anzeigen** stehen). Layer mit Namen wie Höhenlinien (TOPO, CONT, CNTR), die Höhen haben, beginnen als Bruchkanten.
5. Klicken Sie auf {{ui:Hinzufügen}}. Die Layer erscheinen unter **GIS-Layer** im linken Bereich; jede Verwendung fließt in das Geländemodell ein. Jeder Teil ist ein eigener Schritt: {{key:Mod+Z}} nimmt sie einzeln zurück.

## Was jede Art von Layer liefern kann

| Der Layer enthält | Verwendung für das Geländemodell |
|---|---|
| Höhenlinien (Polylinien auf einer Höhe) | Bruchkanten auf der eigenen Höhe der Linien oder auf dem Feld ELEV |
| 3D-Polylinien | Bruchkanten auf ihren eigenen Höhen |
| Ein geschlossener Umriss | Die Begrenzung des Geländemodells (die größte geschlossene Form oder die, die Sie gewählt haben) |
| Punkte mit einer Höhe | Vermessungspunkte, beschrieben mit dem Layernamen |
| Linien auf Höhe 0 (Linienwerk im Plan) | Nichts: Sie bleiben im Plan als Grundzeichnung |

Eine von CivilCraft geschriebene Zeichnung enthält ihre Feature-Linien als 3D-Polylinien, die sich ihre Bögen merken. Der Dialog zeigt dann **Feature-Linien**: Lassen Sie das Feld angehakt, um sie als Feature-Linien mit ihren Bögen und Verwendungen zurückzuholen (ein Rückgängig-Schritt), oder entfernen Sie den Haken, um sie wie jeden anderen Layer als Linienwerk zu lesen.

Später verwenden Sie {{ui:Für das Geländemodell verwenden}} im Menü des Layers unter **GIS-Layer**, um dasselbe für einen Layer zu tun, den Sie nur angezeigt haben.

## Vermessungspunkte aus Blöcken

Vermessungszeichnungen enthalten ihre Punkte oft als Blöcke: ein kleines Symbol an jedem Messpunkt, mit Attributen für die Punktnummer, die Beschreibung und die Höhe. Hat die Zeichnung Blockreferenzen, enthält der Dialog den Abschnitt **Vermessungspunkte aus Blöcken**:

1. Haken Sie die Blöcke an, die übernommen werden sollen (die Tabelle sagt, wie viele Referenzen jeder hat, auf welchen Layern und mit welchen Attributen), oder haken Sie Layer an, um jede Blockreferenz auf ihnen zu übernehmen.
2. Wählen Sie, woher die **Nummer**, die **Beschreibung** und die **Höhe** jedes Punkts kommen: aus einem Attribut, dem Namen des Blocks oder des Layers, den nächsten freien Nummern oder der Z-Koordinate des Einfügepunkts. CivilCraft beginnt bei den wahrscheinlichen Attributen (PT, DESC, ELEV und ähnlich) und nimmt die Höhe aus einem Attribut nur, wenn die Blöcke auf null stehen.
3. Wählen Sie eine **Zweite Ablesung** nur, wenn die Blöcke einen anderen Wert tragen, den Sie am Punkt behalten möchten (eine Tiefe, eine Mächtigkeit, einen Wasserstand). Er wird nie geraten: Die Wahl liegt bei Ihnen, und „Keine“ behält keine zweite Ablesung. Ein Block, dessen Attribut keine Zahl ist, behält keine, und die Statusleiste sagt, wie viele es sind. Die Ablesung bleibt am Punkt, wie sie im Block stand, und wird von der Höhenlinienberechnung **Cokriging** verwendet (siehe [Höhenlinien, Höhen und Neigungen auslesen](topic:contours)).
4. Haken Sie die Linienwerk-Layer ab, wenn Sie nur die Punkte möchten, und klicken Sie dann auf {{ui:Hinzufügen}}.

Jede Referenz wird zu einem Vermessungspunkt an ihrem Einfügepunkt. Nur Referenzen im Modellbereich zählen; Blöcke, die in anderen Blöcken verschachtelt sind, nicht. Nummern, die bereits im Projekt stehen oder zweimal in der Zeichnung vorkommen, erhalten neue Nummern hinter der höchsten; ein Höhenattribut, das keine Zahl ist, lässt diesen Punkt ohne Höhe, und die Statusleiste zählt beides. Die Zeichnung wird nie verändert, und jeder Punkt merkt sich seinen Block: Seine Eigenschaften zeigen **Aus Block** mit Block, Layer und Handle. Das Hinzufügen der Punkte ist ein Schritt, sodass {{key:Mod+Z}} sie alle wieder entfernt.

## Höhen als Text und die Prüfung

Höhenangaben als Text (oder in einem Blockattribut, das kein Vermessungspunkt-Block ist) sind kein Linienwerk. Der Abschnitt **Vermessungshöhen und Prüfung** kann sie als Vermessungspunkte übernehmen und listet auf, was an der Zeichnung unstimmig aussieht: Einheiten, Koordinatensystem, Abstand vom Nullpunkt, flache Höhenlinien, auffällige Höhen, doppelte Punkte. Siehe [Eine Vermessungszeichnung beim Import prüfen](topic:survey-check).

## Wie die Zeichnung gelesen wird

- Bögen, Kreise, Ellipsen, gewölbte Polylinien-Segmente und Splines werden zu kurzen geraden Stücken (höchstens alle 5°).
- Blockreferenzen werden dort gezeichnet, wo sie platziert sind, auch verschachtelte Blöcke; was ein Block auf Layer 0 enthält, übernimmt den Layer der Referenz.
- Objekte in einer anderen Ebene (mit einer anderen Extrusionsrichtung) werden in Weltkoordinaten gesetzt.
- Jedes Objekt erhält drei Felder: LAYER, TYPE (der Objekttyp) und ELEV (seine Höhe, wenn alle seine Punkte eine haben).
- Koordinaten werden so übernommen, wie sie sind: Die Zeichnung muss dieselben Koordinaten wie das Projekt verwenden (zum Beispiel dieselbe Zone des State-Plane-Systems). Verknüpfte Zeichnungen (Xrefs) werden nicht geöffnet: Öffnen Sie sie einzeln.

:::tip
Eine Höhenlinienzeichnung ergibt die beste Geländeoberfläche mit einigen Höhenangaben auf Kuppen und in Senken, wo Höhenlinien allein flache Dreiecke lassen. Fügen Sie sie als Vermessungspunkte hinzu oder aus einem Punkt-Layer der Zeichnung.
:::
