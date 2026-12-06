---
title: LandXML austauschen
summary: LandXML aus anderer Tiefbausoftware als neues Projekt öffnen, Punkte, Geländemodelle, Trassen, Längsschnitte und das Leitungsnetz als LandXML 1.2 exportieren und wissen, was nicht mitkommt.
keywords: landxml, xml, Import, Export, Austausch, TIN, Geländemodell, Trasse, Längsschnitt, Leitungsnetz, Interoperabilität, Datenaustausch
from: 234ae59b
---

LandXML ist das offene Austauschformat, das die meisten Tiefbauprogramme lesen und schreiben. CivilCraft liest und schreibt LandXML 1.2. Wenn Sie Civil 3D verwendet haben, kommen dessen LandXML-Dialoge am ehesten heran; hier gibt es keine Auswahl zu treffen, und die Hinweise sagen Ihnen, was weggelassen wurde.

## Eine LandXML-Datei öffnen

1. Klicken Sie auf {{ui:Öffnen}} (oder drücken Sie {{key:Mod+O}}) und wählen Sie die Datei `.xml` oder `.landxml`, oder ziehen Sie sie auf den Plan.
2. Hat das aktuelle Projekt nicht gespeicherte Änderungen, fragt CivilCraft zuerst. Wählen Sie {{ui:Kopie speichern}}, {{ui:Nicht speichern}} oder {{ui:Abbrechen}}.
3. Ein **neues Projekt** wird angelegt. Die Statusleiste sagt, was gelesen wurde, zum Beispiel „site.xml geöffnet: 412 Punkte, 2 Geländemodelle, 3 Trassen.“
4. Sehen Sie sich das Feld unter den Angaben zur **Geländemodell**-Oberfläche an. Es listet alles auf, was übersprungen oder geändert wurde, zum Beispiel:
   - „Nur das erste Geländemodell („EG“) wurde geöffnet; die Datei hat 1 weiteres.“
   - „Trasse „Rampe A“ hat Elemente, die CivilCraft noch nicht zeichnen kann (keine Geraden, Bögen oder Klothoiden); sie wurde übersprungen.“
   - „Die Regeln für das Leitungsnetz waren nicht in der Datei; die Platzhalter sind in Gebrauch – legen Sie Ihre unter Projekt fest.“

Was zu was wird:

| In der Datei | In CivilCraft |
|---|---|
| Einheiten (Imperial oder metrisch) | Die {{ui:Einheiten}} des Projekts (Fuß oder Meter) |
| Projektname | Der **Name** des Projekts |
| CgPoints | Die Punkte des Projekts; die Beschreibung (oder der Code) gibt die Gruppe |
| Das erste TIN-Geländemodell | Das Bestandsgelände, unverändert übernommen („Geländemodell (aus LandXML)“) |
| Jede Trasse aus Geraden, Bögen und Klothoiden | Eine Trasse mit ihren PIs, Radien und Übergangslängen, aus den Bögen neu aufgebaut |
| Der erste Entwurfslängsschnitt jeder Trasse | Ihr Entwurfslängsschnitt mit parabelförmigen Ausrundungen |
| Das erste Leitungsnetz | Das Leitungsnetz mit seinen Deckeln, Senken und Sohlen |
| Planelemente aus Linien und Bögen | Feature-Linien; Bögen bleiben erhalten. Aus einem anderen Programm kommen sie als **Nur gezeichnet** herein |

Die vollständige Liste der Elemente und Attribute steht unter [LandXML: was gelesen und geschrieben wird](topic:landxml-reference).

:::note
Ein aus LandXML gelesenes Geländemodell wird nicht neu aufgebaut, wenn Sie Punktgruppen ändern oder Bruchkanten zeichnen. Klicken Sie im Abschnitt **Geländemodell** auf {{ui:Geländemodell aus den Punkten neu erstellen}}, um es stattdessen aus den Punkten zu bauen ({{key:Mod+Z}} holt das LandXML-Geländemodell zurück).
:::

## LandXML exportieren

1. Klicken Sie in der Gruppe **Exportieren** auf {{ui:LandXML}}.
2. Der Browser lädt `<name>.xml` herunter. Die Statusleiste sagt, was enthalten ist, zum Beispiel „LandXML 1.2 exportiert: 276 Punkte, 2 Geländemodelle, 1 Trasse, das Leitungsnetz. Plateaus sind hier kein Teil von LandXML; das modellierte Geländemodell ist es.“

Die Datei enthält:

- **Einheiten**: US-Vermessungsfuß oder Meter.
- **CgPoints**: jeden Punkt mit seiner Nummer als Name, seiner Beschreibung und seiner Gruppe als Code.
- **Geländemodelle**: das Bestandsgelände als TIN mit seinen Bruchkanten und seiner äußeren Begrenzung als Ausgangsdaten; und, wenn Plateaus oder Korridore modelliert werden, ein zweites TIN-Geländemodell namens „Geplant“.
- **Trassen**: Geraden, Bögen und Klothoiden mit ihren Stationen, jeweils mit einem Längsschnitt, der das entlang der Trasse abgetastete Bestandsgelände und den Entwurfslängsschnitt (PVIs und parabelförmige Ausrundungen) enthält, wenn es mindestens zwei PVIs gibt.
- **Leitungsnetze**: Bauwerke mit ihren Deckeln, Senken und Sohlen sowie die Rohre mit Durchmesser, Länge und Gefälle.
- **Planelemente**: jede Feature-Linie als Linien und Bögen mit der Höhe an jedem Ende und ihrem Verwendungszweck.

## Was nicht mitkommt

- Plateaus und Korridore als Objekte. Ihr Ergebnis steht im Geländemodell „Geplant“.
- Trassen mit Fehlern (zum Beispiel überlappende Bögen): Sie werden weggelassen und in der Statusmeldung mitgezählt.
- Rohre ohne beide Sohlen und Netze mit weniger als zwei Bauwerken.
- Ein Deckel, der aus dem Geländemodell übernommen wurde, wird als fester Deckel geschrieben. Wird die Datei erneut geöffnet, behält das Bauwerk diese Zahl, auch wenn sich das Geländemodell ändert.
- Regeln des Leitungsnetzes (kleinstes Gefälle, Überdeckung, Sprung): LandXML hat dafür keinen Platz.
- Anzeigeeinstellungen und die Geländemodellauswahl der Punktgruppen: Speichern Sie dafür ein CivilCraft-Projekt.

Beim Öffnen liest CivilCraft keine anderen Übergangsbögen als Klothoiden, keine Rastergeländemodelle, keine Punkte, die nur auf andere Punkte verweisen, keine Parzellen, keine Übergangsbögen in Planelementen, keine Fahrbahnen oder Vermessungsdaten. Jedes davon wird in den Hinweisen genannt, nie geraten.

## Runden

Um Arbeit an jemanden mit anderer Tiefbausoftware zu geben und sie zurückzuerhalten, exportieren Sie LandXML, lassen die Person bearbeiten und öffnen deren LandXML als neues Projekt. Behalten Sie außerdem Ihre eigene `.civilcraft`-Datei: Sie ist die einzige Datei, die alles behält, was CivilCraft weiß.
