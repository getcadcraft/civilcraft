---
title: Ein Höhenprofil entwerfen
summary: Die Längsschnittansicht öffnen, einen Entwurfslängsschnitt vom Gelände aus beginnen, PVIs hinzufügen und ziehen, Längen der Ausrundungen festlegen und Gefälle, K-Werte sowie Hoch- und Tiefpunkte ablesen.
keywords: Längsschnitt, Höhenplan, PVI, Ausrundung, Gefälle, K-Wert, Kuppe, Wanne, BVC, EVC, Längsschnittansicht, Fertigniveau, FG, Längsschnitt des Bestandsgeländes, Feature-Linien im Längsschnitt, Kreuzungen, projiziert, Bordstein, Graben, Beschriftungen
from: 93fe2f8a
---

Jede Trasse hat einen Entwurfslängsschnitt: eine Liste von PVIs (Station und Höhe), die durch gerade Gefälle verbunden sind, mit einer symmetrischen parabelförmigen Ausrundung an jedem inneren PVI, das eine Länge hat. Das Bestandsgelände im Längsschnitt wird für Sie aus dem Geländemodell abgetastet.

## Die Längsschnittansicht öffnen

1. Wählen Sie die Trasse (klicken Sie sie mit {{ui:Wählen}} an).
2. Drücken Sie {{key:R}} oder klicken Sie auf {{ui:Längsschnittansicht}} in der Leiste unter dem Plan oder im Bereich der Trasse (im klassischen Layout {{ui:Längsschnitt}} in der Symbolleiste).
   Die Längsschnittansicht öffnet sich unter dem Plan mit dem Bestandsgelände entlang der Trasse. Bei zwei oder mehr Trassen wählen Sie eine in der Liste links in der Längsschnittleiste.

Die Ansicht zeigt zu Beginn die ganze Trasse und streckt die Höhen, um das Feld zu füllen; die Überhöhung steht unten links, zum Beispiel „Überhöhung 10×“.

## Den Längsschnitt zoomen und verschieben

- **Zoomen:** Drehen Sie das Mausrad (oder ziehen Sie auf dem Trackpad zusammen), und die Ansicht zoomt um den Zeiger. Halten Sie {{key:Shift}}, um nur die Stationen zu zoomen, oder {{key:Alt}}, um nur die Höhen zu zoomen (das ändert die Überhöhung). Wenn die Längsschnittansicht den Fokus hat, zoomen die Plus- und Minustasten um die Mitte.
- **Verschieben:** Ziehen Sie mit der rechten oder mittleren Maustaste oder wischen Sie auf dem Trackpad mit zwei Fingern.
- **Einpassen:** Doppelklicken Sie auf den Längsschnitt oder drücken Sie {{key:F}}, um wieder die ganze Trasse zu zeigen.

Das Bearbeiten eines PVI behält den gewählten Zoom bei; die Ansicht springt nicht zurück zum Einpassen.

Bewegen Sie den Zeiger entlang des Längsschnitts: Die Leiste zeigt Station, Gelände- und Entwurfshöhe, das Gefälle und den Abtrag oder Auftrag an dieser Stelle, und ein Punkt folgt auf der Trasse im Plan.

## Den Entwurfslängsschnitt beginnen

1. Klicken Sie im rechten Bereich unter **Entwurfslängsschnitt** auf {{ui:Vom Gelände aus beginnen}}.
   Zwei PVIs werden auf dem Gelände an den beiden Enden der Trasse gesetzt, verbunden durch ein gerades Gefälle. Die Statusleiste sagt: „Entwurfslängsschnitt am Gelände an beiden Enden begonnen. Schalten Sie PVIs hinzufügen ein und klicken Sie, um Gefällewechsel hinzuzufügen; geben Sie ihnen in der Tabelle eine Kurvenlänge.“

Kreuzt die Trasse die Oberfläche nicht, erhalten Sie: „Diese Trasse hat kein Gelände darunter, von dem aus begonnen werden kann.“ Fügen Sie dann PVIs durch Klicken hinzu (nächster Abschnitt).

## PVIs hinzufügen

1. Drücken Sie {{key:I}} oder klicken Sie in der Längsschnittleiste auf {{ui:PVIs hinzufügen}}. Die Schaltfläche bleibt gedrückt.
2. Klicken Sie im Längsschnitt an die Stelle, an der ein Gefällewechsel sein soll. Ein PVI wird bei dieser Station und Höhe gesetzt, auf 0,01 gerundet, und ausgewählt.
3. Fügen Sie so viele hinzu, wie Sie brauchen, und drücken Sie dann erneut {{key:I}}, um das Hinzufügen zu beenden.

Ein Klick, wo bereits ein PVI steht, wird abgelehnt („Es gibt bereits einen PVI bei …“). PVIs bleiben immer in der Reihenfolge der Stationen.

## Einrasten beim Hinzufügen oder Ziehen

Die Schaltfläche **Einrasten** in der Längsschnittleiste ist zu Beginn eingeschaltet. Solange sie an ist, landet ein PVI, den Sie hinzufügen oder ziehen, auf dem nächsten PVI, Geländepunkt, PVI-Station oder der Geländelinie, und eine Beschriftung neben der Markierung sagt, welcher. Halten Sie {{key:Alt}} für einen freien Punkt, überall.

## PVIs anpassen

- **Ziehen** Sie einen PVI im Längsschnitt, um ihn zu verschieben. Er kann nicht an seinen Nachbarn vorbei. Die Verschiebung ist ein Rückgängig-Schritt.
- **Tippen** Sie genaue Werte in die PVI-Tabelle im rechten Bereich: **Station**, **Höhe**, **Steigung %** und **Kurve L** (Länge der Ausrundung). Drücken Sie nach jeder Eingabe {{key:Enter}}.
- **Wählen** Sie einen Wert aus dem Längsschnitt: Die kleine Schaltfläche neben der Station oder Höhe eines PVI wartet auf einen Klick in der Längsschnittansicht und trägt diesen Wert ein. Der Klick rastet ein wie bei PVIs hinzufügen; halten Sie {{key:Alt}} für einen freien Punkt; {{key:Esc}} bricht ab.
- **Steigung %** ist das Gefälle der Tangente, die bei diesem PVI beginnt und zum nächsten führt. Das Eintippen verschiebt die Höhe des **nächsten** PVI (seine Station bewegt sich nie). Ist der nächste PVI gesperrt, bewegt sich stattdessen die Höhe des vorherigen PVI.
- **Sperren** Sie einen PVI mit dem Vorhängeschloss am Ende seiner Zeile. Ein gesperrter PVI wird nicht gezogen, und eine Steigungsänderung verschiebt ihn nicht. Sind beide Enden einer Tangente gesperrt, kann ihre Steigung nicht geändert werden: Die Statusleiste sagt es, und Sie entsperren zuerst ein Ende. Die Sperre wird in der Datei gespeichert.
- **Entfernen** Sie einen PVI mit dem x am Ende seiner Zeile oder wählen Sie ihn (klicken Sie ihn an) und drücken Sie {{key:Delete}}. Hat die Längsschnittansicht den Fokus, entfernt auch {{key:Backspace}} ihn.

Der erste und der letzte PVI erhalten nie eine Ausrundung.

## Ausrundungen

1. Tippen Sie eine Länge in **Kurve L** für einen inneren PVI, zum Beispiel 200.
2. Die Ausrundung wird mittig auf dem PVI gezeichnet. Der Längsschnitt und der rechte Bereich zeigen ihre Art (Kuppe oder Wanne), L und K, die Stationen und Höhen von BVC und EVC sowie ihren Hoch- oder Tiefpunkt, wenn er innerhalb der Ausrundung liegt.

K wird aus L berechnet (K = L geteilt durch die algebraische Differenz der Gefälle in Prozent). Sie tippen L ein; K direkt einzugeben ist noch nicht möglich.

Passt eine Ausrundung nicht, sagt ein rotes Feld, warum: Sie läuft in den PVI oder die Ausrundung davor zurück oder über den nächsten PVI hinaus, und es zeigt, wie viel Platz auf dieser Seite ist (eine Ausrundung braucht die Hälfte ihrer Länge auf jeder Seite ihres PVI). Ihre Schaltfläche setzt **die längste Ausrundung, die passt**, mit ihrem K, als einen Schritt ({{key:Mod+Z}} macht es rückgängig). Oder rücken Sie die PVIs auseinander.

## Die Angaben ablesen

Unter der PVI-Tabelle gibt eine Liste jedes Gefälle in Prozent („Gefälle 1: +1,25 %“) und jede Ausrundung an, zum Beispiel „Kuppe bei 2+00.00: L 200.00, K 85.3, BVC 1+00.00 (253.10), EVC 3+00.00 (252.40)“, dann „Hochpunkt 1+62.40, 254.12“.

Erreichen die PVIs nicht beide Enden der Trasse, sagt eine Notiz das. Eine Korridor-Modellierung entsteht nur dort, wo sich Längsschnitt und Trasse überschneiden.

## Feature-Linien im Längsschnitt

Feature-Linien werden auch in der Längsschnittansicht angezeigt, sodass Sie einen Bordstein, einen Graben oder eine Mauerkrone im Vergleich zum Längsschnitt der Straße sehen.

- Wo eine Feature-Linie die Trasse **kreuzt**, zeigt der Längsschnitt bei dieser Station und Höhe eine kleine Raute, beschriftet mit dem Namen der Linie und ihrer Höhe dort (der eigenen Höhe der Linie, berechnet entlang des kreuzenden Abschnitts).
- Tippen Sie einen Abstand in {{ui:Daneben innerhalb von}}, um auch die Feature-Linien zu zeichnen, die **neben** der Trasse innerhalb dieses Abstands verlaufen, als gestrichelte Linien auf ihrer eigenen Höhe. Leer oder 0 zeigt nur die Kreuzungen.
- Die Markierungen und Beschriftungen folgen jeder Änderung: Verschieben Sie einen Scheitelpunkt, tippen Sie ein Gefälle oder heben Sie die Linie an, und der Längsschnitt zeigt sofort die neuen Höhen.
- Klicken Sie auf die Raute einer Kreuzung, um diese Feature-Linie auszuwählen; die gewählte Linie wird in der Hervorhebungsfarbe gezeichnet.
- {{ui:Feature-Linien}} in der Längsschnittleiste blendet alle aus oder ein. Beide Einstellungen werden mit dem Projekt gespeichert.

## Punkte im Längsschnitt

**Punkte** in der Längsschnittleiste zeigt Vermessungs- und Entwurfspunkte bei ihrer eigenen Station und Höhe: ein Punkt für einen Vermessungspunkt, eine Raute für einen Entwurfspunkt, jeweils beschriftet mit Nummer, Station, Versatz (L oder R von der Trasse) und Höhe, und in einer Tabelle unter der Leiste aufgelistet. Wählen Sie, welche Punkte: die innerhalb eines Streifens beidseits der Trasse (50 ft oder 15 m, bis Sie es ändern; der Standardstreifen und der eigene Streifen dieser Trasse sind beide Kästchen im Band), die im Plan ausgewählten Punkte (**Ausgewählte Punkte verwenden**) oder eine Punktgruppe. Die Stationen kommen aus der Trasse selbst, einschließlich der Bögen; Punkte jenseits eines Endes werden ausgelassen und gezählt. Das Bild folgt den Punkten: Verschieben Sie einen, und er bewegt sich auch hier. **CSV** lädt die Tabelle herunter. Die Auswahl wird mit dem Projekt gespeichert.

Siehe [Feature-Linien](topic:feature-lines).

## Als Nächstes

- [Einen Straßenkorridor entlangführen](topic:corridor) entlang der Trasse und dieses Längsschnitts.
- Der Längsschnitt wird zusammen mit der Trasse in LandXML geschrieben; siehe [LandXML austauschen](topic:landxml).
