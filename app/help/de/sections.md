---
title: Probenlinien und Querprofile
summary: Querprofile rechtwinklig zu einer Trasse schneiden, an jeder Station das Gelände, den Entwurf und Abtrag und Auftrag sehen und Volumen nach dem Verfahren der mittleren Endflächen erhalten.
keywords: Massenlinie, Massendiagramm, Ausgleichspunkt, Schrumpfung, Auflockerung, Transportweite, Entnahme, Deponie, Querprofilblätter, Querprofile PDF, Querprofile, Probenlinien, Querprofilansicht, Abtrag, Auftrag, Flächen, Verfahren der mittleren Endflächen, Endflächenvolumen, Erdarbeiten, Station, Versatz, CSV
from: 3596db96
---

Ein Querprofil zeigt die Straße so, wie sie gebaut wird: quer zur Trasse an einer Station, das Bestandsgelände, den Entwurf (der Korridor oder das Plateau, in die Modellierung eingefügt) und den Abtrag und Auftrag dazwischen.

## Probenlinien hinzufügen

1. Wählen Sie **Geometrie > Querprofile > Schnittlinien...** (oder geben Sie SAMPLELINES ein). Ist eine Trasse gewählt, öffnet sich das Fenster mit ihr; andernfalls klicken Sie im Plan auf eine Trasse (Esc bricht ab). Klicken Sie im Fenster auf {{ui:Schnittlinien hinzufügen}}. Die Eigenschaften der Trasse zeigen den Abstand in einer Zeile mit einer Schaltfläche **Schnittlinien öffnen**.
2. Legen Sie **Jede** fest (den Abstand: zu Beginn 50 ft oder 20 m), **Linke Breite** und **Rechte Breite** (wie weit jedes Querprofil von der Achse reicht).
3. Um ein Querprofil bei einer bestimmten Station zu schneiden, tippen Sie sie unter **Station hinzufügen** ein (zum Beispiel `2+35`) und drücken Sie {{key:Enter}}.

Querprofile werden bei jedem ganzen Vielfachen des Abstands geschnitten, an beiden Enden der Trasse, am Anfang und Ende jedes Bogens (PC und PT) und an den Stationen, die Sie hinzufügen. Die Probenlinien erscheinen im Plan als graue Linien quer zur Trasse; sie gehen auch in DXF, DWG und PDF auf dem Layer C-ROAD-SCTN hinaus. Jede Änderung ist ein Schritt: {{key:Mod+Z}} macht sie rückgängig.

## Die Querprofilansicht

Öffnen Sie sie mit {{ui:Querprofilansicht}} in den **Eigenschaften** der Trasse, mit {{ui:Querprofile}} unter **Geländemodell** › {{ui:Mehr}} oder mit {{key:X}}. Sie tritt an die Stelle der Längsschnittansicht unter dem Plan.

- Blättern Sie mit den Pfeilen in ihrer Leiste, der Stationsliste oder mit {{key:Left}} und {{key:Right}}, wenn die Querprofilansicht den Fokus hat ({{key:Home}} und {{key:End}} für das erste und das letzte).
- Die graue Linie ist das Bestandsgelände, die rote Linie der Entwurf. Abtrag ist orange schraffiert, Auftrag grün. Korridorpunkte sind markiert: CL (Achse), EOP (Fahrbahnrand), SH (Bankett) und DL (Abtragslinie).
- Die Kopfzeile gibt die Station, die Flächen von Abtrag und Auftrag dieses Querprofils und die Überhöhung an. **Einpassen** füllt das Feld; wählen Sie 1×, um das Querprofil maßstabsgetreu zu sehen.
- Die dicke Linie im Plan zeigt, welches Querprofil auf dem Bildschirm ist.
- **Zoomen und Verschieben:** Das Mausrad zoomt um den Zeiger, und Ziehen verschiebt die Ansicht. {{ui:Einpassen}} (oder {{key:F}} oder ein Doppelklick) passt das ganze Querprofil wieder ein.

## In einem Querprofil messen

1. Klicken Sie in der Leiste des Querprofils auf {{ui:Messen}} oder drücken Sie {{key:M}}. Der Hinweis lautet „Klicken Sie den ersten Punkt, dann den zweiten.“
2. Klicken Sie zwei Punkte an. Jeder rastet am Ende einer Linie oder an einem Korridorpunkt (CL, EOP, SH, DL) ein; halten Sie {{key:Alt}} für einen freien Punkt.
3. Die Anzeige gibt die waagerechte Strecke (ΔH), den senkrechten Abstand (ΔV), das Gefälle in Prozent mit seinem Verhältnis und die gerade Länge in den Einheiten des Projekts.

Ein weiterer Klick beginnt eine neue Messung. {{key:Esc}} löscht sie, und {{key:M}} schaltet Messen aus.

## Querprofilblätter

{{ui:Querprofilblätter (PDF)}} unter **Probenlinien** setzt jedes Querprofil auf PDF-Seiten, in Reihen von links nach rechts und von oben nach unten in der Reihenfolge der Stationen. Wählen Sie das **Papier**, den **Planmaßstab** (den waagerechten Maßstab der Querprofile) und die **Überhöhung im Längsschnitt** (1×, 2×, 5× oder 10×); der Dialog sagt, wie viele Querprofile auf eine Seite passen und wie viele Seiten das ergibt.

Jedes Querprofil zeigt ein Raster mit Abständen und Höhen, das Gelände (gestrichelt), den Entwurf, Abtrag und Auftrag (orange und grün schraffiert), die Korridorpunkte und darunter seine Station und seine Flächen von Abtrag und Auftrag. Alle Querprofile auf den Blättern sind gleich groß gezeichnet, hoch genug für das größte; passt das bei Ihrer Überhöhung nicht auf die Seite, nimmt CivilCraft das größte, das passt, und sagt es. Der Titelstreifen nennt die Trasse, die Stationen auf dieser Seite, die Maßstäbe und „Blatt 1 von 3“.

## Worauf Abtrag und Auftrag bezogen werden

Ein Korridor kann Schichten unter der Fahrbahn haben: Deckschichten, Komponenten der Vorlage, Gleis. Die Auswahl **Massen bezogen auf** in der Querprofilleiste bestimmt, worauf sich Abtrag und Auftrag beziehen:

- **Unterste Oberfläche** (der Ausgangswert): bis zur Unterseite dieser Komponenten, sodass der Abtrag die Tiefe des Straßenaufbaus einschließt. Die Unterseite der Schichten einer Geländevorlage zählt genauso (Oberboden auf einem Plateau, Schotter unter einem Parkplatz), und die Erdmassensummen folgen dem ebenfalls.
- **Oberste Oberfläche**: nur bis zur Oberkante des Entwurfs, wie früher, als Komponenten nicht gezählt wurden.

Die Flächen in der Kopfzeile, die Volumen darunter, die CSV und die Massenlinie richten sich alle nach dieser Wahl, und sie wird mit dem Projekt gespeichert.

## Volumen nach dem Verfahren der mittleren Endflächen

Zwischen zwei benachbarten Querprofilen ist das Volumen der Mittelwert ihrer beiden Flächen mal dem Abstand zwischen ihren Stationen. Die Leiste zeigt die Summen für die Trasse, und {{ui:CSV}} lädt die Flächen und Volumen jedes Querprofils mit laufenden Summen herunter (Kubikyard bei Projekten in Fuß, Kubikmeter bei metrischen).

**Eigenschaften** zeigen dieselben Summen neben den Volumen nach dem Rasterverfahren aus [Erdmassen](topic:volumes). Die beiden sind verschiedene Näherungen: Nähere Querprofile bringen sie näher zusammen, und auf einer geraden Straße in ebenem Gelände sind sie gleich.

:::note
Abtrag und Auftrag werden nur innerhalb der modellierten Bereiche gezählt (der Abtrags- und Auftragslinien eines Korridors oder Plateaus), wie beim Rasterverfahren. Ohne Korridor oder Plateau ist der Entwurf das Gelände, sodass ein Querprofil keinen Abtrag oder Auftrag zeigt.
:::

## Massenlinie

**Massenlinie** unter **Probenlinien** zeichnet das Massendiagramm aus denselben Endflächenvolumen: entlang der Stationen die laufende Summe von Abtrag abzüglich Auftrag.

- **Schrumpfung (−) oder Auflockerung (+) des Abtrags** sagt, was ein Kubikyard Abtrag ergibt, wenn er als Auftrag eingebaut wird: −10 % (der Ausgangswert, ein Platzhalter) bedeutet Schrumpfung auf 0,9; Fels, der sich auflockert, könnte +5 % haben. Verwenden Sie den Wert aus Ihrem Baugrundgutachten.
- Wo die Linie steigt, liegt die Straße im Abtrag; wo sie fällt, im Auftrag. Über null (orange schraffiert) bewegt sich das Erdreich in Richtung wachsender Stationen; unter null (grün) in Richtung fallender Stationen.
- **Ausgleichspunkte** sind die Stellen, an denen die Linie die Null schneidet: Zwischen zwei davon gleichen sich Abtrag und Auftrag aus. Die Tabelle listet jeden ausgeglichenen Abschnitt, das bewegte Volumen (an seinem höchsten oder tiefsten Punkt) und die mittlere Transportweite (die schraffierte Fläche geteilt durch dieses Volumen).
- Endet die Linie außerhalb der Null, ist der Überschuss **Deponie** (oben) oder **Entnahme** (unten). In diesem letzten Abschnitt zählt nur das Erdreich jenseits des Niveaus, auf dem sie endet, als bewegt.

**CSV** speichert die Massenordinate an jedem Querprofil, die Abschnitte und den Faktor.

## Querprofile in einer eigenen Datei

Probenlinien gehören zu der Datei, in der Sie arbeiten, auch bei einer Trasse, die aus einer anderen Datei referenziert wird (siehe Korridore). Eine Datei für Querprofile erhält ihr Gelände und ihren Korridor, indem sie die Trasse referenziert, mit angehakten **Auch das Gelände der Quelldatei übernehmen** und **Auch die Korridore auf dieser Trasse übernehmen** (siehe Korridore): Das Fenster sagt dann, dass ihre Querprofile das übernommene Gelände und die Korridore schneiden, und die Flächen entsprechen denen der Quelldatei. Ohne diese Haken braucht die Datei ihr eigenes Gelände (die Vermessungspunkte oder eine Oberfläche öffnen oder importieren) und einen Korridor auf der Trasse; das Fenster Schnittlinien sagt, wenn das Gelände fehlt.
