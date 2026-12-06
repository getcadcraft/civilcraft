---
title: Erdmassen
summary: Abtrag-, Auftrags- und Nettovolumen zwischen dem Bestandsgelände und der geplanten Oberfläche ablesen, je Plateau und Korridor und insgesamt, und das Rasterverfahren dahinter verstehen.
keywords: Volumen, Erdarbeiten, Abtrag, Auftrag, netto, Abtrag und Auftrag, Mengen, Rasterverfahren, Vergleich der Oberflächen, Volumenoberfläche, Kubikyard, Kubikmeter
from: 7f075ec6
---

Sobald ein Plateau oder ein Korridor ohne Probleme modelliert, vergleicht CivilCraft die geplante Oberfläche mit dem Bestandsgelände und meldet Abtrag und Auftrag. Die Zahlen aktualisieren sich bei jeder Änderung.

## Wo Sie sie ablesen

- **Erdarbeiten** im rechten Bereich, wenn nichts ausgewählt ist (die Ansicht **Projekt**), sobald es mindestens ein Plateau oder einen Korridor gibt.
- **Erdarbeiten** im rechten Bereich, wenn ein Plateau ausgewählt ist (dieselben Summen für das ganze Projekt).
- Die Zeile unter den Einstellungen eines Korridors mit dessen eigenem Abtrag und Auftrag.

Der Block **Erdarbeiten** zeigt:

- **Abtrag**, **Auftrag** und **Netto** (mit „Auftrag“ oder „Abtrag“ dahinter, je nachdem, welcher größer ist)
- eine Zeile je Element, wenn es mehr als eines gibt, zum Beispiel „Plateau 1: Abtrag 120,4 cu yd, Auftrag 310,2 cu yd“
- die Zeile zur Methode: „Rasterverfahren: Bestandsgelände und das modellierte Gelände, alle 0,5 ft innerhalb der Abtragslinien abgetastet (92.891 Zellen). Keine Auflockerung oder Schrumpfung angewendet.“

Volumen werden in Kubikyard bei einem Projekt in Fuß und in Kubikmetern bei einem metrischen Projekt angegeben.

## An TakeoffCraft senden

Um die Erdarbeiten zu bepreisen, wählen Sie {{ui:An TakeoffCraft senden}} am Fuß des Blocks **Erdarbeiten**. CivilCraft speichert eine Mengendatei (`<site>.quantities.json`) mit zwei Mengen: Abtrag und Auftrag, in Kubikyard (Projekt in Fuß) oder Kubikmetern (metrisches Projekt), dieselben Zahlen wie im Block, auf die Hundertstel genau. Öffnen Sie sie in TakeoffCraft mit **Kalkulation öffnen** oder legen Sie sie dort ab: Sie werden zu zwei Positionen, die Sie bepreisen können ([Abtrag und Auftrag aus CivilCraft](app:takeoffcraft/earthwork#cut-and-fill-from-civilcraft)). Senden Sie nach einer Änderung erneut und öffnen Sie die neue Datei: Dieselben Positionen erhalten die neuen Zahlen.

Nur die Summen werden gesendet, sodass nichts doppelt gezählt wird; die Notiz der Datei listet Abtrag und Auftrag jedes Plateaus und Korridors einzeln auf.

## So werden sie berechnet

CivilCraft verwendet das **Rasterverfahren**:

1. Ein Raster aus quadratischen Zellen wird über den Bereich innerhalb jeder Abtragslinie gelegt.
2. In der Mitte jeder Zelle werden beide Oberflächen abgetastet.
3. Jede Zelle zählt als Prisma: der Höhenunterschied mal die Fläche der Zelle. Wo die geplante Oberfläche tiefer liegt, ist es Abtrag; wo sie höher liegt, Auftrag.
4. Die Zellen werden addiert.

Die Zellgröße wird für Sie so gewählt, dass das Rechteck um die modellierten Bereiche etwa 250.000 Zellen enthält, gerundet auf einen glatten Wert (1, 2 oder 5 mal eine Zehnerpotenz). Sie können sie noch nicht selbst festlegen. Die Zeile zur Methode nennt Ihnen die Größe und die Anzahl der Zellen. Kleinere Zellen sind an den Rändern genauer; bei ganzen Zellen zwischen ebenen Flächen ist das Ergebnis exakt.

## Was Sie wissen sollten

- Nur die Fläche innerhalb der Abtragslinien wird gezählt. Das Gelände außerhalb bleibt unverändert.
- Ein Plateau oder ein Korridor mit einem Problem wird nicht modelliert und trägt nichts bei. Sagt der Block „Noch keine Volumen: Ein Plateau muss ohne Probleme modellieren.“, suchen Sie darüber nach einem roten Feld.
- Überlappen sich Elemente, hat das obere das andere innerhalb seiner Abtragslinie ersetzt, und die Überlappung wird einmal gezählt: im Gesamtergebnis und in der Zeile des oberen Elements. Welches obere ist und wie man eine Fläche aus einem Objekt ausschneidet, steht unter [Zusammenführen und Beschneiden](topic:merge-and-clip).
- Kein Faktor für Auflockerung oder Schrumpfung wird angewendet. Multiplizieren Sie die Ergebnisse selbst, wenn Sie Volumen im gewachsenen, lockeren oder verdichteten Zustand brauchen.
- Oberbodenabtrag, Fahrbahn- und Planumstiefen sowie TIN-zu-TIN-Prismenvolumen sind noch nicht verfügbar.

## Ein Ergebnis prüfen

- Schalten Sie {{ui:Geplant (modelliert)}} unter **Anzeigen** ein und sehen Sie sich die Höhenlinien innerhalb der Abtragslinien an.
- Bewegen Sie den Zeiger über den modellierten Bereich: Die Statusleiste zeigt **Gelände** und **Modelliert**. Die Differenz ist die Tiefe von Abtrag oder Auftrag an dieser Stelle.
- Für einen Korridor zeigt die Anzeige der Längsschnittansicht den Abtrag oder Auftrag auf der Achse an jeder Station.
