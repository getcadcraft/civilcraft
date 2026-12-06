---
title: Ein Bauplateau modellieren
summary: Zeichnen Sie ein ebenes Plateau, legen Sie seine Höhe und die Abtrags- und Auftragsböschungen fest und lassen Sie CivilCraft es bis zum Bestandsgelände in Böschungen überführen und dem geplanten Geländemodell hinzufügen.
keywords: Stützmauer, Stützmauern, senkrechte Seite, Mauer statt Böschung, Böschung je Seite, Damm, Modellierung, Plateau, Bauplateau, Böschungsschnittlinie, Modellierungsgruppe, Abtragsböschung, Auftragsböschung, Fertiggelände, geplantes Geländemodell, Geländemodellierung
from: ea5c7719
---

Ein Plateau ist eine ebene Fläche auf einer Höhe. Von seinem Rand aus modelliert CivilCraft nach außen mit Ihrer Abtragsböschung, wo das Gelände höher liegt als das Plateau, und mit Ihrer Auftragsböschung, wo es tiefer liegt, bis die Böschung auf das Bestandsgelände trifft. Diese Trefferlinie ist die Böschungsschnittlinie. Das Plateau und seine Böschungen ersetzen das Bestandsgelände innerhalb der Böschungsschnittlinie und bilden so das geplante Geländemodell.

## Das Plateau zeichnen

Sie brauchen zuerst ein Bestandsgeländemodell.

1. Drücken Sie {{key:G}} oder klicken Sie auf {{ui:Plateau}} (Registerkarte {{ui:Grundstück}}, Gruppe {{ui:Geländeplanung}}; im klassischen Layout die Gruppe **Planung**).
   Der Hinweis lautet: „Plateau: Ecken anklicken. Enter oder Doppelklick beendet, Backspace entfernt die letzte, Esc bricht ab.“
2. Klicken Sie die Ecken des Plateaus der Reihe nach an, in welcher Richtung auch immer. Ein blauer Umriss folgt dem Zeiger.
3. Drücken Sie {{key:Enter}} nach der letzten Ecke (mindestens drei).
   Das Plateau wird gezeichnet und ausgewählt. Es beginnt auf der Geländehöhe in seiner Mitte, auf 0,1 gerundet, mit einer Abtragsböschung 2 : 1 und einer Auftragsböschung 3 : 1. Die Statusleiste sagt zum Beispiel: „Plateau 1 auf Höhe 254.3 (das Gelände in seiner Mitte), Abtrag 2:1, Auftrag 3:1. Ändern Sie sie unter Eigenschaften.“

:::warning
Beenden Sie mit {{key:Enter}}. Ein Doppelklick beendet ebenfalls, verwirft aber in dieser Version die Ecke, auf die Sie doppelt geklickt haben. Klicken Sie die letzte Ecke einmal an und drücken Sie danach {{key:Enter}}.
:::

Der Umriss des Plateaus darf sich nicht selbst kreuzen („Der Umriss des Plateaus kreuzt sich selbst.“).

## Höhe und Böschungen festlegen

Bei ausgewähltem Plateau zeigt das rechte Feld **Plateau**:

1. **Name**.
2. **Höhe**: die ebene Höhe des Plateaus. Haben die Ecken eigene Höhen (die Ecktabelle oder eine Rampe), verschiebt das Ändern der Höhe das ganze Plateau: Jede Ecke bewegt sich um denselben Betrag.
3. **Abtragsböschung** und **Auftragsböschung** als H:V (2 bedeutet 2 : 1). Beide müssen größer als 0 sein.
4. **Plateaufläche** und **Ecken** werden zur Information angezeigt.

Drücken Sie nach jedem Wert {{key:Enter}}. Die Böschungsschnittlinie, das geplante Geländemodell und die Volumen aktualisieren sich sofort.

Unter den Feldern steht eine Zeile, zum Beispiel „Böschungsschnittlinie: 48 Böschungslinien (20 im Abtrag, 28 im Auftrag), am weitesten 31.20 ft nach außen.“ Der Plan zeigt die Böschungsschnittlinie und die Böschungslinien in Magenta.

## Wie die Böschungsschnittlinie gefunden wird

- Böschungslinien verlassen jede Kante rechtwinklig zu ihr, etwa alle zwanzigstel der Größe des Plateaus.
- An äußeren Ecken fächern sie alle 10° auf, sodass die Böschung um die Ecke herumläuft.
- An inneren Ecken verläuft eine Linie entlang der Winkelhalbierenden, wo sich die Böschungen der beiden Kanten treffen.
- Jede Linie steigt mit der Abtragsböschung oder fällt mit der Auftragsböschung, bis sie das Gelände erreicht.

## Böschungen je Seite und Stützmauern

Unter {{ui:Seiten und Stützmauern}} in den Eigenschaften eines Plateaus, einer Plattform oder einer Berme kann jede Seite auf ihre eigene Weise modelliert werden. Seite 1 verläuft von der ersten Ecke, die Sie angeklickt haben, zur zweiten, Seite 2 von der zweiten zur dritten, und so weiter.

- **Alle Seiten**: **Geneigt** verwendet die Abtrags- und Auftragsböschungen von oben auf jeder Seite; {{ui:Senkrecht: Stützmauern}} setzt auf jede Seite eine Mauer.
- Je Seite: **Böschungen oben** (die obigen), **Eigene Böschungen** (tippen Sie eine Abtrags- und eine Auftragsböschung für diese Seite ein) oder {{ui:Senkrecht (Stützmauer)}}.
- Tippen Sie eine Böschung als `3` oder `3:1` (horizontal zu 1 vertikal), `33%` oder `18.4°`; sie wird als H:1 angezeigt. Die eigenen **Abtragsböschung** und **Auftragsböschung** des Plateaus nehmen dasselbe an.
- Eine senkrechte Seite hat keine Böschung: Eine Stützmauer verläuft entlang des Randes, vom Plateau hinab zum Bestandsgelände (im Auftrag) oder vom Gelände hinab zum Plateau (im Abtrag). **Mauerstärke** (zum Start 0.3 m oder 1 ft) ist, wie weit das Gelände vom Plateaurand zum Bestandsgelände springt. Abtrags- und Auftragsvolumen lassen die Böschung weg, die diese Seite nicht mehr hat.
- Wo eine Mauer auf eine geneigte Seite trifft, läuft die Böschung um das Ende der Mauer herum; zwei Mauern treffen sich auf Gehrung.
- Unter den Feldern: die Länge der Mauern, die freie Fläche (Höhe × Länge), die höchste und die durchschnittliche Höhe.

Der Plan zeichnet die Außenseite jeder Mauer mit kurzen Strichen darüber und ihre Höhe an beiden Enden und an ihrem höchsten Punkt (auf dem Layer Stützmauern, der auch in DXF und DWG geht). Die 3D-Ansicht zeigt die Mauern als Körper (Anzeige › Stützmauern), und GLB-, OBJ- und USD-Exporte enthalten sie. Schnitte über den Rand zeigen die Stufe.

**Warnungen** (in den Eigenschaften und im Bereich Probleme): Eine Mauer, die höher ist als **Warnen ab einer Mauerhöhe von** (zum Start 1.0 m oder 3.3 ft), „kann eine technisch geplante Mauer oder eine Genehmigung erfordern; örtliche Vorschriften prüfen“, und, wenn Sie die **Steilste Böschung, die der Boden hält** eintippen, jede Seite, deren Abtrags- oder Auftragsböschung steiler ist als dieser Wert. Es sind Warnungen: Die Modellierung wird trotzdem gebaut. Jede Änderung ist ein Schritt für {{key:Mod+Z}}.

## Ecken verschieben

Wählen Sie das Plateau aus und ziehen Sie einen quadratischen Griff an einer Ecke. Jedes Ziehen ist ein Rückgängig-Schritt. Eine Ecke hinzuzufügen oder zu entfernen ist noch nicht verfügbar: Löschen Sie das Plateau und zeichnen Sie es neu.

## Wenn es nicht modelliert wird

Ein rotes Feld unter **Erdarbeiten** nennt das Plateau und das Problem:

| Meldung | Was zu tun ist |
|---|---|
| „3 Böschungslinien laufen vom Geländemodell ab, bevor sie es erreichen: das Plateau liegt zu nah am Rand des Geländemodells oder zu hoch bzw. zu tief.“ | Verschieben Sie das Plateau vom Rand des Geländemodells weg oder bringen Sie seine Höhe näher an das Gelände. |
| „Die Böschungsschnittlinie kreuzt sich selbst (Böschungen von verschiedenen Seiten des Plateaus laufen ineinander). Formen Sie das Plateau um oder ändern Sie die Böschungen.“ | Typisch für schmale oder L-förmige Plateaus im tiefen Abtrag oder hohen Auftrag. Verbreitern Sie das Plateau, gleichen Sie den Unterschied aus oder machen Sie die Böschungen steiler. |
| „Der Umriss des Plateaus kreuzt sich selbst.“ | Zeichnen Sie die Ecken der Reihe nach um das Plateau neu. |

Ein Plateau mit einem Problem wird aus dem geplanten Geländemodell und den Volumen herausgelassen, bis es behoben ist.

## Das Ergebnis ansehen

1. Klicken Sie im Projektbrowser unter **Geländemodelle** auf {{ui:Geplant (modelliert)}}. (Im klassischen Layout setzen Sie unter **Anzeige** das Feld **Geländemodell** darauf.)
   Die Höhenlinien verlaufen jetzt flach über das Plateau und folgen den Böschungen bis zur Böschungsschnittlinie.
2. Bewegen Sie den Zeiger über das Plateau: Die Statusleiste zeigt die Höhen **Gelände** und **Modelliert**.
3. Lesen Sie Abtrag und Auftrag unter **Erdarbeiten**; siehe [Erdarbeitsvolumen](topic:volumes).

Plateaus werden nach den Korridoren modelliert, in der Reihenfolge, in der sie gezeichnet wurden. Ein späteres Plateau ersetzt alles Frühere innerhalb seiner eigenen Böschungsschnittlinie.

## Ein Plateau löschen

Wählen Sie es aus und drücken Sie {{key:Delete}} (auf dem Mac Fn und Delete), oder klicken Sie auf {{ui:Löschen}}.

## Noch nicht umgesetzt

Plateaus sind eben: geneigte Plateaus, Feature-Linien mit wechselndem Gefälle, Bermen und Modellierung bis zu einer Entfernung oder einem Höhenziel sind noch nicht verfügbar. Siehe [Noch nicht umgesetzt](topic:not-built-yet).
