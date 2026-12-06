---
title: Erste Schritte mit CivilCraft
summary: Was CivilCraft tut, wie Sie es öffnen und die ersten zehn Minuten mit dem Beispielgelände – von Punkten über Höhenlinien und eine Straße bis zu einem gespeicherten Projekt.
keywords: Start, erster Start, Beispielgelände, Einführung, Schnellstart, Lernprogramm, beginnen, neues Projekt
from: 644186c2
---

CivilCraft ist die App für Tiefbau und Geländeplanung der CadCraft-Familie. Sie nimmt Vermessungspunkte und macht daraus ein Geländemodell (ein TIN) mit Höhenlinien; danach legen Sie Trassen mit Entwurfslängsschnitten an, modellieren einen einfachen Straßenkorridor, modellieren Bauplateaus bis zur Böschung, prüfen ein Freispiegel-Leitungsnetz gegen Ihre Regeln und sehen Abtrag- und Auftragsvolumen. Sie liest und schreibt LandXML, exportiert den Plan als DXF und plottet ihn in PDF.

Wenn Sie Civil 3D verwendet haben, werden Ihnen die Ideen vertraut vorkommen: Punkte, Punktgruppen, Bruchkanten, Trassen über PIs, Längsschnitte über PVIs, Korridore, Modellierung, Leitungsnetze. Die Arbeitsweise ist anders und viel kleiner: Es gibt keine Befehlszeile, keine Stile und keine Zeichnungsdatei. Lesen Sie [Vom Umstieg aus anderer Tiefbau-Software](topic:coming-from) einmal, bevor Sie Ihren ersten echten Auftrag bearbeiten.

## Was Sie brauchen

- Einen aktuellen Desktop-Browser: Chrome, Edge, Firefox oder Safari. Siehe [Browser](common:browsers).
- Eine Maus oder ein Trackpad und eine Tastatur oder einen Touchscreen: Beim Zeichnen gibt es dort die Schaltflächen auf dem Bildschirm {{ui:Fertig}}, {{ui:Punkt zurück}} und {{ui:Abbrechen}} (siehe [Maus, Trackpad und Touch](topic:keyboard#mouse-trackpad-and-touch)).
- Der Plan zeichnet zweidimensional mit dem Canvas des Browsers. Die [3D-Ansicht](topic:site-3d) verwendet die WebGL-Grafik des Browsers; kann sie nicht starten, sagt die Statusleiste warum, und der Plan funktioniert weiterhin.
- Kein Konto und kein Hochladen. Dateien werden auf Ihrem Computer geöffnet und als Downloads gespeichert. Siehe [Ihre Dateien](common:your-files).

:::note
CivilCraft läuft heute als frühe Browser-Version, die noch in Entwicklung ist. Desktop-Versionen sind noch nicht verfügbar, und Cloud-Speicherung ist noch nicht verfügbar. Alles, was Sie erstellen, bleibt auf Ihrem Computer, bis Sie es speichern oder exportieren.
:::

## CivilCraft öffnen

1. Öffnen Sie CivilCraft in Ihrem Browser.
2. Warten Sie, bis der Bildschirm sich füllt: eine Werkzeugleiste oben, ein Feld links, der Plan in der Mitte und ein Feld **Eigenschaften** rechts.
3. Auf einem leeren Plan sehen Sie ein Kästchen mit dem Titel **Mit Vermessungspunkten beginnen**. Es listet die ersten Schritte auf und hat einen Link, {{ui:Beispielgelände öffnen}}.

Um CivilCraft später ohne Verbindung zu nutzen, klicken Sie in der App-Leiste auf {{ui:Für Offline speichern}} und warten Sie auf {{ui:Offline bereit}}. Es enthält diese Hilfe, das Beispielgelände sowie die 3D- und GIS-Bibliotheken. Siehe [Offline](common:offline). Drücken Sie {{key:F1}} oder klicken Sie jederzeit auf {{ui:Hilfe}}, um diese Hilfe neben der App zu öffnen.

## Ihre ersten zehn Minuten: das Beispielgelände

Das Beispielgelände ist vermessen in US-Fuß: 276 Punkte in Gauß-Krüger-Koordinaten (State-Plane), ein Rücken, eine Mulde mit einer Fließlinie und zwei Böschungsoberkanten. Es wird mit der App geliefert, sodass Sie ohne eigene Datei mitarbeiten können.

1. Klicken Sie in dem Kästchen auf dem Plan auf {{ui:Beispielgelände öffnen}}.
   Der Dialog **Punkte importieren** öffnet sich. Er sagt „276 Punkte als PNEZD gelesen (aus der Kopfzeile), durch Kommas getrennt.“ und zeigt die ersten Zeilen.
2. Klicken Sie auf {{ui:Importieren}}.
   Der Plan füllt sich mit Punkten, Höhenlinien und dem Rand des Geländemodells. Die Statusleiste unten sagt, dass die Punkte importiert wurden und wie viele Dreiecke das Geländemodell hat (546).
3. Sehen Sie sich das linke Feld unter **Punkte** an. Die Punkte sind nach dem ersten Wort ihrer Beschreibung gruppiert: CP, FL, GRD, RIDGE, TBN, TBS und TREE.
4. Setzen Sie in der Spalte **Geländemodell** dieser Tabelle **FL**, **RIDGE**, **TBN** und **TBS** auf {{ui:Bruchkante}}.
   Das Geländemodell wird sofort neu aufgebaut. Die Angaben zum **Geländemodell** zeigen jetzt „Bruchkanten: 4“, und die Höhenlinien knicken entlang der Fließlinie und des Rückens scharf, statt sie zu durchschneiden.
5. Bewegen Sie den Zeiger über den Plan. Die Statusleiste zeigt Rechtswert und Hochwert unter dem Zeiger und die Geländehöhe dort.
6. Setzen Sie unter **Anzeige** {{ui:Höhenlinien alle}} auf 0.5 ft und schalten Sie {{ui:Höhenstufen}} ein. Eine Farbskala erscheint mit einer Legende unter den Kontrollkästchen. Schalten Sie die Stufen wieder aus, wenn Sie fertig sind.

Sie haben jetzt ein Bestandsgelände. Als Nächstes eine Straße.

## Eine kurze Straße anlegen

1. Drücken Sie {{key:A}} (oder klicken Sie in der Gruppe **Planung** auf {{ui:Trasse}}).
2. Klicken Sie drei Punkte quer über das Gelände, einen nach dem anderen. Eine rote Linie folgt dem Zeiger und zeigt Länge und Richtung der nächsten Geraden.
3. Drücken Sie {{key:Enter}}, um zu beenden.
   Die Trasse erscheint mit Stationierung. Das rechte Feld zeigt **Trasse**: ihre Länge, die PI-Tabelle und den Bogen am mittleren PI (100 ft Radius, oder kleiner, wenn 100 ft nicht passen).
4. Klicken Sie im rechten Feld unter **Entwurfslängsschnitt** auf {{ui:Vom Gelände aus beginnen}}.
   Die Längsschnittansicht öffnet sich unter dem Plan mit dem Bestandsgelände und einem geraden Entwurfsgefälle von einem Ende zum anderen.
5. Drücken Sie {{key:I}}, um {{ui:PVIs hinzufügen}} einzuschalten, und klicken Sie dann einmal in der Längsschnittansicht nahe der Mitte. Ein PVI erscheint.
6. Tippen Sie in der PVI-Tabelle rechts eine Ausrundungslänge (zum Beispiel 100) in das Feld **Ausrundung L** des mittleren PVI und drücken Sie {{key:Enter}}. Der Längsschnitt hat jetzt eine Ausrundung, deren K-Wert beschriftet ist.
7. Setzen Sie unter **Korridor** den Haken bei **Regelquerschnitt entlang des Entwurfslängsschnitts überstreichen**.
   Die Straße wird in das Gelände modelliert: Fahrstreifen, Bankette und Böschungen bis zur Böschungsschnittlinie. Der Block **Erdarbeiten** zeigt Abtrag und Auftrag.

Machen Sie sich keine Sorgen um genaue Werte. Jede Zahl kann im rechten Feld geändert werden, und {{key:Mod+Z}} macht die letzte Änderung rückgängig.

## Ihre Arbeit speichern

1. Tippen Sie einen Namen in **Name** oben im linken Feld.
2. Drücken Sie {{key:Mod+S}} (oder klicken Sie auf {{ui:Speichern}}).
   Der Browser lädt eine Datei herunter, die nach dem Gelände benannt ist und auf `.civilcraft` endet. Sie enthält die Punkte, die Einstellungen des Geländemodells, Trassen, Längsschnitte, Korridore, Plateaus und Rohre.
3. Um später weiterzuarbeiten, klicken Sie auf {{ui:Öffnen}} (oder drücken Sie {{key:Mod+O}}) und wählen Sie diese Datei, oder ziehen Sie sie auf den Plan.

:::warning
Es gibt kein automatisches Speichern. Wenn Sie den Tab mit nicht gespeicherten Änderungen schließen, fragt der Browser, ob Sie gehen möchten; gehen Sie, sind die Änderungen weg. Speichern Sie oft.
:::

## Wohin als Nächstes

- [Vermessungspunkte importieren](topic:import-points) mit Ihren eigenen Dateien.
- [Geländemodell aufbauen und verfeinern](topic:build-surface) mit Bruchkanten und einer Begrenzung.
- [Der Bildschirm, Teil für Teil](topic:workspace).
- [Tasten und Maus](topic:keyboard).
